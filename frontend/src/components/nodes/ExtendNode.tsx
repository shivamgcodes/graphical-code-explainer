import { memo } from 'react'
import { type NodeProps } from '@xyflow/react'
import { MoreHorizontal } from 'lucide-react'
import { EXTEND_SIZE } from '@/lib/constants'
import { EdgeHandles } from './GraphCard'

export interface ExtendData {
  hiddenIds: string[]
  count: number
  /** Per-edge handle y-offsets from the layout (west = in, east = out). */
  handles?: { in: number[]; out: number[] }
  /** The node's id — needed to refresh React Flow's handle cache. */
  nodeId: string
  [key: string]: unknown
}

function ExtendNodeImpl({ data }: NodeProps) {
  const { count, handles, nodeId } = data as ExtendData
  return (
    <div
      title={`Double-click to reveal ${count} node${count === 1 ? '' : 's'} in between`}
      className="flex h-full w-full cursor-pointer select-none items-center justify-center gap-1.5 rounded-full border border-dashed bg-surface/85 text-[11px] font-medium text-ink-muted backdrop-blur-sm transition-colors hover:text-ink"
      style={{ width: EXTEND_SIZE.width, height: EXTEND_SIZE.height, borderColor: 'var(--edge-active)' }}
    >
      <EdgeHandles nodeId={nodeId} handles={handles} />
      <MoreHorizontal size={15} style={{ color: 'var(--edge-active)' }} />
      <span>
        {count} hidden
      </span>
    </div>
  )
}

export const ExtendNode = memo(ExtendNodeImpl)
