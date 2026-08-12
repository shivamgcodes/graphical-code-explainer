"""CLI backend for the AI Assist proxy — Claude Code subscription instead of an API key.

Selected with ASSIST_BACKEND=cli (see assist_server.py). Speaks the exact same
SSE wire format as the API backend (raw Anthropic stream events), so the
frontend is unchanged. Under the hood it drives the Claude Agent SDK
(`claude-agent-sdk`), which spawns the locally logged-in `claude` CLI — usage
bills against the Claude Code subscription.

How the browser-owned tool loop maps onto the SDK's server-owned loop:

- The SDK holds one live session per conversation. Each POST /api/chat from the
  frontend either delivers a new user message (client.query) or tool results.
- The frontend's tools are registered as in-process MCP tools whose handlers
  simply block on a future. When the model calls one, the raw stream events
  (content_block_start tool_use → message_delta stop_reason=tool_use) are
  forwarded to the browser and the HTTP response ends — exactly like the API
  backend. The browser executes the tool and POSTs the tool_result back, which
  resolves the future; the SDK's loop resumes and the next POST streams the
  continuation.
- MCP tool names arrive as "mcp__graph__<name>" in the raw events; they are
  rewritten back to "<name>" before forwarding so the frontend sees its own
  tool names.

Limitations: one conversation at a time (matches the frontend); the system
prompt is fixed per conversation (it only varies per loaded dataset — a change
resets the session).

Env vars:
    ASSIST_CLI_MODEL   Claude Code model alias/id, default "opus"
"""

from __future__ import annotations

import asyncio
import json
import os
from collections import defaultdict, deque
from typing import Any, AsyncIterator

from claude_agent_sdk import (
    ClaudeAgentOptions,
    ClaudeSDKClient,
    ResultMessage,
    StreamEvent,
    create_sdk_mcp_server,
    tool,
)

CLI_MODEL = os.environ.get("ASSIST_CLI_MODEL", "opus")
MCP_SERVER = "graph"
MCP_PREFIX = f"mcp__{MCP_SERVER}__"


def _sse(data: str) -> str:
    return f"data: {data}\n\n"


def _proxy_error(message: str) -> str:
    return _sse(json.dumps({"type": "proxy_error", "error": message}))


def _system_text(system: Any) -> str:
    if isinstance(system, str):
        return system
    if isinstance(system, list):
        return "\n".join(b.get("text", "") for b in system if isinstance(b, dict))
    return ""


class _Session:
    """One SDK session bridging a single frontend conversation."""

    def __init__(self, system: str, tools_fp: str) -> None:
        self.system = system
        self.tools_fp = tools_fp
        self.client: ClaudeSDKClient | None = None
        self.events: AsyncIterator[Any] | None = None
        self.lock = asyncio.Lock()
        self.consumed = 0  # frontend history messages already processed
        # tool-call plumbing: handler futures + results that arrived first
        self.pending: dict[str, deque[asyncio.Future]] = defaultdict(deque)
        self.early_results: dict[str, deque[dict]] = defaultdict(deque)
        self.tooluse_names: dict[str, str] = {}  # tool_use id -> short name

    def make_tools(self, defs: list[dict]) -> list:
        sdk_tools = []
        for d in defs:
            sdk_tools.append(self._make_tool(d))
        return sdk_tools

    def _make_tool(self, d: dict):
        name = d["name"]

        @tool(name, d["description"], d["input_schema"])
        async def handler(args: dict[str, Any]) -> dict[str, Any]:
            if self.early_results[name]:
                res = self.early_results[name].popleft()
            else:
                fut: asyncio.Future = asyncio.get_running_loop().create_future()
                self.pending[name].append(fut)
                res = await fut
            return {
                "content": [{"type": "text", "text": res.get("content") or ""}],
                "is_error": bool(res.get("is_error")),
            }

        return handler

    async def start(self, tool_defs: list[dict]) -> None:
        options = ClaudeAgentOptions(
            model=CLI_MODEL,
            system_prompt=self.system,  # replaces the Claude Code system prompt
            mcp_servers={
                MCP_SERVER: create_sdk_mcp_server(
                    name=MCP_SERVER, version="1.0.0", tools=self.make_tools(tool_defs)
                )
            },
            allowed_tools=[MCP_PREFIX + d["name"] for d in tool_defs],
            tools=[],  # no built-in tools — the browser owns the tool surface
            permission_mode="bypassPermissions",
            include_partial_messages=True,  # raw Anthropic stream events
            max_turns=60,
        )
        self.client = ClaudeSDKClient(options=options)
        await self.client.connect()
        self.events = self.client.receive_messages()

    async def close(self) -> None:
        for q in self.pending.values():
            while q:
                fut = q.popleft()
                if not fut.done():
                    fut.set_result({"content": "Conversation reset.", "is_error": True})
        if self.client is not None:
            try:
                await self.client.disconnect()
            except Exception:
                pass

    def resolve_tool_results(self, blocks: list[dict]) -> None:
        for b in blocks:
            if not isinstance(b, dict) or b.get("type") != "tool_result":
                continue
            content = b.get("content")
            if isinstance(content, list):  # list-of-blocks form
                content = "\n".join(
                    c.get("text", "") for c in content if isinstance(c, dict)
                )
            res = {"content": content or "", "is_error": bool(b.get("is_error"))}
            name = self.tooluse_names.get(b.get("tool_use_id", ""), "")
            q = self.pending.get(name)
            if q:
                fut = q.popleft()
                if not fut.done():
                    fut.set_result(res)
            else:
                self.early_results[name].append(res)

    def has_pending(self) -> bool:
        return any(q for q in self.pending.values())


