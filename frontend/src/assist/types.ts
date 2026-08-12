// AI Assist shared types — the single source of truth for Slice 1 (chat spine)
// and Slice 2 (execution flows). See docs/ai-assist/ for the design.

// ── Execution Flow artifact (docs/ai-assist/execution-flow.md) ──

export type FlowStepKind = 'call' | 'loop' | 'branch'

export interface FlowStep {
  /** 1-based order of first execution across the whole flow. */
  seq: number
  /** Graph node id, or null for out-of-graph calls (stdlib etc.) — rendered inert. */
  nodeId: string | null
  /** Display name, e.g. "validate()". */
  label: string
  /** Line in the PARENT's source where this call happens. */
  callSiteLine?: number
  /** One-liner: "loop: per item", "if error", "via retry wrapper". */
  note?: string
  kind: FlowStepKind
  /** RECORDED = from a runtime trace (backend/appmap_to_trace.py) — a fact. */
  confidence: 'EXTRACTED' | 'INFERRED' | 'RECORDED'
  children: FlowStep[]
  /** Recorded flows: which runs took this step (subset of Flow.runs = a branch). */
  runs?: string[]
  /** Recorded flows: recursive call folded here (rendered with a ⟲ marker). */
  recursion?: boolean
}

export interface Flow {
  id: string
  /** e.g. "Execution flow · handle_request()" */
  title: string
  /** The root step's node id. */
  entryNodeId: string
  steps: FlowStep[]
  createdAt: string
  /** Undefined/'llm' = chat-created; 'recorded' = merged from runtime traces. */
  source?: 'llm' | 'recorded'
  /** Recorded flows: labels of every run merged into this tree. */
  runs?: string[]
}

// ── Chat conversation (Anthropic Messages wire format, subset we use) ──

export interface TextBlock {
  type: 'text'
  text: string
}

/** Echoed back verbatim on multi-turn — claude-opus-5 thinks by default and
 * the API requires thinking blocks preserved when continuing a tool loop. */
export interface ThinkingBlock {
  type: 'thinking'
  thinking: string
  signature: string
}

export interface ToolUseBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}

export interface ToolResultBlock {
  type: 'tool_result'
  tool_use_id: string
  content: string
  is_error?: boolean
}

export type AssistantContentBlock = TextBlock | ThinkingBlock | ToolUseBlock
export type UserContentBlock = TextBlock | ToolResultBlock

export type ApiMessage =
  | { role: 'user'; content: string | UserContentBlock[] }
  | { role: 'assistant'; content: AssistantContentBlock[] }

// ── Assistant run state ──

export type AssistStatus = 'idle' | 'thinking' | 'acting' | 'error'

/** One reversible act-tool invocation, rendered as a pill in the chat. */
export interface ActionLogEntry {
  id: string
  /** Tool name, e.g. "pin", "enter_focus". */
  tool: string
  /** Human-readable summary, e.g. "pinned db.fetch_user". */
  summary: string
  /** Node ids the action touched (for hover-highlight on the canvas). */
  nodeIds: string[]
  /** View state BEFORE the action — restoring it is the undo. */
  before: ViewSnapshot
}

/** Everything needed to restore the canvas exactly (subset of useGraph). */
export interface ViewSnapshot {
  path: string[]
  addedIds: string[]
  hiddenIds: string[]
  selectedId: string | null
  /** The full FlowFocus object (anchors + computed corridor + pins), restored
   * by reference — re-deriving via enterFlowFocus loses the frozen pins. */
  focus: import('@/lib/flowFocus').FlowFocus | null
}

// ── Tool execution contract (assist/tools.ts) ──

export interface ToolExecution {
  /** Serialized result fed back to the model as the tool_result content. */
  result: string
  isError?: boolean
  /** Set for act tools: the undo log entry (already includes `before`). */
  action?: ActionLogEntry
}

// ── SSE events from the backend proxy (backend/assist_server.py) ──
// The proxy forwards raw Anthropic stream events as JSON lines plus two
// synthetic terminators:
//   {"type":"proxy_error","error":"..."}   — request failed (auth, rate limit…)
// Regular Anthropic events we consume: message_start, content_block_start,
// content_block_delta (text_delta | input_json_delta), content_block_stop,
// message_delta (carries stop_reason), message_stop.
