import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Pin, Repeat2 } from 'lucide-react'
import { useAssistant } from '@/assist/store'
import { useGraph } from '@/lib/store'
import type { Flow, FlowStep } from '@/assist/types'

/**
 * Flows tab of the left rail: the AI-materialized execution-flow trees
 * (docs/ai-assist/execution-flow.md). A passive list — hover highlights,
 * click pins, double-click navigates; it never moves the canvas on its own.
 * Rendered inside OverviewSidebar's 274px scroll area (no <aside> here).
 */
export function FlowsTab() {
  const flows = useAssistant((s) => s.flows)
  const recordedFlows = useAssistant((s) => s.recordedFlows)
  const activeFlowId = useAssistant((s) => s.activeFlowId)

  // Recorded flows (from traces/ on disk) list first, then chat-created ones.
  const sorted = useMemo(
    () => [...recordedFlows, ...[...flows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))],
    [flows, recordedFlows],
  )
  const active: Flow | undefined =
    sorted.find((f) => f.id === activeFlowId) ?? sorted[0]

  if (!active) {
    return (
      <p className="px-4 py-6 text-[11.5px] leading-relaxed text-ink-faint">
        No execution flows yet. Ask the assistant — e.g. &lsquo;show me the
        execution flow of &lt;entry point&gt;&rsquo; — and it will appear here.
      </p>
    )
  }

  const stepCount = countSteps(active.steps)

  return (
    <div className="py-2">
      {sorted.length > 1 && (
        <div className="px-3 pb-2">
          <select
            value={active.id}
            onChange={(e) => useAssistant.getState().setActiveFlow(e.target.value)}
            title="Switch execution flow"
            className="w-full cursor-pointer rounded-md border border-hairline bg-surface/60 px-2 py-1 font-mono text-[12px] text-ink outline-none transition-colors hover:border-edge-active/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
          >
            {sorted.map((f) => (
              <option key={f.id} value={f.id} className="bg-surface-panel text-ink">
                {f.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Active flow header */}
      <div className="flex items-baseline gap-2 px-3 pb-1.5">
        <span className="min-w-0 truncate font-mono text-[12px] font-medium text-ink">
          {active.title}
        </span>
        {active.source === 'recorded' && (
          <span
            className="shrink-0 rounded-sm border border-hairline px-1 text-[9px] uppercase tracking-wide text-edge-active"
            title={`Merged from ${active.runs?.length ?? 1} recorded run(s): ${(active.runs ?? []).join(', ')}`}
          >
            recorded
          </span>
        )}
        <span className="shrink-0 text-[10px] text-ink-faint">
          {stepCount} {stepCount === 1 ? 'step' : 'steps'}
        </span>
      </div>
      {active.source === 'recorded' && (active.runs?.length ?? 0) > 1 && (
        <p className="px-3 pb-1 text-[10px] leading-snug text-ink-faint">
          {active.runs!.length} runs merged — steps taken by only some runs are marked.
        </p>
      )}

      {/* keyed on flow id so rows remount per flow (no stale collapsed/timers) */}
      <div key={active.id}>
        {active.steps.map((step) => (
          <FlowStepRow key={step.seq} step={step} depth={0} />
        ))}
      </div>
    </div>
  )
}

function countSteps(steps: FlowStep[]): number {
  return steps.reduce((n, s) => n + 1 + countSteps(s.children), 0)
}

function FlowStepRow({ step, depth }: { step: FlowStep; depth: number }) {
  const index = useGraph((s) => s.index)
  const node = step.nodeId ? index.node(step.nodeId) : undefined
  const accent = node ? index.accentFor(node) : undefined
  const isAdded = useGraph(
    (s) => step.nodeId !== null && s.addedIds.includes(step.nodeId),
  )
  // Already on screen at the current level (and not right-click-removed)?
  const inView = useGraph((s) => {
    if (!step.nodeId || s.hiddenIds.includes(step.nodeId)) return false
    const parent = s.path.length ? s.path[s.path.length - 1] : null
    return s.index.childrenOf(parent).some((n) => n.id === step.nodeId)
  })
  const hasChildren = step.children.length > 0
  const [collapsed, setCollapsed] = useState(false)
  const clickTimer = useRef<ReturnType<typeof setTimeout>>()

  const interactive = step.nodeId !== null && node !== undefined
  const inferred = step.confidence === 'INFERRED'

  // On unmount: cancel a pending single-click and release the hover highlight
  // if this row owns it (otherwise a removed row leaves a node lit forever).
  useEffect(
    () => () => {
      clearTimeout(clickTimer.current)
      if (step.nodeId && useGraph.getState().hoveredId === step.nodeId) {
        useGraph.getState().setHovered(null)
      }
    },
    [step.nodeId],
  )

  return (
    <div>
      <div className={`group relative flex items-center ${inferred ? 'opacity-70' : ''}`}>
        {/* package accent rail */}
        {accent && (
          <span className="absolute inset-y-0 left-0" style={{ width: 2, background: accent }} />
        )}

        {/* collapse chevron */}
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (hasChildren) setCollapsed((c) => !c)
          }}
          className="flex h-7 shrink-0 items-center justify-center outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
          style={{ width: 14 + depth * 12, paddingLeft: depth * 12 }}
          aria-label={hasChildren ? (collapsed ? 'Expand' : 'Collapse') : undefined}
          tabIndex={hasChildren ? 0 : -1}
        >
          {hasChildren ? (
            <ChevronRight
              size={13}
              className={`text-ink-faint transition-transform duration-150 ${collapsed ? '' : 'rotate-90'}`}
            />
          ) : (
            <span className="inline-block w-[13px]" />
          )}
        </button>

        <span className="w-5 shrink-0 text-right font-mono text-[10px] text-ink-faint">
          {step.seq}
        </span>

        {/* single-click = pin · double-click = navigate (debounced so they don't fight) */}
        <button
          disabled={!interactive}
          onMouseEnter={interactive ? () => useGraph.getState().setHovered(step.nodeId) : undefined}
          onMouseLeave={interactive ? () => useGraph.getState().setHovered(null) : undefined}
          onClick={
            interactive
              ? () => {
                  clearTimeout(clickTimer.current)
                  clickTimer.current = setTimeout(() => {
                    const g = useGraph.getState()
                    const parent = g.path.length ? g.path[g.path.length - 1] : null
                    const isBase = g.index
                      .childrenOf(parent)
                      .some((n) => n.id === step.nodeId)
                    const hidden = g.hiddenIds.includes(step.nodeId!)
                    if (g.addedIds.includes(step.nodeId!)) {
                      // Unpin: passive — removing context must not move the camera.
                      g.removeAdded(step.nodeId!)
                    } else if (isBase && !hidden) {
                      // Already on screen: flash + center it (same as a ⌘K jump).
                      useGraph.setState({ focusId: step.nodeId })
                    } else {
                      // Pin into the current view, un-hiding if it was removed.
                      // focusId centers + pulses it once the new layout commits,
                      // so the click always visibly lands somewhere.
                      useGraph.setState((s) => ({
                        addedIds: isBase ? s.addedIds : [...s.addedIds, step.nodeId!],
                        hiddenIds: s.hiddenIds.filter((x) => x !== step.nodeId),
                        focusId: step.nodeId,
                      }))
                    }
                  }, 220)
                }
              : undefined
          }
          onDoubleClick={
            interactive
              ? () => {
                  clearTimeout(clickTimer.current)
                  useGraph.getState().navigateTo(step.nodeId!)
                }
              : undefined
          }
          className={`flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pl-1.5 pr-2 text-left outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active ${
            interactive ? 'hover:bg-white/5' : 'cursor-default opacity-50'
          }`}
          title={
            !interactive
              ? undefined
              : isAdded
                ? 'Pinned — click to unpin · double-click to open'
                : inView
                  ? 'In view — click to show it · double-click to open'
                  : 'Click to pin into the current view · double-click to open'
          }
        >
          <span
            className={`truncate font-mono text-[12px] ${accent ? '' : 'text-ink-muted'} ${inferred ? 'underline decoration-dashed underline-offset-2' : ''}`}
            style={accent ? { color: accent } : undefined}
          >
            {step.label}
          </span>
          {step.note && (
            <span className="shrink-0 truncate text-[10px] italic text-ink-faint">
              {step.note}
            </span>
          )}
          {step.recursion && (
            <Repeat2
              size={11}
              className="shrink-0 text-ink-faint"
              aria-label="Recursive call (subtree folded)"
            />
          )}
          {step.runs && (
            <span
              className="shrink-0 truncate rounded-sm bg-white/[0.06] px-1 text-[9px] text-amber-300/80"
              title={`Only these runs took this step: ${step.runs.join(', ')}`}
            >
              only {step.runs.join(' · ')}
            </span>
          )}
          {inferred && (
            <span className="shrink-0 text-[9px] uppercase tracking-wide text-ink-faint">
              inferred
            </span>
          )}
          {isAdded ? (
            <Pin size={11} className="ml-auto shrink-0" style={{ color: accent }} />
          ) : inView ? (
            <span className="ml-auto shrink-0 text-[9px] uppercase tracking-wide text-ink-faint opacity-0 transition-opacity group-hover:opacity-100">
              in view
            </span>
          ) : null}
        </button>
      </div>

      {hasChildren && !collapsed && (
        <div>
          {step.children.map((child) => (
            <FlowStepRow key={child.seq} step={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}
