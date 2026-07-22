import { useGraph } from '@/lib/store'
import type { GraphNode } from '@/types/graph'
import { CornerDownRight, FileCode2 } from 'lucide-react'

interface HoverCardProps {
  nodeId: string
  x: number
  y: number
}

const WIDTH = 320
const MAX_CHILDREN = 8

/** A screen-space tooltip that follows the cursor: full description + what's inside. */
export function HoverCard({ nodeId, x, y }: HoverCardProps) {
  const index = useGraph((s) => s.index)
  const node = index.node(nodeId)
  if (!node) return null

  const drillable = index.hasChildren(node)
  const accent = index.accentFor(node)
  const children = node.children
    .map((id) => index.node(id))
    .filter((n): n is GraphNode => Boolean(n))
  const shown = children.slice(0, MAX_CHILDREN)
  const overflow = children.length - shown.length

  const callers = index.calledBy(node.id).slice(0, 4)
  const callerTotal = index.calledBy(node.id).length

  // Keep the card fully on-screen: flip near the right edge, clamp all sides.
  // Height is estimated (description + one row per listed section) for the clamp.
  const estHeight = 130 + shown.length * 24 + (overflow > 0 ? 20 : 0) + (callers.length ? 30 + callers.length * 22 : 0)
  const flipX = x + WIDTH + 28 > window.innerWidth
  const left = Math.max(8, flipX ? x - WIDTH - 16 : x + 16)
  const top = Math.max(8, Math.min(y + 16, window.innerHeight - estHeight - 8))

  return (
    <div
      className="pointer-events-none fixed z-50 rounded-xl border border-hairline bg-surface-tooltip/95 p-3.5 shadow-card backdrop-blur-md"
      style={{ left, top, width: WIDTH, borderTopColor: accent }}
    >
      <div className="mb-1.5 flex items-center gap-2">
        <span
          className="flex h-5 w-5 items-center justify-center rounded-md"
          style={{ background: `${accent}22`, color: accent }}
        >
          <FileCode2 size={12} />
        </span>
        <span className="truncate font-mono text-[12.5px] font-medium text-ink">
          {node.signature ?? node.name}
        </span>
      </div>
      <p className="text-[12px] font-normal leading-relaxed text-ink-muted">{node.description}</p>

      {drillable && (
        <div className="mt-2.5 border-t border-hairline pt-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Contains · {children.length}
          </div>
          <ul className="flex flex-col gap-[5px]">
            {shown.map((c) => (
              <li key={c.id} className="flex items-center gap-2 text-[11.5px] leading-tight">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: index.accentFor(c) }}
                />
                <span className="truncate font-mono text-ink">
                  {c.type === 'function' ? `${c.name}()` : c.name}
                </span>
                <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-ink-muted">
                  {c.type}
                </span>
              </li>
            ))}
            {overflow > 0 && (
              <li className="pl-3.5 text-[10.5px] text-ink-muted">+{overflow} more inside…</li>
            )}
          </ul>
        </div>
      )}

      {callers.length > 0 && (
        <div className="mt-2.5 border-t border-hairline pt-2">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
            Called from · {callerTotal}
          </div>
          <ul className="flex flex-col gap-[5px]">
            {callers.map((c) => {
              const parent = c.parent ? index.node(c.parent) : null
              return (
                <li key={c.id} className="flex items-center gap-2 text-[11.5px] leading-tight">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: index.accentFor(c) }} />
                  <span className="truncate font-mono text-ink">
                    {c.type === 'function' ? `${c.name}()` : c.name}
                  </span>
                  {parent && (
                    <span className="ml-auto shrink-0 text-[10px] text-ink-muted">↗ {parent.name}</span>
                  )}
                </li>
              )
            })}
            {callerTotal > callers.length && (
              <li className="pl-3.5 text-[10.5px] text-ink-muted">+{callerTotal - callers.length} more…</li>
            )}
          </ul>
        </div>
      )}

      <div className="mt-2.5 flex items-center gap-1.5 text-[11px]" style={{ color: accent }}>
        <CornerDownRight size={12} />
        {drillable ? `Click to zoom into ${children.length} items` : 'Click to view source'}
      </div>
    </div>
  )
}
