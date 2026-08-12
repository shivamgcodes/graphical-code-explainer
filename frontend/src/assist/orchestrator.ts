// Browser-side agentic loop (docs/ai-assist/architecture.md). Streams from the
// /api/chat proxy, executes tools locally via assist/tools, and drives the
// useAssistant store. Stateless server — the conversation lives here.
import type {
  AssistantContentBlock,
  TextBlock,
  ToolExecution,
  ToolResultBlock,
  ToolUseBlock,
} from '@/assist/types'
import { useAssistant } from '@/assist/store'
import { TOOL_DEFINITIONS, executeTool, buildSystemPrompt } from '@/assist/tools'

const MAX_TURNS = 30
const ACT_PAUSE_MS = 350 // pacing between act tools (ui-ux.md)

let controller: AbortController | null = null

// Abort-aware: resolves early when the signal fires so a user stop isn't
// stuck behind the inter-tool pacing delay.
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((r) => {
    const t = setTimeout(done, ms)
    function done() {
      signal?.removeEventListener('abort', done)
      clearTimeout(t)
      r()
    }
    signal?.addEventListener('abort', done, { once: true })
  })

/** Raw SSE event from the proxy (subset of Anthropic stream events we consume). */
interface StreamEvent {
  type: string
  index?: number
  content_block?: { type: string; id?: string; name?: string; text?: string; thinking?: string }
  delta?: {
    type?: string
    text?: string
    partial_json?: string
    thinking?: string
    signature?: string
    stop_reason?: string | null
  }
  error?: string
}

/** In-flight content block being assembled from deltas. */
type PendingBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string; signature: string }
  | { type: 'tool_use'; id: string; name: string; inputJson: string }

interface TurnResult {
  blocks: AssistantContentBlock[]
  stopReason: string | null
}

// ── One model turn: POST + SSE parse ──

async function streamTurn(signal: AbortSignal): Promise<TurnResult> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system: [{ type: 'text', text: buildSystemPrompt(), cache_control: { type: 'ephemeral' } }],
      messages: useAssistant.getState().apiMessages,
      tools: TOOL_DEFINITIONS,
    }),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`chat proxy failed (${res.status})`)

  const { setStreamingText } = useAssistant.getState()
  const pending: PendingBlock[] = [] // by content block index
  const finalized = new Set<number>()
  const done: AssistantContentBlock[] = []
  let stopReason: string | null = null

  const fullText = () =>
    pending
      .filter((b): b is PendingBlock & { type: 'text' } => b?.type === 'text')
      .map((b) => b.text)
      .join('')

  const finalize = (idx: number) => {
    const block = pending[idx]
    if (!block || finalized.has(idx)) return
    finalized.add(idx)
    if (block.type === 'text') {
      // Empty text blocks 400 on the API — drop them here rather than persist.
      if (block.text.trim().length > 0) done.push({ type: 'text', text: block.text })
    } else if (block.type === 'thinking') {
      done.push({ type: 'thinking', thinking: block.thinking, signature: block.signature })
    } else {
      let input: Record<string, unknown> = {}
      try {
        input = JSON.parse(block.inputJson || '{}') as Record<string, unknown>
      } catch {
        // half-parsed input — keep the block with empty input rather than break the wire format
      }
      done.push({ type: 'tool_use', id: block.id, name: block.name, input })
    }
  }

  const handleEvent = (ev: StreamEvent) => {
    switch (ev.type) {
      case 'proxy_error':
        throw new Error(ev.error ?? 'proxy error')
      case 'content_block_start': {
        const cb = ev.content_block
        if (!cb || ev.index === undefined) return
        if (cb.type === 'text') pending[ev.index] = { type: 'text', text: cb.text ?? '' }
        else if (cb.type === 'thinking')
          // claude-opus-5 thinks by default; blocks must be echoed back verbatim.
          // Never fed into setStreamingText — text may be empty with display omitted.
          pending[ev.index] = { type: 'thinking', thinking: cb.thinking ?? '', signature: '' }
        else if (cb.type === 'tool_use')
          pending[ev.index] = { type: 'tool_use', id: cb.id ?? '', name: cb.name ?? '', inputJson: '' }
        return
      }
      case 'content_block_delta': {
        const block = ev.index !== undefined ? pending[ev.index] : undefined
        if (!block || !ev.delta) return
        if (ev.delta.type === 'text_delta' && block.type === 'text') {
          block.text += ev.delta.text ?? ''
          setStreamingText(fullText())
        } else if (ev.delta.type === 'thinking_delta' && block.type === 'thinking') {
          block.thinking += ev.delta.thinking ?? ''
        } else if (ev.delta.type === 'signature_delta' && block.type === 'thinking') {
          block.signature = ev.delta.signature ?? ''
        } else if (ev.delta.type === 'input_json_delta' && block.type === 'tool_use') {
          block.inputJson += ev.delta.partial_json ?? ''
        }
        return
      }
      case 'content_block_stop':
        if (ev.index !== undefined) finalize(ev.index)
        return
      case 'message_delta':
        if (ev.delta?.stop_reason) stopReason = ev.delta.stop_reason
        return
    }
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done: streamDone, value } = await reader.read()
      if (streamDone) break
      buffer += decoder.decode(value, { stream: true })
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: ')) handleEvent(JSON.parse(line.slice(6)) as StreamEvent)
        }
      }
    }
    return { blocks: done, stopReason }
  } catch (err) {
    // On abort mid-stream, keep only completed text — never a half-formed tool_use.
    if (err instanceof Error && err.name === 'AbortError') {
      const textOnly: TextBlock[] = done.filter((b): b is TextBlock => b.type === 'text')
      pending.forEach((b, idx) => {
        if (b?.type === 'text' && !finalized.has(idx) && b.text.length > 0)
          textOnly.push({ type: 'text', text: b.text })
      })
      throw new AbortWithPartial(textOnly.filter((b) => b.text.length > 0))
    }
    throw err
  } finally {
    // proxy_error (and any other throw) must not leak the open reader.
    reader.cancel().catch(() => {})
  }
}

