import { memo } from 'react'
import { type NodeProps } from '@xyflow/react'
import type { GraphNode } from '@/types/graph'
import { useGraph } from '@/lib/store'
import { withAlpha } from '@/lib/palette'
import { CONTAINER } from '@/lib/constants'
import { EdgeHandles, ChildrenBadge } from './GraphCard'

export interface ContainerData {
  node: GraphNode
  accent: string
  width: number
  height: number
  shownCount: number
  totalCount: number
  /** Container handle fans from layout (band ports + method-row overrides). */
  handles?: { in: number[]; out: number[] }
  [key: string]: unknown
}

/**
 * A class rendered as a CONTAINER in the flow view: translucent box + header;
 * its flow-relevant methods render on top as separate child nodes, so clicks
 * on the box (header or padding) can never be method clicks. Clicking drills
 * into the class. The fill must stay translucent — cross-edge extension
 * segments and internal wires render in the edge layer BENEATH this node.
 */
function ClassContainerNodeImpl({ data }: NodeProps) {
  const { node, accent, width, height, shownCount, totalCount, handles } = data as ContainerData
  const hovered = useGraph((s) => s.hoveredId === node.id)
  const selected = useGraph((s) => s.selectedId === node.id || s.focusId === node.id)
  const active = hovered || selected

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`class ${node.name}, ${shownCount} of ${totalCount} methods shown. Enter to open.`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          useGraph.getState().drillInto(node.id)
        }
      }}
      onFocus={() => useGraph.getState().setHovered(node.id)}
      onBlur={() => useGraph.getState().setHovered(null)}
      className="group relative h-full w-full cursor-pointer select-none outline-none transition-[border-color,box-shadow,transform] duration-hover ease-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-edge-active"
      style={{
        width,
        height,
        borderRadius: CONTAINER.radius,
        // Translucent on purpose (see component docstring).
        background: withAlpha(accent, active ? 0.07 : 0.05),
        border: `1px solid ${active ? accent : `color-mix(in srgb, ${accent} 25%, var(--hairline))`}`,
        boxShadow: selected
          ? `inset 0 0 0 1px ${accent}, 0 0 20px -8px ${withAlpha(accent, 0.18)}`
          : active
            ? `0 0 20px -8px ${withAlpha(accent, 0.18)}`
            : 'inset 0 1px 0 rgba(255,255,255,0.04)',
        transform: active ? 'translateY(-1px)' : undefined,
      }}
    >
      <EdgeHandles nodeId={node.id} handles={handles} />

      {/* Full-height accent bar (continuity with every other card). */}
      <span
        className="absolute inset-y-0 left-0 transition-[width] duration-hover ease-ui"
        style={{
          width: active ? 3 : 2.5,
          background: accent,
          borderTopLeftRadius: CONTAINER.radius,
          borderBottomLeftRadius: CONTAINER.radius,
        }}
      />

      {/* Header — the drill affordance. */}
      <div
        className="flex items-center gap-2 pl-4 pr-3"
        style={{
          height: CONTAINER.headerH,
          borderBottom: `1px solid ${withAlpha(accent, 0.16)}`,
        }}
      >
        <span className="font-mono text-[12px]" style={{ color: accent }}>
          class
        </span>
        <span className="truncate font-mono text-[13.5px] font-semibold text-ink">{node.name}</span>
        <span
          className="shrink-0 rounded-full border px-1.5 py-[1px] font-mono text-[9.5px] tabular-nums"
          style={{
            color: accent,
            background: withAlpha(accent, 0.08),
            borderColor: withAlpha(accent, 0.22),
          }}
        >
          {shownCount} of {totalCount}
        </span>
        <ChildrenBadge count={totalCount} accent={accent} />
      </div>
      {/* Body is empty space — method nodes render on top as RF children. */}
    </div>
  )
}

export const ClassContainerNode = memo(ClassContainerNodeImpl)
