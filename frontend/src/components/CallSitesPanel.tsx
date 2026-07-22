import { useEffect, useMemo, useRef } from 'react'
import { ArrowDownLeft, ArrowUpRight, Boxes, FileCode2, FunctionSquare, Package, PhoneCall, Pin } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { computeViewConnections } from '@/lib/viewConnections'
import { withAlpha } from '@/lib/palette'

const TYPE_ICON = {
  package: Package,
  module: FileCode2,
  class: Boxes,
  function: FunctionSquare,
} as const

/**
 * Lower half of the left bar: every node outside the current view that calls
 * into it or gets called by it, ranked by crossing weight. Click pins the node
 * into the view (same mechanism as Ctrl-click), so hub callers like an
 * orchestrator are one click from showing their real arrows. Pinned rows stay
 * listed (tinted, Pin icon) — clicking again unpins.
 */
export function CallSitesPanel() {
  const index = useGraph((s) => s.index)
  const path = useGraph((s) => s.path)
  const addedIds = useGraph((s) => s.addedIds)
  const { showCallerSites, showCalleeSites } = useGraph((s) => s.settings)
  const parentId = path.length ? path[path.length - 1] : null

  // Derived from BASE children only, so rows are stable across pinning and a
  // pinned row survives as the unpin affordance.
  const connections = useMemo(() => {
    const base = new Set(index.childrenOf(parentId).map((n) => n.id))
    const visible = (c: { inWeight: number; outWeight: number }) =>
      (showCallerSites ? c.inWeight : 0) + (showCalleeSites ? c.outWeight : 0)
    return computeViewConnections(index, base, parentId)
      .filter(
        (c) =>
          addedIds.includes(c.node.id) || // pinned rows always keep their unpin handle
          visible(c) > 0,
      )
      .sort((a, b) => visible(b) - visible(a)) // rank by what's actually shown
  }, [index, parentId, addedIds, showCallerSites, showCalleeSites])

  if (connections.length === 0) return null

  return (
    <div className="flex max-h-[36%] shrink-0 flex-col border-t border-hairline">
      <div className="flex h-9 shrink-0 items-center gap-2 px-4">
        <PhoneCall size={13} className="text-edge-active" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
          Call sites
        </span>
        <span className="ml-auto text-[10.5px] tabular-nums text-ink-faint">{connections.length}</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-2">
        {connections.map((c) => (
          <ConnectionRow
            key={c.node.id}
            id={c.node.id}
            inWeight={c.inWeight}
            outWeight={c.outWeight}
          />
        ))}
      </div>
    </div>
  )
}

function ConnectionRow({ id, inWeight, outWeight }: { id: string; inWeight: number; outWeight: number }) {
  const index = useGraph((s) => s.index)
  const isAdded = useGraph((s) => s.addedIds.includes(id))
  const { showCallerSites, showCalleeSites } = useGraph((s) => s.settings)
  const clickTimer = useRef<ReturnType<typeof setTimeout>>()

  // A pending single-click pin must die with the row and must never land in a
  // different view than the one it was clicked in.
  useEffect(() => () => clearTimeout(clickTimer.current), [])

  const node = index.node(id)
  if (!node) return null

  const accent = index.accentFor(node)
  const parent = node.parent ? index.node(node.parent) : null
  const Icon = TYPE_ICON[node.type]

  const schedulePin = () => {
    clearTimeout(clickTimer.current)
    const s = useGraph.getState()
    const viewKey = `${s.datasetKey}:${s.path.join('/')}`
    clickTimer.current = setTimeout(() => {
      const now = useGraph.getState()
      if (`${now.datasetKey}:${now.path.join('/')}` !== viewKey) return
      now.toggleAdded(id)
    }, 220)
  }

  return (
    <button
      onClick={schedulePin}
      onDoubleClick={() => {
        clearTimeout(clickTimer.current)
        useGraph.getState().navigateTo(id)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.shiftKey) {
          e.preventDefault()
          clearTimeout(clickTimer.current)
          useGraph.getState().navigateTo(id)
        }
      }}
      onMouseEnter={() => {
        if (isAdded) useGraph.getState().setHovered(id) // only when on canvas
      }}
      onMouseLeave={() => {
        if (isAdded) useGraph.getState().setHovered(null)
      }}
      className="group flex w-full items-center gap-1.5 px-4 py-[5px] text-left outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/5"
      style={isAdded ? { background: withAlpha(accent, 0.08) } : undefined}
      title={`${node.id}\nClick to ${isAdded ? 'unpin' : 'pin into view'} · double-click or Shift+Enter to open`}
    >
      <Icon size={12} className="shrink-0" style={{ color: accent }} />
      <span className={`min-w-[64px] flex-1 truncate text-[12px] ${node.type === 'package' ? 'font-sans' : 'font-mono'} ${isAdded ? 'text-ink' : 'text-ink-muted group-hover:text-ink'}`}>
        {parent && <span className="text-ink-faint">{parent.name}/</span>}
        {node.type === 'function' ? `${node.name}()` : node.name}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-[10.5px] tabular-nums text-ink-faint">
        {isAdded ? (
          <Pin size={11} style={{ color: accent }} />
        ) : (
          <>
            {showCallerSites && inWeight > 0 && (
              <span className="flex items-center gap-0.5" title={`calls into this view ${inWeight}×`}>
                <ArrowDownLeft size={11} />
                {inWeight}
              </span>
            )}
            {showCalleeSites && outWeight > 0 && (
              <span className="flex items-center gap-0.5" title={`called from this view ${outWeight}×`}>
                <ArrowUpRight size={11} />
                {outWeight}
              </span>
            )}
          </>
        )}
      </span>
    </button>
  )
}