class AbortWithPartial extends Error {
  name = 'AbortError'
  constructor(public partialBlocks: TextBlock[]) {
    super('aborted')
  }
}

// ── Tool execution phase ──

async function runTools(blocks: ToolUseBlock[], signal: AbortSignal): Promise<ToolResultBlock[]> {
  const { setCurrentTool, logAction } = useAssistant.getState()
  const results: ToolResultBlock[] = []
  for (const block of blocks) {
    // Every tool_use must get exactly one tool_result — a skipped block leaves a
    // dangling tool_use and 400s every later send.
    if (signal.aborted) {
      results.push({
        type: 'tool_result',
        tool_use_id: block.id,
        content: 'Cancelled by user.',
        is_error: true,
      })
      continue
    }
    setCurrentTool(block.name)
    let exec: ToolExecution
    try {
      exec = executeTool(block.name, block.input)
    } catch (err) {
      // A throwing executor must not kill the run — surface it as an error result.
      const msg = err instanceof Error ? err.message : String(err)
      exec = { result: `Tool ${block.name} failed: ${msg}`, isError: true }
    }
    // Undo-pill correlation: the log entry id must be the tool_use block id.
    if (exec.action) logAction({ ...exec.action, id: block.id })
    results.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content: exec.result,
      is_error: exec.isError,
    })
    if (exec.action) await sleep(ACT_PAUSE_MS, signal) // act tools animate; let the canvas breathe
  }
  setCurrentTool(null)
  return results
}

// ── Public API ──

export async function sendUserMessage(text: string): Promise<void> {
  const state = useAssistant.getState()
  if (state.status === 'thinking' || state.status === 'acting') {
    console.warn('assist: run already in progress, ignoring message')
    return
  }
  const { pushApiMessage, setStatus, setError, setStreamingText } = useAssistant.getState()

  controller = new AbortController()
  const signal = controller.signal

  pushApiMessage({ role: 'user', content: text })
  setStatus('thinking')
  setError(null)

  try {
    let finished = false
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const { blocks, stopReason } = await streamTurn(signal)
      setStreamingText('')
      // A non-tool_use stop with tool_use blocks (max_tokens / refusal / null)
      // would leave a dangling tool_use → 400 on every later send. Drop them;
      // keep thinking + text blocks.
      const persistable =
        stopReason === 'tool_use' ? blocks : blocks.filter((b) => b.type !== 'tool_use')
      if (persistable.length > 0) pushApiMessage({ role: 'assistant', content: persistable })

      if (stopReason === 'tool_use') {
        setStatus('acting')
        const toolUses = blocks.filter((b): b is ToolUseBlock => b.type === 'tool_use')
        const results = await runTools(toolUses, signal)
        // Always persist the results — even when aborted, every tool_use needs
        // its tool_result or the conversation is unusable afterwards.
        pushApiMessage({ role: 'user', content: results })
        if (signal.aborted) {
          finished = true
          break
        }
        setStatus('thinking')
        continue
      }

      if (stopReason === 'refusal' && blocks.length === 0) {
        pushApiMessage({
          role: 'assistant',
          content: [{ type: 'text', text: "I can't help with that request." }],
        })
      }
      finished = true
      break // end_turn / max_tokens / refusal / null — the run is over
    }
    if (!finished && !signal.aborted) {
      // 30-turn cap hit mid-tool-loop — say so instead of ending silently.
      pushApiMessage({
        role: 'assistant',
        content: [
          {
            type: 'text',
            text: 'I hit the turn limit for this run before finishing. Ask me to continue if you want me to keep going.',
          },
        ],
      })
    }
    setStatus('idle')
  } catch (err) {
    setStreamingText('')
    if (err instanceof Error && err.name === 'AbortError') {
      // User stop: keep whatever text completed; actions already logged remain.
      if (err instanceof AbortWithPartial && err.partialBlocks.length > 0) {
        pushApiMessage({ role: 'assistant', content: err.partialBlocks })
      }
      setStatus('idle')
      return
    }
    setError(err instanceof Error ? err.message : String(err))
    setStatus('error')
  } finally {
    controller = null
  }
}

export function stopRun(): void {
  controller?.abort()
}
