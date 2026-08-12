"""AI Assist chat proxy — a stateless Anthropic streaming proxy for the frontend.

The browser owns the agentic loop (see docs/ai-assist/architecture.md); this server
does only what a browser can't: hold the API key and relay the Messages API stream.
It never executes tools and keeps no conversation state.

Run (from the repo root):

    pip install -r backend/requirements-assist.txt
    export ANTHROPIC_API_KEY=sk-ant-...   # api backend only
    uvicorn backend.assist_server:app --port 8000

The Vite dev server already proxies /api -> :8000, so the frontend needs no config.

Env vars:
    ASSIST_BACKEND      "cli" (default: Claude Code subscription via
                        claude-agent-sdk — see backend/assist_cli.py; no API
                        key needed) or "api" (Anthropic API, needs a key —
                        logs a warning on every call)
    ANTHROPIC_API_KEY   required for the api backend (or an `ant auth login` profile)
    ASSIST_MODEL        api backend model id, default "claude-opus-5"
    ASSIST_CLI_MODEL    cli backend model alias, default "opus"
    ASSIST_MAX_TOKENS   max_tokens per turn, default 64000 (api backend only)

CLI (subscription) mode is the default:

    uvicorn backend.assist_server:app --port 8000

API-key mode:

    export ASSIST_BACKEND=api ANTHROPIC_API_KEY=sk-ant-...
    uvicorn backend.assist_server:app --port 8000
"""

import json
import logging
import os
import re
from pathlib import Path
from typing import Any, Iterator

import anthropic
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

# Recorded-execution traces live at <repo root>/traces/<datasetKey>/*.trace.json
# (written by backend/appmap_to_trace.py). Served read-only to the frontend.
TRACES_DIR = Path(__file__).resolve().parent.parent / "traces"
_SAFE_SEGMENT = re.compile(r"^[\w.-]+$")

BACKEND = os.environ.get("ASSIST_BACKEND", "cli")
MODEL = os.environ.get("ASSIST_MODEL", "claude-opus-5")
# Thinking shares the max_tokens budget on claude-opus-5, so leave headroom.
MAX_TOKENS = int(os.environ.get("ASSIST_MAX_TOKENS", "64000"))

app = FastAPI(title="graphical-code-explainer AI Assist proxy")


class ChatRequest(BaseModel):
    # Fully-assembled Anthropic Messages params from the browser — passed through verbatim.
    system: Any = None
    messages: list[Any]
    tools: list[Any] | None = None


def _sse(data: str) -> str:
    return f"data: {data}\n\n"


def _proxy_error(message: str) -> str:
    return _sse(json.dumps({"type": "proxy_error", "error": message}))


def _stream_events(req: ChatRequest) -> Iterator[str]:
    try:
        # Resolves ANTHROPIC_API_KEY / auth profile from the environment.
        client = anthropic.Anthropic()
    except anthropic.AnthropicError:
        yield _proxy_error(
            "ANTHROPIC_API_KEY not set — export it and restart the assist server"
        )
        return

    params: dict[str, Any] = {
        "model": MODEL,
        "max_tokens": MAX_TOKENS,
        "messages": req.messages,
        # No thinking param (adaptive is the default on this model) and no
        # temperature/top_p/top_k (rejected with a 400).
    }
    if req.system is not None:
        params["system"] = req.system
    if req.tools:
        params["tools"] = req.tools

    try:
        # Raw event iterator; each Anthropic stream event is forwarded as one SSE
        # data line. A stop_reason of "refusal" arrives via these events and is
        # handled by the frontend — the proxy just forwards. The with-block
        # closes the Anthropic stream on client disconnect (GeneratorExit).
        with client.messages.create(stream=True, **params) as stream:
            for event in stream:
                yield _sse(event.model_dump_json())
    except anthropic.AuthenticationError:
        yield _proxy_error(
            "Anthropic authentication failed — check ANTHROPIC_API_KEY and restart the assist server"
        )
    except anthropic.RateLimitError:
        yield _proxy_error("Anthropic rate limit hit — wait a moment and retry")
    except anthropic.APIStatusError as e:
        yield _proxy_error(f"Anthropic API error ({e.status_code}): {e.message}")
    except anthropic.APIConnectionError:
        yield _proxy_error(
            "Could not reach the Anthropic API — check network connectivity"
        )
    except Exception as e:  # last resort: never leave the SSE stream hanging
        yield _proxy_error(f"Assist proxy error: {e}")


@app.post("/api/chat")
def chat(req: ChatRequest) -> StreamingResponse:
    if BACKEND == "cli":
        # Claude Code subscription backend — same SSE wire format, no API key.
        from backend import assist_cli

        body = assist_cli.stream_turn(req.system, req.messages, req.tools or [])
    else:
        logging.getLogger("uvicorn.error").warning(
            "assist: API-key mode — this call bills ANTHROPIC_API_KEY per token "
            "(unset ASSIST_BACKEND or set it to 'cli' for subscription mode)"
        )
        body = _stream_events(req)
    return StreamingResponse(
        body,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",  # disable proxy buffering
            "Connection": "keep-alive",
        },
    )


@app.get("/api/traces/{repo}")
def list_traces(repo: str) -> list[dict[str, Any]]:
    """All recorded traces for a dataset, full content included (they're small)."""
    if not _SAFE_SEGMENT.match(repo):
        raise HTTPException(400, "bad repo name")
    folder = TRACES_DIR / repo
    if not folder.is_dir():
        return []
    traces: list[dict[str, Any]] = []
    for f in sorted(folder.glob("*.trace.json")):
        try:
            data = json.loads(f.read_text())
        except (OSError, json.JSONDecodeError):
            continue  # a half-written or hand-mangled file must not break the list
        if isinstance(data, dict) and isinstance(data.get("roots"), list):
            traces.append(data)
    return traces


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "backend": BACKEND, "model": MODEL}
