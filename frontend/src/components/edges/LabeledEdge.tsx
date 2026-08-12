import { memo, useEffect, useRef } from 'react'
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useStoreApi, type EdgeProps } from '@xyflow/react'
import { useGraph } from '@/lib/store'
import type { EdgeRoute } from '@/lib/layout'
import type { EdgeConfidence } from '@/types/graph'
import clsx from 'clsx'

export interface EdgeData {
  label: string
  confidence: EdgeConfidence
  source: string
  target: string
  /** Structural containment link (pinned node ↔ its ancestor), not a real call. */
  containment?: boolean
  /** ELK's planned orthogonal route + label box. */
  route?: EdgeRoute
  /** Container ids when an endpoint is a method inside a class container —
   * hovering the container should treat its methods' edges as its own. */
  anchorSource?: string
  anchorTarget?: string
  /** Smoothstep bend offset override. Internal (same-class) edges must bend
   * within the 12px inter-row gap, so they pass < CONTAINER.gap/2. */
  offset?: number
  [key: string]: unknown
}

/** How far a node may drift from the layout before we abandon ELK's route. */
const ROUTE_TOLERANCE = 8

/** A wrap-around route travels this far net-left → de-emphasize the wire. */
const DETOUR_NET_X = -330

/** SVG path through orthogonal waypoints with small rounded corners. */
function roundedOrthPath(pts: { x: number; y: number }[], r = 5): string {
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]
    const p = pts[i]
    const next = pts[i + 1]
    const inLen = Math.hypot(p.x - prev.x, p.y - prev.y)
    const outLen = Math.hypot(next.x - p.x, next.y - p.y)
    if (inLen < 0.5 || outLen < 0.5) continue
    const ux1 = (p.x - prev.x) / inLen
    const uy1 = (p.y - prev.y) / inLen
    const ux2 = (next.x - p.x) / outLen
    const uy2 = (next.y - p.y) / outLen
    const ri = Math.min(r, inLen / 2, outLen / 2)
    if (Math.abs(ux1 - ux2) < 0.01 && Math.abs(uy1 - uy2) < 0.01) continue // collinear
    d += ` L ${p.x - ux1 * ri} ${p.y - uy1 * ri} Q ${p.x} ${p.y} ${p.x + ux2 * ri} ${p.y + uy2 * ri}`
  }
  const last = pts[pts.length - 1]
  return `${d} L ${last.x} ${last.y}`
}

const rectsOverlap = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

