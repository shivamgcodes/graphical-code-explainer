import { create } from 'zustand'
import type { ActionLogEntry, ApiMessage, AssistStatus, Flow } from '@/assist/types'
import { restoreView } from '@/assist/tools'
import { fetchTraceRuns, mergeRuns } from '@/assist/traces'
import { useGraph } from '@/lib/store'

interface AssistStore {
  /** Whether the assistant dock is shown. */
  open: boolean
  status: AssistStatus
  /** Name of the tool currently executing (shown in the status line). */
  currentTool: string | null
  error: string | null
  /** Full conversation in Anthropic wire format (what we send to the proxy). */
  apiMessages: ApiMessage[]
  /** Text of the assistant turn currently streaming in. */
  streamingText: string
  /** Reversible act-tool invocations, oldest first. */
  actionLog: ActionLogEntry[]
  /** Saved execution-flow artifacts for this dataset. */
  flows: Flow[]
  /** Merged RECORDED flow(s) served by the backend from traces/ — not persisted,
   * re-fetched per dataset (the trace files on disk are the source of truth). */
  recordedFlows: Flow[]
  activeFlowId: string | null
  railTab: 'structure' | 'flows'

  toggleOpen: () => void
  setStatus: (s: AssistStatus) => void
  setCurrentTool: (t: string | null) => void
  setError: (e: string | null) => void
  setStreamingText: (t: string) => void
  pushApiMessage: (m: ApiMessage) => void
  logAction: (a: ActionLogEntry) => void
  /** Revert one action by restoring its logged prior snapshot. */
  undoAction: (id: string) => void
  /** Insert or replace by id; makes it the active flow and switches the rail tab. */
  addFlow: (f: Flow) => void
  setRecordedFlows: (flows: Flow[]) => void
  setActiveFlow: (id: string | null) => void
  setRailTab: (t: 'structure' | 'flows') => void
  /** Reset the chat + run state. Flows survive (session artifacts). */
  clearConversation: () => void
}

export const useAssistant = create<AssistStore>((set, get) => ({
  open: false,
  status: 'idle',
  currentTool: null,
  error: null,
  apiMessages: [],
  streamingText: '',
  actionLog: [],
  flows: [],
  recordedFlows: [],
  activeFlowId: null,
  railTab: 'structure',

  toggleOpen: () => set((s) => ({ open: !s.open })),
  setStatus: (status) => set({ status }),
  setCurrentTool: (currentTool) => set({ currentTool }),
  setError: (error) => set({ error }),
  setStreamingText: (streamingText) => set({ streamingText }),
  pushApiMessage: (m) => set((s) => ({ apiMessages: [...s.apiMessages, m] })),
  logAction: (a) => set((s) => ({ actionLog: [...s.actionLog, a] })),

  undoAction: (id) => {
    const log = get().actionLog
    const idx = log.findIndex((a) => a.id === id)
    if (idx === -1) return
    // Restoring an older snapshot also wipes the effects of every later action,
    // so drop the undone entry AND everything after it — a later entry's "undo"
    // would otherwise redo state the user just reverted.
    restoreView(log[idx].before)
    set({ actionLog: log.slice(0, idx) })
  },

  addFlow: (f) =>
    set((s) => {
      const exists = s.flows.some((x) => x.id === f.id)
      return {
        flows: exists ? s.flows.map((x) => (x.id === f.id ? f : x)) : [...s.flows, f],
        activeFlowId: f.id,
        railTab: 'flows',
      }
    }),

  setRecordedFlows: (recordedFlows) => set({ recordedFlows }),
  setActiveFlow: (activeFlowId) => set({ activeFlowId }),
  setRailTab: (railTab) => set({ railTab }),

  clearConversation: () =>
    set({ apiMessages: [], streamingText: '', actionLog: [], status: 'idle', error: null }),
}))

// ── Persistence (docs/ai-assist/context-model.md → Persistence) ──
// {apiMessages, flows, activeFlowId} round-trip through localStorage per dataset,
// so returning to a repo restores the conversation and its flow artifacts.

interface PersistedAssist {
  apiMessages: ApiMessage[]
  flows: Flow[]
  activeFlowId: string | null
}

const storageKey = (datasetKey: string) => `assist:v1:${datasetKey}`

// Shallow element guards — persisted JSON is untrusted (old schema versions,
// hand-edited storage), so drop any element that doesn't match the wire shape.

function isApiMessage(x: unknown): x is ApiMessage {
  if (typeof x !== 'object' || x === null) return false
  const m = x as { role?: unknown; content?: unknown }
  if (m.role === 'user') return typeof m.content === 'string' || Array.isArray(m.content)
  if (m.role === 'assistant') return Array.isArray(m.content)
  return false
}

