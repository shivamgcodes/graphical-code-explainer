import { useEffect, useMemo, useState } from 'react'
import { useGraph } from '@/lib/store'
import { layoutOverview, OVERVIEW_NODE, type Positions } from '@/lib/layout'

const BOX_W = 250
const BOX_H = 168
const PAD = 12

/**
 * Whole-graph minimap: a compact top-down map of the ENTIRE repo (every
 * package/module/function), with the region you're currently viewing
 * highlighted — so you always see where you are in the full graph.
 */
export function GraphMinimap() {
  const open = useGraph((s) => s.minimapOpen)
  const index = useGraph((s) => s.index)
  const path = useGraph((s) => s.path)
  const addedIds = useGraph((s) => s.addedIds)
  const parentId = path.length ? path[path.length - 1] : null

  const allNodes = index.graph.nodes
  const [pos, setPos] = useState<Positions | null>(null)

  // Lay out the whole graph (re-runs if the dataset changes). Clear stale
  // positions first so we never index the old graph's layout with new ids.
  useEffect(() => {
    let cancelled = false
    setPos(null)
    layoutOverview(allNodes).then((p) => !cancelled && setPos(p))
    return () => {
      cancelled = true
    }
  }, [allNodes])

  // Which nodes make up the current main-canvas view (the highlighted region).
  const currentIds = useMemo(() => {
    const base = index.childrenOf(parentId).map((n) => n.id)
    return new Set<string>([...base, ...addedIds, ...(parentId ? [parentId] : [])])
  }, [index, parentId, addedIds])

  const geom = useMemo(() => {
    if (!pos) return null
    const cx = (id: string) => (pos[id]?.x ?? 0) + OVERVIEW_NODE.width / 2
    const cy = (id: string) => (pos[id]?.y ?? 0) + OVERVIEW_NODE.height / 2
    const xs = allNodes.map((n) => pos[n.id]?.x ?? 0)
    const ys = allNodes.map((n) => pos[n.id]?.y ?? 0)
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    const maxX = Math.max(...xs) + OVERVIEW_NODE.width
    const maxY = Math.max(...ys) + OVERVIEW_NODE.height
    return { cx, cy, minX, minY, w: maxX - minX, h: maxY - minY }
  }, [pos, allNodes])

  if (!open || !pos || !geom) return null
  // Guard against a stale layout (positions from a previously-loaded graph)
  // until the new layout for the current graph is ready.
  if (allNodes.some((n) => !pos[n.id])) return null

  // Bounding box of the current region (in layout coords) for the "you are here" frame.
  const regionNodes = allNodes.filter((n) => currentIds.has(n.id) && pos[n.id])
  let region: { x: number; y: number; w: number; h: number } | null = null
  if (regionNodes.length) {
    const rx = regionNodes.map((n) => pos[n.id]!.x)
    const ry = regionNodes.map((n) => pos[n.id]!.y)
    const x0 = Math.min(...rx) - 5
    const y0 = Math.min(...ry) - 5
    const x1 = Math.max(...rx) + OVERVIEW_NODE.width + 5
    const y1 = Math.max(...ry) + OVERVIEW_NODE.height + 5
    region = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
  }

  return (
    <div className="absolute bottom-4 left-4 z-10 overflow-hidden rounded-xl border border-hairline bg-surface-panel/95 shadow-card backdrop-blur-md">
      <div className="flex items-center justify-between px-3 pb-1 pt-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
          Whole graph
        </span>
      </div>
      <svg
        width={BOX_W}
        height={BOX_H}
        viewBox={`${geom.minX - PAD} ${geom.minY - PAD} ${geom.w + PAD * 2} ${geom.h + PAD * 2}`}
        preserveAspectRatio="xMidYMid meet"
        className="block"
      >
        {/* structural parent→child links */}
        {allNodes.map((n) => {
          const par = n.parent
          if (!par || !pos[par]) return null
          return (
            <line
              key={`l_${n.id}`}
              x1={geom.cx(par)}
              y1={geom.cy(par)}
              x2={geom.cx(n.id)}
              y2={geom.cy(n.id)}
              stroke="#2f2f44"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          )
        })}

        {/* "you are here" region frame */}
        {region && (
          <rect
            x={region.x}
            y={region.y}
            width={region.w}
            height={region.h}
            rx={6}
            fill="rgba(122,122,252,0.07)"
            stroke="var(--edge-active)"
            strokeWidth={1.25}
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* nodes */}
        {allNodes.map((n) => {
          const inView = currentIds.has(n.id)
          const accent = index.accentFor(n)
          const r = n.level === 0 ? 4.5 : n.level === 1 ? 3.3 : 2.4
          return (
            <circle
              key={n.id}
              cx={geom.cx(n.id)}
              cy={geom.cy(n.id)}
              r={r}
              fill={accent}
              fillOpacity={inView ? 1 : 0.32}
              stroke={inView ? '#fff' : 'transparent'}
              strokeWidth={inView ? 1 : 0}
              vectorEffect="non-scaling-stroke"
              style={{ cursor: 'pointer' }}
              onClick={() => useGraph.getState().navigateTo(n.id)}
            >
              <title>{n.id}</title>
            </circle>
          )
        })}
      </svg>
    </div>
  )
}
