import { memo, useLayoutEffect } from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { ChevronRight, Pin, X } from 'lucide-react'
import type { GraphNode } from '@/types/graph'
import { useGraph } from '@/lib/store'
import { withAlpha, lighten } from '@/lib/palette'
import { NODE_SIZE, NODE_RADIUS, GLOW_BLUR } from '@/lib/constants'
import clsx from 'clsx'

export interface CardData {
  node: GraphNode
  accent: string
  drillable: boolean
  pinned?: boolean
  /** Per-edge handle offsets from the layout (west/east y, or north/south x). */
  handles?: { in: number[]; out: number[] }
  /** Edge-attachment axis: 'H' = west/east ports, 'V' = north/south ports. */
  orient?: 'H' | 'V'
  [key: string]: unknown
}

/**
 * One invisible handle per edge, fanned around the card's center to match the
 * ELK ports exactly — edges never share an exit/entry segment. React Flow
 * caches handle bounds, so it must be told when the set changes.
 */
export function EdgeHandles({
  nodeId,
  handles,
  orient = 'H',
}: {
  nodeId: string
  handles?: { in: number[]; out: number[] }
  orient?: 'H' | 'V'
}) {
  const updateNodeInternals = useUpdateNodeInternals()
  const sig = (handles ? `${handles.in.join(',')}|${handles.out.join(',')}` : '') + `|${orient}`
  // Layout effect (pre-paint): when a re-layout changes the fan (or flips the
  // port axis) on a mounted card, refresh RF's cached handle bounds as early as
  // possible so edges spend at most RF's own internal deferral — not a painted
  // frame — anchored to stale positions.
  useLayoutEffect(() => {
    updateNodeInternals(nodeId)
  }, [nodeId, sig, updateNodeInternals])
  const ins = handles?.in.length ? handles.in : [undefined]
  const outs = handles?.out.length ? handles.out : [undefined]
  // 'V' (DOWN flow): edges enter the top, leave the bottom; the offset is an x.
  // 'H' (default): edges enter the left, leave the right; the offset is a y.
  const inPos = orient === 'V' ? Position.Top : Position.Left
  const outPos = orient === 'V' ? Position.Bottom : Position.Right
  const off = (v: number | undefined) => (v == null ? {} : orient === 'V' ? { left: v } : { top: v })
  return (
    <>
      {ins.map((v, i) => (
        <Handle
          key={`in-${i}`}
          id={`in-${i}`}
          type="target"
          position={inPos}
          style={{ opacity: 0, ...off(v) }}
          isConnectable={false}
        />
      ))}
      {outs.map((v, i) => (
        <Handle
          key={`out-${i}`}
          id={`out-${i}`}
          type="source"
          position={outPos}
          style={{ opacity: 0, ...off(v) }}
          isConnectable={false}
        />
      ))}
    </>
  )
}

// Depth on near-black comes from a bevel (top highlight + bottom shadow), not a
// black drop shadow which would be invisible. Glow/ring carry the accent.
const BEVEL = 'inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -1px 0 rgba(0,0,0,0.35)'
const BEVEL_HI = 'inset 0 1px 0 rgba(255,255,255,0.08), inset 0 -1px 0 rgba(0,0,0,0.35)'

function GraphCardImpl({ data }: NodeProps) {
  const { node, accent: baseAccent, drillable, pinned, handles, orient } = data as CardData
  // Private symbols (leading underscore) keep the package hue but in a much
  // paler tint — visibly different from the public accent without losing
  // contrast. The tint drives the bar, border, name, and chip together so the
  // difference reads at a glance, not only up close.
  const isPrivate = node.name.startsWith('_')
  const accent = isPrivate ? lighten(baseAccent, 0.55) : baseAccent
  const hoveredRaw = useGraph((s) => s.hoveredId === node.id)
  // "Selected" = the open side-panel leaf or a search-focused node. It holds a
  // persistent accent ring and supersedes the transient hover state.
  const selected = useGraph((s) => s.selectedId === node.id || s.focusId === node.id)
  const hovered = hoveredRaw && !selected
  const active = hovered || selected

  const size = NODE_SIZE[node.level]
  const blur = GLOW_BLUR[node.level]

  let borderColor: string
  let boxShadow: string
  if (selected) {
    borderColor = accent
    boxShadow = `${BEVEL_HI}, inset 0 0 0 1px ${accent}, 0 0 ${blur}px -6px ${withAlpha(accent, 0.4)}, 0 16px 36px -12px rgba(0,0,0,0.6)`
  } else if (hovered) {
    borderColor = accent
    boxShadow = `${BEVEL_HI}, 0 0 ${blur}px -6px ${withAlpha(accent, 0.25)}, 0 14px 32px -10px rgba(0,0,0,0.55)`
  } else {
    // Private cards carry more of their (pale) accent in the resting border so
    // they stand apart from public siblings even without hovering.
    borderColor = `color-mix(in srgb, ${accent} ${isPrivate ? 45 : 20}%, var(--hairline))`
    boxShadow = `${BEVEL}, 0 8px 24px -8px rgba(0,0,0,0.5)`
  }

  const drillLabel = drillable
    ? `${node.name}, ${node.type} — ${node.children.length} children. Enter to zoom in.`
    : `${node.name}, ${node.type}. Enter to view source.`

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={drillLabel}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          useGraph.getState().drillInto(node.id)
        }
      }}
      onFocus={() => useGraph.getState().setHovered(node.id)}
      onBlur={() => useGraph.getState().setHovered(null)}
      className={clsx(
        'group relative flex h-full w-full cursor-pointer select-none flex-col overflow-hidden border outline-none transition-[border-color,box-shadow,transform,background-color] duration-hover ease-ui focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-edge-active',
        active && '-translate-y-px',
      )}
      style={{
        width: size.width,
        height: size.height,
        borderRadius: NODE_RADIUS[node.level],
        background: active ? 'var(--surface-node-hi)' : 'var(--surface)',
        borderColor,
        boxShadow,
        willChange: 'transform',
      }}
    >
      <EdgeHandles nodeId={node.id} handles={handles} orient={orient} />

      {/* Accent bar — the one consistent brand signal across every level. */}
      <span
        className="absolute inset-y-0 left-0 transition-[width] duration-hover ease-ui"
        style={{
          width: active ? 3 : 2.5,
          background: accent,
          boxShadow: active ? `0 0 10px -2px ${withAlpha(accent, 0.8)}` : 'none',
        }}
      />

      {/* Pinned (Ctrl-clicked into this view) — badge with click-to-remove. */}
      {pinned && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            useGraph.getState().removeAdded(node.id)
          }}
          title="Remove from view"
          aria-label="Remove from view"
          className="group/pin absolute right-1.5 top-1.5 z-10 flex items-center gap-1 rounded-full border px-1.5 py-[2px] text-[9px] font-semibold uppercase tracking-wide outline-none transition-colors"
          style={{ color: accent, background: withAlpha(accent, 0.14), borderColor: withAlpha(accent, 0.4) }}
        >
          <Pin size={9} className="group-hover/pin:hidden" />
          <X size={9} className="hidden group-hover/pin:block" />
          pinned
        </button>
      )}

      {node.type === 'package' && <SystemBody node={node} accent={accent} drillable={drillable} pinned={pinned} />}
      {(node.type === 'module' || node.type === 'class') && (
        <ModuleBody node={node} accent={accent} drillable={drillable} isPrivate={isPrivate} pinned={pinned} />
      )}
      {node.type === 'function' && (
        <FunctionBody node={node} accent={accent} isPrivate={isPrivate} pinned={pinned} />
      )}
    </div>
  )
}

