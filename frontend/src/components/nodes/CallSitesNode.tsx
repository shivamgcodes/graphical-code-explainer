import { memo } from 'react'
import { type NodeProps } from '@xyflow/react'
import { PhoneIncoming } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { withAlpha } from '@/lib/palette'
import { NODE_SIZE } from '@/lib/constants'

// One aggregated "call sites" box per visible node that is called from outside
// the current level. Houses up to VISIBLE_ROWS entries; more scroll inside the
// box, so a symbol called from a million places stays one small card. The box
// is a React Flow CHILD of its card (parentId) docked just below it — layout
// and dragging can never separate them.

export interface CallSiteEntry {
  /** id of the external caller node (already grouped to class/module level). */
  id: string
  name: string
  /** Containing scope, rendered as a dim "pipeline/" prefix before the name. */
  qualifier?: string
  /** Strongest relation this caller has to the card: instantiates/calls/… */
  relation: string
  /** True when that relation rests only on INFERRED edges (deduction, not proof). */
  inferred?: boolean
  accent: string
}

/** How each relation reads on a caller row. */
const RELATION_LABEL: Record<string, string> = {
  instantiates: 'constructs',
  calls: 'calls',
  inherits: 'extends',
  imports: 'imports',
}

export interface CallSitesData {
  /** The visible node these callers point at. */
  forId: string
  entries: CallSiteEntry[]
  [key: string]: unknown
}

export const CALLSITES_WIDTH = 236
const HEADER_H = 30
const ROW_H = 28
const PAD_Y = 8
const CALLSITES_VISIBLE_ROWS = 5

/** Box height for n entries — layout and render must agree exactly. */
export function callSitesHeight(n: number): number {
  return HEADER_H + Math.min(n, CALLSITES_VISIBLE_ROWS) * ROW_H + PAD_Y
}

// The docking geometry assumes the box always fits within its card's width —
// fail loudly if a future card size breaks that invariant.
if (import.meta.env.DEV) {
  const minCardW = Math.min(...Object.values(NODE_SIZE).map((s) => s.width))
  if (CALLSITES_WIDTH > minCardW) {
    console.error(
      `CallSitesNode: CALLSITES_WIDTH (${CALLSITES_WIDTH}) exceeds the narrowest card (${minCardW}) — docking/port geometry is broken.`,
    )
  }
}

function CallSitesNodeImpl({ data }: NodeProps) {
  const { entries } = data as CallSitesData

  return (
    <div className="relative" style={{ width: CALLSITES_WIDTH, height: callSitesHeight(entries.length) }}>
      {/* Docking stub up to the card this box belongs to. */}
      <span
        className="absolute -top-4 left-1/2 h-4 border-l border-dashed"
        style={{ borderColor: '#8b8fa3' }}
      />
      <div
        className="flex h-full flex-col overflow-hidden rounded-lg border border-dashed border-hairline bg-surface/80 shadow-[0_6px_18px_-8px_rgba(0,0,0,0.5)]"
      >
      <div
        className="flex shrink-0 items-center gap-1.5 border-b border-hairline px-2.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-muted"
        style={{ height: HEADER_H }}
      >
        <PhoneIncoming size={10} />
        call sites · {entries.length}
      </div>

      {/* nowheel/nodrag: scrolling the list must not zoom or pan the canvas. */}
      <ul className="nowheel nodrag flex-1 overflow-y-auto py-1">
        {entries.map((c) => (
          <li key={c.id}>
            <button
              className="flex w-full items-center gap-1.5 px-2.5 text-left transition-colors hover:bg-white/[0.04]"
              style={{ height: ROW_H }}
              title={`Jump to ${c.qualifier ? `${c.qualifier}/` : ''}${c.name}`}
              onClick={(e) => {
                e.stopPropagation()
                useGraph.getState().setTooltip(null)
                useGraph.getState().jumpToNode(c.id)
              }}
              // Hovering a row shows the same hover card the real node would.
              onMouseEnter={(e) => useGraph.getState().setTooltip({ id: c.id, x: e.clientX, y: e.clientY })}
              onMouseMove={(e) => useGraph.getState().setTooltip({ id: c.id, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => useGraph.getState().setTooltip(null)}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c.accent }} />
              <span className="truncate font-mono text-[11px] text-ink">
                {c.qualifier && <span className="text-ink-faint">{c.qualifier}/</span>}
                {c.name}
              </span>
              <span
                className="ml-auto shrink-0 rounded px-1 py-[1px] text-[9px]"
                style={{ color: c.accent, background: withAlpha(c.accent, 0.1) }}
              >
                {RELATION_LABEL[c.relation] ?? c.relation}
                {c.inferred && <span className="opacity-70"> · inferred</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      </div>
    </div>
  )
}

export const CallSitesNode = memo(CallSitesNodeImpl)