function isFlow(x: unknown): x is Flow {
  if (typeof x !== 'object' || x === null) return false
  const f = x as Partial<Flow>
  return (
    typeof f.id === 'string' &&
    typeof f.title === 'string' &&
    typeof f.entryNodeId === 'string' &&
    typeof f.createdAt === 'string' &&
    Array.isArray(f.steps)
  )
}

function loadPersisted(datasetKey: string): PersistedAssist {
  const empty: PersistedAssist = { apiMessages: [], flows: [], activeFlowId: null }
  try {
    const raw = localStorage.getItem(storageKey(datasetKey))
    if (!raw) return empty
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return empty
    const p = parsed as Partial<PersistedAssist>
    return {
      apiMessages: Array.isArray(p.apiMessages) ? p.apiMessages.filter(isApiMessage) : [],
      flows: Array.isArray(p.flows) ? p.flows.filter(isFlow) : [],
      activeFlowId: typeof p.activeFlowId === 'string' ? p.activeFlowId : null,
    }
  } catch {
    return empty
  }
}

function savePersisted(datasetKey: string) {
  const { apiMessages, flows, activeFlowId } = useAssistant.getState()
  const data: PersistedAssist = { apiMessages, flows, activeFlowId }
  try {
    localStorage.setItem(storageKey(datasetKey), JSON.stringify(data))
  } catch {
    // Quota exceeded / storage unavailable — persistence is best-effort.
  }
}

/** A run interrupted mid tool-loop persists an assistant turn whose tool_use
 * blocks never got results — the API rejects that history forever. Cap it with
 * synthetic error tool_results so the conversation stays continuable. */
function repairDangling(messages: ApiMessage[]): ApiMessage[] {
  const last = messages[messages.length - 1]
  if (!last || last.role !== 'assistant' || !Array.isArray(last.content)) return messages
  const toolUses = last.content.filter((b) => b?.type === 'tool_use')
  if (toolUses.length === 0) return messages
  return [
    ...messages,
    {
      role: 'user',
      content: toolUses.map((b) => ({
        type: 'tool_result' as const,
        tool_use_id: b.id,
        content: 'Tool call was interrupted and never ran.',
        is_error: true,
      })),
    },
  ]
}

/** Fetch + merge this dataset's recorded traces (async; drops stale results). */
function loadRecordedFlows(datasetKey: string) {
  void fetchTraceRuns(datasetKey).then((runs) => {
    // the dataset may have been swapped while the fetch was in flight
    if (useGraph.getState().datasetKey !== datasetKey) return
    const merged = mergeRuns(runs, datasetKey)
    useAssistant.getState().setRecordedFlows(merged ? [merged] : [])
  })
}

/** Load a dataset's saved state into the store, resetting any in-progress run. */
function hydrate(datasetKey: string) {
  const saved = loadPersisted(datasetKey)
  useAssistant.setState({
    apiMessages: repairDangling(saved.apiMessages),
    flows: saved.flows,
    recordedFlows: [],
    activeFlowId: saved.activeFlowId,
    streamingText: '',
    actionLog: [],
    status: 'idle',
    currentTool: null,
    error: null,
  })
}

let hydrating = false
let saveTimer: ReturnType<typeof setTimeout> | null = null

hydrating = true
hydrate(useGraph.getState().datasetKey)
hydrating = false
loadRecordedFlows(useGraph.getState().datasetKey)

// Debounced save on any change to the persisted slice.
useAssistant.subscribe((s, prev) => {
  if (hydrating) return
  if (s.apiMessages === prev.apiMessages && s.flows === prev.flows && s.activeFlowId === prev.activeFlowId) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => savePersisted(useGraph.getState().datasetKey), 300)
})

// Dataset swap → flush any pending save for the old dataset, then hydrate the new one.
let lastDatasetKey = useGraph.getState().datasetKey
useGraph.subscribe((s) => {
  if (s.datasetKey === lastDatasetKey) return
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
    savePersisted(lastDatasetKey)
  }
  lastDatasetKey = s.datasetKey
  hydrating = true
  hydrate(s.datasetKey)
  hydrating = false
  loadRecordedFlows(s.datasetKey)
})

// Dev-only: expose the store for headless screenshot/verification harnesses.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as { __assist: typeof useAssistant }).__assist = useAssistant
  // Harnesses inject fake trace runs and assert the merged rendering.
  ;(window as unknown as { __assistMergeRuns: typeof mergeRuns }).__assistMergeRuns = mergeRuns
}
