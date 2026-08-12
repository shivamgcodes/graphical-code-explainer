// Recorded execution traces (docs/ai-assist/execution-flow.md → recorded flows).
// backend/appmap_to_trace.py writes one file per run to traces/<repo>/; the
// assist server exposes them at GET /api/traces/<repo>. This module fetches the
// runs and merges them into ONE calling-context tree, Jaeger-style: steps are
// keyed by their call path, so runs share a trunk and diverge where the code
// branched — a step carried by only some runs IS a discovered branch.
import type { Flow, FlowStep } from '@/assist/types'

export interface TraceStep {
  nodeId: string | null
  label: string
  count: number
  recursion?: boolean
  children: TraceStep[]
}

export interface TraceRun {
  version: number
  repo: string
  name: string
  command: string
  recordedAt: string
  roots: TraceStep[]
}

function isTraceRun(x: unknown): x is TraceRun {
  if (typeof x !== 'object' || x === null) return false
  const t = x as Partial<TraceRun>
  return typeof t.name === 'string' && typeof t.repo === 'string' && Array.isArray(t.roots)
}

/** Merge node keyed by step identity (nodeId, or label for out-of-graph). */
interface MergeNode {
  nodeId: string | null
  label: string
  recursion: boolean
  runs: string[]
  maxCount: number
  children: Map<string, MergeNode>
  order: number
}

function mergeInto(target: Map<string, MergeNode>, steps: TraceStep[], run: string): void {
  for (const s of steps) {
    const key = s.nodeId ?? `?${s.label}`
    let node = target.get(key)
    if (node === undefined) {
      node = {
        nodeId: s.nodeId,
        label: s.label,
        recursion: false,
        runs: [],
        maxCount: 0,
        children: new Map(),
        order: target.size, // first-seen order in the earliest run; newcomers append
      }
      target.set(key, node)
    }
    if (!node.runs.includes(run)) node.runs.push(run)
    node.maxCount = Math.max(node.maxCount, s.count)
    node.recursion = node.recursion || s.recursion === true
    mergeInto(node.children, s.children, run)
  }
}

function toFlowSteps(nodes: Map<string, MergeNode>, allRuns: string[], seq: { n: number }): FlowStep[] {
  return [...nodes.values()]
    .sort((a, b) => a.order - b.order)
    .map((n) => {
      const step: FlowStep = {
        seq: seq.n++,
        nodeId: n.nodeId,
        label: n.label,
        note: n.maxCount > 1 ? `×${n.maxCount}` : undefined,
        kind: 'call',
        confidence: 'RECORDED',
        children: [] as FlowStep[],
        runs: n.runs.length < allRuns.length ? n.runs : undefined,
        recursion: n.recursion || undefined,
      }
      step.children = toFlowSteps(n.children, allRuns, seq)
      return step
    })
}

/** Merge recorded runs into one RECORDED flow (null if there's nothing to show). */
export function mergeRuns(runs: TraceRun[], datasetKey: string): Flow | null {
  const valid = runs.filter(isTraceRun)
  if (valid.length === 0) return null
  const rootMap = new Map<string, MergeNode>()
  const names: string[] = []
  for (const run of valid) {
    // duplicate run labels would make coverage chips ambiguous — disambiguate
    const name = names.includes(run.name) ? `${run.name}#${names.length}` : run.name
    names.push(name)
    mergeInto(rootMap, run.roots, name)
  }
  const steps = toFlowSteps(rootMap, names, { n: 1 })
  if (steps.length === 0) return null
  return {
    id: `recorded:${datasetKey}`,
    title:
      valid.length === 1
        ? `Recorded · ${valid[0].name}`
        : `Recorded · ${valid.length} runs merged`,
    entryNodeId: steps.find((s) => s.nodeId)?.nodeId ?? '',
    steps,
    createdAt: valid[valid.length - 1].recordedAt ?? new Date().toISOString(),
    source: 'recorded',
    runs: names,
  }
}

/** Fetch this dataset's trace files from the assist server. [] when it's down. */
export async function fetchTraceRuns(datasetKey: string): Promise<TraceRun[]> {
  try {
    const res = await fetch(`/api/traces/${encodeURIComponent(datasetKey)}`)
    if (!res.ok) return []
    const data: unknown = await res.json()
    return Array.isArray(data) ? data.filter(isTraceRun) : []
  } catch {
    return [] // backend not running — recorded flows are simply absent
  }
}
