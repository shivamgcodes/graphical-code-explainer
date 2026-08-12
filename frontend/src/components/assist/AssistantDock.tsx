import { useEffect, useRef, useState } from 'react'
import {
  Sparkles,
  Eraser,
  X,
  Send,
  Square,
  Pin,
  Search,
  Workflow,
  Eye,
  BookOpen,
  ListTree,
  MousePointerClick,
  Undo2,
} from 'lucide-react'
import { useAssistant } from '@/assist/store'
import { sendUserMessage, stopRun } from '@/assist/orchestrator'
import { useGraph } from '@/lib/store'
import type { ActionLogEntry, ApiMessage, ToolUseBlock } from '@/assist/types'

const DOCK_W = 380

export function AssistantDock() {
  const open = useAssistant((s) => s.open)

  return (
    <aside
      className="relative h-full shrink-0 overflow-hidden border-l border-hairline bg-surface-panel transition-[width] duration-[260ms] ease-ui"
      style={{ width: open ? DOCK_W : 0 }}
      aria-hidden={!open}
    >
      {open && <DockContent />}
    </aside>
  )
}

function DockContent() {
  const status = useAssistant((s) => s.status)

  return (
    <div className="flex h-full flex-col" style={{ width: DOCK_W }} role="complementary" aria-label="Assistant">
      <Header />
      <MessageList />
      {status === 'error' && <ErrorCard />}
      <Composer />
    </div>
  )
}

function Header() {
  return (
    <div className="flex items-center gap-2 border-b border-hairline px-5 pb-4 pt-4">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-edge-active/10 text-edge-active">
        <Sparkles size={14} />
      </span>
      <h2 className="flex-1 truncate text-[13px] font-medium text-ink">Assistant</h2>
      <button
        onClick={() => useAssistant.getState().clearConversation()}
        className="rounded-md p-1.5 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
        aria-label="Clear conversation"
        title="Clear conversation"
      >
        <Eraser size={15} />
      </button>
      <button
        onClick={() => useAssistant.getState().toggleOpen()}
        className="rounded-md p-1.5 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
        aria-label="Close assistant"
      >
        <X size={16} />
      </button>
    </div>
  )
}

// ── Message stream ──

function MessageList() {
  const apiMessages = useAssistant((s) => s.apiMessages)
  const streamingText = useAssistant((s) => s.streamingText)
  const status = useAssistant((s) => s.status)
  const scrollRef = useRef<HTMLDivElement>(null)
  // True while the user is at (or near) the bottom — only then do we autoscroll.
  const pinnedRef = useRef(true)
  const userTurnsRef = useRef(0)

  // Keep pinned to the bottom as messages arrive / stream, unless the user
  // scrolled up to read; sending a new message re-pins.
  useEffect(() => {
    const userTurns = apiMessages.filter((m) => m.role === 'user').length
    if (userTurns > userTurnsRef.current) pinnedRef.current = true
    userTurnsRef.current = userTurns
    const el = scrollRef.current
    if (el && pinnedRef.current) el.scrollTop = el.scrollHeight
  }, [apiMessages, streamingText])

  const visible = apiMessages.filter(isRenderable)

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        const el = e.currentTarget
        pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
      }}
      className="flex-1 overflow-y-auto px-4 py-4"
    >
      {visible.length === 0 && !streamingText ? (
        <Onboarding />
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((m, i) => (
            <Message key={i} message={m} />
          ))}
          {status === 'thinking' && streamingText && <StreamingParagraph text={streamingText} />}
        </div>
      )}
    </div>
  )
}

/** tool_result-only user turns are internal plumbing — never rendered. */
function isRenderable(m: ApiMessage): boolean {
  if (m.role === 'assistant') return true
  return typeof m.content === 'string'
}

function Onboarding() {
  return (
    <p className="px-2 py-6 text-center text-[13px] leading-relaxed text-ink-faint">
      Ask me to explain any part of this repo — I can navigate, pin, focus flows, and build
      execution flows for you.
    </p>
  )
}

function Message({ message }: { message: ApiMessage }) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end pl-8">
        <div className="rounded-lg border border-edge-active/30 bg-edge-active/10 px-3 py-2 text-[13px] leading-relaxed text-ink whitespace-pre-wrap">
          {typeof message.content === 'string' ? message.content : null}
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      {message.content.map((block, i) =>
        block.type === 'text' ? (
          <Prose key={i} text={block.text} />
        ) : block.type === 'tool_use' ? (
          <ActionPill key={block.id} block={block} />
        ) : null, // thinking blocks are kept for the API, never rendered
      )}
    </div>
  )
}