function LabeledEdgeImpl({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps) {
  const d = data as EdgeData

  // Imperative store handle for the fallback label collision scan. NOT a
  // subscription: a selector returning a fresh array would fail reference
  // equality on every store update (each pan/zoom/drag frame) and re-render
  // every edge per frame. The fallback re-renders via its own endpoint props
  // whenever its geometry changes, which is when the scan matters.
  const storeApi = useStoreApi()

  // Prefer ELK's planned route — it avoids every card and reserved label box.
  // It's only trustworthy while both endpoints still sit where the layout put
  // them (nodes can be dragged) and the route actually reaches the target
  // (wrapped rows can truncate layer-skipping routes). Otherwise fall back to
  // a smoothstep between the live handles with a collision-scanned label.
  const pts = d.route?.points
  const near = (p: { x: number; y: number }, x: number, y: number) =>
    Math.abs(p.x - x) < ROUTE_TOLERANCE && Math.abs(p.y - y) < ROUTE_TOLERANCE
  const routed =
    pts != null &&
    pts.length >= 2 &&
    near(pts[0], sourceX, sourceY) &&
    near(pts[pts.length - 1], targetX, targetY)

  let path: string
  let labelX: number
  let labelY: number
  let scannedClear = false
  if (routed) {
    // Snap endpoints to the live handles so the wire meets the cards exactly.
    const snapped = [{ x: sourceX, y: sourceY }, ...pts.slice(1, -1), { x: targetX, y: targetY }]
    path = roundedOrthPath(snapped)
    const box = d.route?.label
    if (box) {
      labelX = box.x + box.width / 2
      labelY = box.y + box.height / 2
    } else {
      const mid = snapped[Math.floor(snapped.length / 2)]
      labelX = mid.x
      labelY = mid.y
    }
  } else {
    ;[path, labelX, labelY] = getSmoothStepPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      borderRadius: 4,
      ...(d.offset != null ? { offset: d.offset } : {}),
    })
    // Deterministic label scan: try anchors along the source→target line at
    // several fractions and perpendicular offsets; take the first whose pill
    // rect touches no node. If all collide, keep the above-the-wire default.
    if (d.label) {
      // ABSOLUTE positions from nodeLookup internals — plain n.position is
      // parent-relative for call-sites child nodes and would leave phantom
      // rects at the origin while the real box goes unprotected.
      const state = storeApi.getState()
      const isInternal = d.anchorSource != null && d.anchorSource === d.anchorTarget
      const nodeRects: { x: number; y: number; w: number; h: number }[] = []
      for (const n of state.nodeLookup.values()) {
        // An internal edge lives INSIDE its own container — the container's
        // rect would veto every candidate, so it doesn't count as an obstacle
        // for its own label (method cards still do).
        if (isInternal && n.id === d.anchorSource) continue
        const pa = n.internals.positionAbsolute
        nodeRects.push({
          x: pa.x,
          y: pa.y,
          w: n.measured?.width ?? n.width ?? 0,
          h: n.measured?.height ?? n.height ?? 0,
        })
      }
      // Other edges' reserved label boxes count as obstacles too — a scanned
      // pill landing on a routed edge's stationary pill is still an overlap.
      for (const other of state.edges) {
        if (other.id === id) continue
        const box = (other.data as EdgeData | undefined)?.route?.label
        if (box) nodeRects.push({ x: box.x, y: box.y, w: box.width, h: box.height })
      }
      const pillW = Math.min(220, d.label.length * 5.2 + 22)
      const pillH = (Math.max(1, Math.ceil((d.label.length * 5.2) / 198)) * 15 + 8) as number
      const dx = targetX - sourceX
      const dy = targetY - sourceY
      const len = Math.hypot(dx, dy) || 1
      const px = -dy / len
      const py = dx / len
      // Internal edges also try beside-the-container anchors: no in-container
      // spot can clear the method cards, but free canvas next to the box can.
      const offsets = isInternal
        ? [0, 26, -26, 52, -52, 200 + pillW / 2, -(200 + pillW / 2)]
        : [0, 26, -26, 52, -52]
      outer: for (const t of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74]) {
        for (const off of offsets) {
          const cx = sourceX + dx * t + px * off
          const cy = sourceY + dy * t + py * off
          const rect = { x: cx - pillW / 2, y: cy - pillH / 2, w: pillW, h: pillH }
          if (!nodeRects.some((r) => rectsOverlap(rect, r))) {
            labelX = cx
            labelY = cy
            scannedClear = true
            break outer
          }
        }
      }
    }
  }

  // Wrap-around detours read as secondary wiring, not a primary call.
  const isDetour = routed && pts![pts!.length - 1].x - pts![0].x < DETOUR_NET_X

  const active = useGraph(
    (s) =>
      s.hoveredEdgeId === id ||
      s.hoveredId === d.source ||
      s.hoveredId === d.target ||
      (s.hoveredId != null && (s.hoveredId === d.anchorSource || s.hoveredId === d.anchorTarget)),
  )
  const dimmed = useGraph(
    (s) =>
      s.hoveredId != null &&
      s.hoveredId !== d.source &&
      s.hoveredId !== d.target &&
      s.hoveredId !== d.anchorSource &&
      s.hoveredId !== d.anchorTarget &&
      s.hoveredEdgeId == null,
  )

  // Declutter mode: labels stay hidden until an endpoint node is hovered.
  // Once revealed, mousing onto the pill keeps it alive via hoveredEdgeId.
  const labelsOnHover = useGraph((s) => s.settings.edgeLabelsOnHover)

  const inferred = d.confidence === 'INFERRED'
  const containment = d.containment === true

  // Direction gradient: yellow at the source flowing to red at the arrowhead,
  // so an edge's direction reads along its whole length, not only from the
  // small far-away arrow. SVG can't paint along a path, but a source→target
  // linear gradient in user space is a close stand-in for these mostly
  // monotonic orthogonal routes. Degenerate (zero-length) edges keep a flat
  // color — a zero-extent gradient renders as nothing.
  const gradId = `lg-${id}`
  const gradientOk = !containment && Math.abs(targetX - sourceX) + Math.abs(targetY - sourceY) > 4
  const callStroke = gradientOk ? `url(#${gradId})` : active ? 'var(--wire-hot)' : 'var(--wire)'

  // Dev-only: the pill must fit inside the box ELK reserved for it — CSS
  // drift here would silently reopen the overlap bug. offsetWidth/Height are
  // unscaled layout px, comparable to ELK's units.
  const pillRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!import.meta.env.DEV || !routed || !d.route?.label || !pillRef.current) return
    const el = pillRef.current
    const box = d.route.label
    if (el.offsetWidth > box.width + 1 || el.offsetHeight > box.height + 1) {
      console.warn(
        `[LabeledEdge] pill exceeds reserved box for edge ${id}: ` +
          `${el.offsetWidth}x${el.offsetHeight} vs ${box.width}x${box.height} — "${d.label}"`,
      )
    }
  })

  return (
    <>
      {gradientOk && (
        <defs>
          <linearGradient
            id={gradId}
            gradientUnits="userSpaceOnUse"
            x1={sourceX}
            y1={sourceY}
            x2={targetX}
            y2={targetY}
          >
            <stop offset="0%" stopColor={active ? '#f3f562' : '#cdd24e'} />
            <stop offset="55%" stopColor={active ? '#ffb058' : '#dd9250'} />
            {/* Terminus stays the arrowhead's exact red — the marker def is
                shared per color, so it cannot brighten along with a hover. */}
            <stop offset="100%" stopColor="#e0564e" />
          </linearGradient>
        </defs>
      )}
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={
          containment
            ? {
                // Structural hierarchy link — blue + dashed, distinct from yellow calls.
                stroke: 'var(--edge-active)',
                strokeWidth: active ? 1.6 : 1.1,
                strokeDasharray: '2 4',
                opacity: dimmed ? 0.3 : 0.8,
                transition: 'opacity 160ms ease',
              }
            : {
                stroke: callStroke,
                strokeWidth: active ? 1.75 : isDetour ? 1 : 1.25,
                strokeDasharray: inferred ? '7 5' : undefined,
                opacity: dimmed ? 0.3 : isDetour && !active ? 0.55 : 0.95,
                filter: active
                  ? 'drop-shadow(0 0 7px rgba(255,150,90,0.55))'
                  : 'drop-shadow(0 0 3px rgba(220,140,80,0.3))',
                transition: 'stroke-width 140ms cubic-bezier(0.4,0,0.2,1), opacity 160ms ease',
              }
        }
      />
      {d.label && (!labelsOnHover || active) && (
        <EdgeLabelRenderer>
          <div
            // w-max: an absolutely-positioned box near the container's right
            // edge would otherwise shrink-wrap to the leftover width and wrap
            // its text into a tall skinny column.
            className={clsx('nodrag nopan pointer-events-auto absolute w-max', dimmed && 'opacity-25')}
            // Routed / scanned: centered in the exact spot planned for it.
            // Last-resort fallback: ride above the wire.
            style={{
              left: labelX,
              top: labelY,
              transform:
                routed || scannedClear ? 'translate(-50%, -50%)' : 'translate(-50%, calc(-100% - 8px))',
              transition: 'opacity 160ms ease',
              zIndex: active ? 11 : 5,
            }}
            onMouseEnter={() => useGraph.getState().setHoveredEdge(id)}
            onMouseLeave={() => useGraph.getState().setHoveredEdge(null)}
          >
            {/* Always full text — the edge explanation is the whole point. */}
            <div
              ref={pillRef}
              className="max-w-[220px] whitespace-normal rounded-lg border px-2.5 py-[3px] text-center text-[10.5px] font-normal leading-snug text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_14px_-4px_rgba(0,0,0,0.7)] transition-colors duration-150"
              style={{
                background: 'var(--surface-tooltip)',
                borderColor: containment
                  ? 'var(--edge-active)'
                  : active
                    ? 'var(--wire-hot)'
                    : 'var(--hairline)',
                backdropFilter: 'blur(3px)',
              }}
            >
              {d.label}
            </div>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const LabeledEdge = memo(LabeledEdgeImpl)