/** Tiny "private" chip for underscore-prefixed symbols. */
function PrivateChip({ accent }: { accent: string }) {
  return (
    <span
      className="shrink-0 rounded-full border px-1.5 py-[1px] text-[8.5px] font-semibold uppercase tracking-wider"
      style={{ color: accent, borderColor: withAlpha(accent, 0.45), background: withAlpha(accent, 0.1) }}
    >
      private
    </span>
  )
}

/** Small "N ›" pill shown on drillable cards to signal you can go deeper. */
export function ChildrenBadge({ count, accent }: { count: number; accent: string }) {
  return (
    <span
      className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full px-2 py-[2px] text-[10.5px] font-medium tabular-nums"
      style={{
        color: accent,
        background: withAlpha(accent, 0.12),
        border: `1px solid ${withAlpha(accent, 0.22)}`,
      }}
    >
      {count}
      <ChevronRight size={11} strokeWidth={2.5} className="-mr-0.5" />
    </span>
  )
}

function SystemBody({
  node,
  accent,
  drillable,
  pinned,
}: {
  node: GraphNode
  accent: string
  drillable: boolean
  pinned?: boolean
}) {
  return (
    <div className="flex h-full flex-col gap-2 py-4 pl-5 pr-4">
      {/* pr-16 clears the absolute PINNED pill in the top-right corner. */}
      <div className={clsx('flex items-center gap-2', pinned && 'pr-16')}>
        <h3 className="text-[17px] font-semibold leading-none tracking-tight text-ink">{node.name}</h3>
        {drillable && <ChildrenBadge count={node.children.length} accent={accent} />}
      </div>
      <p className="line-clamp-4 text-[13px] font-normal leading-relaxed text-ink-muted">{node.description}</p>
    </div>
  )
}

function ModuleBody({
  node,
  accent,
  drillable,
  isPrivate,
  pinned,
}: {
  node: GraphNode
  accent: string
  drillable: boolean
  isPrivate?: boolean
  pinned?: boolean
}) {
  return (
    <div className="flex h-full flex-col py-3 pl-4 pr-3">
      <div className={clsx('flex items-center gap-2', pinned && 'pr-16')}>
        <span className="truncate font-mono text-[14px] font-medium text-ink">{node.name}</span>
        {isPrivate && <PrivateChip accent={accent} />}
        {drillable && <ChildrenBadge count={node.children.length} accent={accent} />}
      </div>
      <div className="my-2 h-px w-full" style={{ background: withAlpha(accent, 0.16) }} />
      <p className="line-clamp-3 text-[12.5px] font-normal leading-relaxed text-ink-muted">{node.description}</p>
    </div>
  )
}

function FunctionBody({
  node,
  accent,
  isPrivate,
  pinned,
}: {
  node: GraphNode
  accent: string
  isPrivate?: boolean
  pinned?: boolean
}) {
  return (
    <div className="flex h-full flex-col py-2.5 pl-4 pr-3">
      <div className={clsx('flex items-baseline gap-1.5', pinned && 'pr-16')}>
        <span className="font-mono text-[12px]" style={{ color: accent }}>
          def
        </span>
        <span
          className="truncate font-mono text-[13px] font-medium"
          style={{ color: isPrivate ? accent : 'var(--ink, #e8e9f1)' }}
        >
          {node.name}
        </span>
        {isPrivate && <PrivateChip accent={accent} />}
      </div>
      {node.signature && (
        <span className="mt-0.5 truncate font-mono text-[10.5px] text-ink-muted">{node.signature}</span>
      )}
      <div className="my-1.5 h-px w-full" style={{ background: withAlpha(accent, 0.14) }} />
      <p className="line-clamp-2 text-[12px] font-normal leading-snug text-ink-muted">{node.description}</p>
    </div>
  )
}

export const GraphCard = memo(GraphCardImpl)