/** Assistant prose with `code` spans rendered in mono. */
function Prose({ text }: { text: string }) {
  return (
    <p className="text-[13px] leading-relaxed text-ink-muted whitespace-pre-wrap">
      {text.split(/(`[^`\n]+`)/).map((part, i) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
          <code key={i} className="font-mono text-[12px] text-ink">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </p>
  )
}

function StreamingParagraph({ text }: { text: string }) {
  return (
    <p className="text-[13px] leading-relaxed text-ink-muted whitespace-pre-wrap">
      {text}
      <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-edge-active align-middle" />
    </p>
  )
}

// ── Action pills ──

const READ_TOOL_RE = /^(get_|keyword_search|grep_source)/

function toolIcon(name: string) {
  if (name === 'pin' || name === 'unpin') return Pin
  if (name === 'enter_focus') return Workflow
  if (name === 'highlight') return Eye
  if (name === 'open_source') return BookOpen
  if (name === 'emit_flow') return ListTree
  if (READ_TOOL_RE.test(name)) return Search
  return MousePointerClick
}

/** Best-effort key argument for the pill label. */
function keyArg(input: Record<string, unknown>): string | null {
  for (const k of ['node_id', 'query', 'entry_node_id', 'edge_id']) {
    const v = input[k]
    if (typeof v === 'string' && v) return v
  }
  const first = Object.values(input).find((v) => typeof v === 'string' && v)
  return typeof first === 'string' ? first : null
}

/** Node ids the pill should highlight on hover. */
function pillNodeIds(input: Record<string, unknown>, entry: ActionLogEntry | undefined): string[] {
  if (entry && entry.nodeIds.length > 0) return entry.nodeIds
  const ids: string[] = []
  const single = input['node_id']
  if (typeof single === 'string') ids.push(single)
  const many = input['node_ids'] ?? input['anchor_ids']
  if (Array.isArray(many)) for (const v of many) if (typeof v === 'string') ids.push(v)
  return ids
}

function ActionPill({ block }: { block: ToolUseBlock }) {
  const actionLog = useAssistant((s) => s.actionLog)
  const [hovered, setHovered] = useState(false)

  const arg = keyArg(block.input)
  // The orchestrator logs act tools with the tool_use id.
  const entry = actionLog.find((a) => a.id === block.id)
  const isRead = !entry && READ_TOOL_RE.test(block.name)
  const nodeIds = pillNodeIds(block.input, entry)
  const hoverId = nodeIds.length > 0 ? nodeIds[0] : null
  const Icon = toolIcon(block.name)

  // Clear our hover-highlight on unmount so it can't outlive the pill.
  useEffect(
    () => () => {
      if (hoverId && useGraph.getState().hoveredId === hoverId) useGraph.getState().setHovered(null)
    },
    [hoverId],
  )

  const onEnter = () => {
    setHovered(true)
    if (hoverId) useGraph.getState().setHovered(hoverId)
  }
  const onLeave = () => {
    setHovered(false)
    if (hoverId) useGraph.getState().setHovered(null)
  }

  return (
    <div
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      className={`flex items-center gap-2 rounded-md border border-hairline bg-black/20 px-2 py-1 font-mono text-[11px] ${
        isRead ? 'text-ink-faint' : 'text-ink-muted'
      }`}
    >
      <Icon size={12} className={isRead ? 'text-ink-faint' : 'text-edge-active'} />
      <span className="truncate">
        {block.name}
        {arg && <span className={isRead ? '' : 'text-ink'}> {arg}</span>}
      </span>
      {entry && hovered && (
        <button
          onClick={() => useAssistant.getState().undoAction(entry.id)}
          className="ml-auto flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
          aria-label={`Undo: ${entry.summary}`}
        >
          <Undo2 size={11} />
          undo
        </button>
      )}
    </div>
  )
}

// ── Error card ──

function ErrorCard() {
  const error = useAssistant((s) => s.error)
  return (
    <div className="mx-4 mb-3 rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-[12px] leading-relaxed text-ink">
      <div>{error ?? 'Something went wrong.'}</div>
      <div className="mt-1 text-ink-faint">
        Check the assist server (uvicorn backend.assist_server:app --port 8000)
      </div>
      <button
        onClick={() => {
          const a = useAssistant.getState()
          a.setError(null)
          a.setStatus('idle')
        }}
        className="mt-1.5 rounded-md border border-hairline px-2 py-0.5 text-[11px] text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
      >
        Dismiss
      </button>
    </div>
  )
}

// ── Composer ──

function Composer() {
  const status = useAssistant((s) => s.status)
  const currentTool = useAssistant((s) => s.currentTool)
  const [text, setText] = useState('')
  const busy = status === 'thinking' || status === 'acting'

  const send = () => {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    setText('')
    void sendUserMessage(trimmed)
  }

  const rows = Math.min(3, Math.max(1, text.split('\n').length))

  return (
    <div className="border-t border-hairline p-3">
      {busy && (
        <div className="mb-2 flex items-center gap-2 font-mono text-[11px] text-ink-faint">
          <span className="flex-1 truncate">
            {status === 'acting' && currentTool ? `acting: ${currentTool}` : 'thinking…'}
          </span>
          <button
            onClick={() => stopRun()}
            className="flex items-center gap-1 rounded-md border border-hairline px-2 py-0.5 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
            aria-label="Stop run"
          >
            <Square size={10} />
            Stop
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              send()
            }
          }}
          rows={rows}
          disabled={busy}
          placeholder="Ask about this repo…"
          className="min-w-0 flex-1 resize-none rounded-lg border border-hairline bg-black/20 px-3 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active disabled:opacity-50"
          aria-label="Message the assistant"
        />
        <button
          onClick={send}
          disabled={busy || !text.trim()}
          className="rounded-md p-2 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active disabled:opacity-40 disabled:hover:bg-transparent"
          aria-label="Send message"
        >
          <Send size={15} />
        </button>
      </div>
    </div>
  )
}
