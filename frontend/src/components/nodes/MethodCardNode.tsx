import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import type { GraphNode } from '@/types/graph'
import { useGraph } from '@/lib/store'
import { withAlpha, lighten } from '@/lib/palette'
import { METHOD_CARD } from '@/lib/constants'
import { EdgeHandles } from './GraphCard'
import clsx from 'clsx'

export interface MethodCardData {
  node: GraphNode
  accent: string
  /** Cross-edge handle fans from containerView (y within this card). */
  handles: { in: number[]; out: number[] }
  [key: string]: unknown
}

/**
 * A method rendered INSIDE its class container (flow view). One visual step
 * lighter than a full function card: no bevel, no description — the flow is
 * the story; details live in the hover card and side panel.
 */
function MethodCardNodeImpl({ data }: NodeProps) {
  const { node, accent: baseAccent, handles } = data as MethodCardData
  const isPrivate = node.name.startsWith('_')
  const accent = isPrivate ? lighten(baseAccent, 0.55) : baseAccent
  const hovered = useGraph((s) => s.hoveredId === node.id)
  const selected = useGraph((s) => s.selectedId === node.id || s.focusId === node.id)
  const active = hovered || selected

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`${node.name}, method. Enter to view source.`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          useGraph.getState().drillInto(node.id)
        }
      }}
      onFocus={() => useGraph.getState().setHovered(node.id)}
      onBlur={() => useGraph.getState().setHovered(null)}
      className={clsx(
        'relative flex h-full w-full cursor-pointer select-none flex-col justify-center overflow-hidden rounded-lg border outline-none transition-[border-color,background-color] duration-hover ease-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-edge-active',
      )}
      style={{
        width: METHOD_CARD.width,
        height: METHOD_CARD.height,
        background: active ? 'var(--surface-node-hi)' : 'var(--surface)',
        borderColor: active ? accent : 'var(--hairline-soft, var(--hairline))',
        boxShadow: selected ? `inset 0 0 0 1px ${accent}` : undefined,
      }}
    >
      {/* Cross-container edges land on these (west in / east out). */}
      <EdgeHandles nodeId={node.id} handles={handles} />
      {/* Internal (same-class) edges use fixed vertical handles. */}
      <Handle id="v-in-top" type="target" position={Position.Top} style={{ opacity: 0, left: '50%' }} isConnectable={false} />
      <Handle id="v-out-top" type="source" position={Position.Top} style={{ opacity: 0, left: '35%' }} isConnectable={false} />
      <Handle id="v-in-bot" type="target" position={Position.Bottom} style={{ opacity: 0, left: '65%' }} isConnectable={false} />
      <Handle id="v-out-bot" type="source" position={Position.Bottom} style={{ opacity: 0, left: '50%' }} isConnectable={false} />

      {/* Accent bar — thinner than a full card's. */}
      <span className="absolute inset-y-0 left-0 w-[2px]" style={{ background: withAlpha(accent, 0.7) }} />

      {/* Port dots: mark where cross-container wires anchor. */}
      {handles.in.map((y, i) => (
        <span
          key={`pd-in-${i}`}
          className="absolute h-[5px] w-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: 0, top: y, background: accent }}
        />
      ))}
      {handles.out.map((y, i) => (
        <span
          key={`pd-out-${i}`}
          className="absolute h-[5px] w-[5px] translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ right: 0, top: y, background: accent }}
        />
      ))}

      <div className="flex flex-col gap-0.5 pl-4 pr-3">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[11px]" style={{ color: accent }}>
            def
          </span>
          <span
            className="truncate font-mono text-[12.5px] font-medium"
            style={{ color: isPrivate ? accent : 'var(--ink, #e8e9f1)' }}
          >
            {node.name}
          </span>
        </div>
        {node.signature && (
          <span className="truncate font-mono text-[10px] text-ink-faint">{node.signature}</span>
        )}
      </div>
    </div>
  )
}

export const MethodCardNode = memo(MethodCardNodeImpl)