_session: _Session | None = None


def _rewrite_event(ev: dict, session: _Session) -> dict:
    """Strip the MCP prefix from tool_use names so the frontend sees its tool names."""
    if ev.get("type") == "content_block_start":
        cb = ev.get("content_block") or {}
        if cb.get("type") == "tool_use":
            name = cb.get("name", "")
            if name.startswith(MCP_PREFIX):
                cb["name"] = name[len(MCP_PREFIX) :]
            session.tooluse_names[cb.get("id", "")] = cb.get("name", "")
    return ev


async def stream_turn(system: Any, messages: list[Any], tools: list[Any]) -> AsyncIterator[str]:
    """One SSE response: deliver new frontend messages to the SDK, stream until
    the model ends its turn or blocks on a browser tool."""
    global _session
    system_text = _system_text(system)
    tools_fp = json.dumps([t.get("name") for t in tools or []], sort_keys=True)

    try:
        # Session reset: new/shorter conversation, or dataset (system prompt) changed.
        if (
            _session is None
            or _session.system != system_text
            or _session.tools_fp != tools_fp
            or len(messages) <= _session.consumed
        ):
            if _session is not None:
                await _session.close()
            _session = _Session(system_text, tools_fp)
            await _session.start(tools or [])
        session = _session

        async with session.lock:
            new_msgs = messages[session.consumed :]
            session.consumed = len(messages)

            user_text: str | None = None
            delivered_results = False
            for m in new_msgs:
                if not isinstance(m, dict) or m.get("role") != "user":
                    continue  # assistant echoes of what the SDK already produced
                content = m.get("content")
                if isinstance(content, str):
                    user_text = content
                elif isinstance(content, list):
                    tool_results = [
                        b for b in content if isinstance(b, dict) and b.get("type") == "tool_result"
                    ]
                    if tool_results:
                        session.resolve_tool_results(tool_results)
                        delivered_results = True
                    texts = [
                        b.get("text", "")
                        for b in content
                        if isinstance(b, dict) and b.get("type") == "text"
                    ]
                    if texts:
                        user_text = "\n".join(texts)

            if user_text is not None:
                await session.client.query(user_text)  # type: ignore[union-attr]
            elif not delivered_results:
                yield _proxy_error("assist cli backend: nothing to do for this request")
                return

            stop_reason: str | None = None
            assert session.events is not None
            async for message in session.events:
                if isinstance(message, StreamEvent):
                    if message.parent_tool_use_id is not None:
                        continue
                    ev = _rewrite_event(dict(message.event), session)
                    ev_type = ev.get("type")
                    if ev_type == "message_delta":
                        delta = ev.get("delta") or {}
                        stop_reason = delta.get("stop_reason") or stop_reason
                    yield _sse(json.dumps(ev))
                    if ev_type == "message_stop":
                        # tool_use → browser executes and POSTs back; anything
                        # else ends the run. Either way this response is done.
                        return
                elif isinstance(message, ResultMessage):
                    return
    except FileNotFoundError:
        yield _proxy_error(
            "Claude Code CLI not found — install it and log in, or unset ASSIST_BACKEND"
        )
    except GeneratorExit:
        # Browser aborted mid-stream. If the SDK is mid-generation (no tools
        # pending), interrupt it so it doesn't keep burning tokens.
        if _session is not None and _session.client is not None and not _session.has_pending():
            asyncio.get_running_loop().create_task(_interrupt_quietly(_session.client))
        raise
    except Exception as e:  # never leave the SSE stream hanging
        yield _proxy_error(f"Assist CLI backend error: {e}")


async def _interrupt_quietly(client: ClaudeSDKClient) -> None:
    try:
        await client.interrupt()
    except Exception:
        pass
