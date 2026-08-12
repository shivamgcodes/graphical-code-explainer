import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Boxes, FileCode2, FunctionSquare, Package, Pin } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { useAssistant } from '@/assist/store'
import { withAlpha } from '@/lib/palette'
import { CallSitesPanel } from './CallSitesPanel'
import { FlowsTab } from '@/components/assist/FlowsTab'
import type { GraphNode } from '@/types/graph'

/**
 * Left overview tree of the ENTIRE repo. The "region" currently shown on the
 * main canvas — the drilled-into parent and its children — is highlighted as a
 * tinted band, so you always know where you are. Click any row to jump there.
 */
export function OverviewSidebar() {
  const open = useGraph((s) => s.overviewOpen)
  const index = useGraph((s) => s.index)
  const path = useGraph((s) => s.path)
  const currentParentId = path.length ? path[path.length - 1] : null

  const addedCount = useGraph((s) => s.addedIds.length)
  const railTab = useAssistant((s) => s.railTab)
  const flowCount = useAssistant((s) => s.flows.length)
  const roots = useMemo(() => index.childrenOf(null), [index])
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  // Auto-expand along the current path so the active region is always visible.
  useEffect(() => {
    setExpanded((prev) => {
      const next = new Set(prev)
      for (const id of path) next.add(id)
      return next
    })
  }, [path])

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  return (
    <aside
      className="relative h-full shrink-0 overflow-hidden border-r border-hairline bg-surface-panel transition-[width] duration-[240ms] ease-ui"
      style={{ width: open ? 274 : 0 }}
      aria-hidden={!open}
    >
      <div className="flex h-full w-[274px] flex-col">
        {/* Header: Structure / Flows tab switch */}
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-hairline px-4">
          <Boxes size={14} className="text-edge-active" />
          <button
            onClick={() => useAssistant.getState().setRailTab('structure')}
            className={`flex h-full items-center border-b-2 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active ${
              railTab === 'structure'
                ? 'border-edge-active text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Structure
          </button>
          <button
            onClick={() => useAssistant.getState().setRailTab('flows')}
            className={`flex h-full items-center gap-1.5 border-b-2 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active ${
              railTab === 'flows'
                ? 'border-edge-active text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Flows
            {flowCount > 0 && (
              <span className="rounded-full bg-edge-active/15 px-1.5 text-[9px] text-edge-active">
                {flowCount}
              </span>
            )}
          </button>
        </div>

        {railTab === 'flows' ? (
          <div className="flex-1 overflow-y-auto">
            <FlowsTab />
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto py-2">
              {/* System root */}
              <button
                onClick={() => useGraph.getState().goToCrumb(-1)}
                className={`flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[12.5px] transition-colors ${
                  currentParentId === null
                    ? 'font-medium text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
                style={currentParentId === null ? { background: 'rgba(122,122,252,0.10)' } : undefined}
              >
                <Boxes size={13} className="shrink-0 text-edge-active" />
                System
              </button>

              {roots.map((n) => (
                <TreeRow
                  key={n.id}
                  node={n}
                  depth={1}
                  expanded={expanded}
                  toggle={toggle}
                  currentParentId={currentParentId}
                  path={path}
                />
              ))}
            </div>

            <CallSitesPanel />
          </>
        )}

        {/* Footer: interaction hint + clear pinned — pins are global view state,
            so the footer stays visible on both tabs */}
        <div className="shrink-0 border-t border-hairline px-4 py-2.5">
          {addedCount > 0 ? (
            <button
              onClick={() => useGraph.getState().clearAdded()}
              className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
            >
              <span>
                {addedCount} pinned to view
              </span>
              <span className="text-edge-active">clear</span>
            </button>
          ) : railTab === 'flows' ? (
            <p className="text-[10.5px] leading-relaxed text-ink-faint">
              <span className="text-ink-muted">Click</span> a step to pin ·{' '}
              <span className="text-ink-muted">double-click</span> to open
            </p>
          ) : (
            <p className="text-[10.5px] leading-relaxed text-ink-faint">
              <span className="text-ink-muted">Double-click</span> to open ·{' '}
              <span className="text-ink-muted">Ctrl/⌘-click</span> to add to view
            </p>
          )}
        </div>
      </div>
    </aside>
  )
}

const TYPE_ICON = {
  package: Package,
  module: FileCode2,
  class: Boxes,
  function: FunctionSquare,
} as const

function TreeRow({
  node,
  depth,
  expanded,
  toggle,
  currentParentId,
  path,
}: {
  node: GraphNode
  depth: number
  expanded: Set<string>
  toggle: (id: string) => void
  currentParentId: string | null
  path: string[]
}) {
  const index = useGraph((s) => s.index)
  const accent = index.accentFor(node)
  const isAdded = useGraph((s) => s.addedIds.includes(node.id))
  const hasChildren = node.children.length > 0
  const isExpanded = expanded.has(node.id)
  const clickTimer = useRef<ReturnType<typeof setTimeout>>()

  const isCurrentParent = node.id === currentParentId // the container you're viewing inside
  const isVisibleCard = node.parent === currentParentId // currently a card on the main canvas
  const inRegion = isCurrentParent || isVisibleCard
  const onPath = path.includes(node.id)

  // Region highlight: tinted band in the node's package color + an accent rail.
  let bg: string | undefined
  if (isCurrentParent) bg = withAlpha(accent, 0.16)
  else if (isVisibleCard) bg = withAlpha(accent, 0.08)

  const Icon = TYPE_ICON[node.type]

  return (
    <div>
      <div
        className="group relative flex items-center transition-colors"
        style={{ background: bg }}
      >
        {/* accent rail marking the active region */}
        {inRegion && (
          <span
            className="absolute inset-y-0 left-0"
            style={{ width: isCurrentParent ? 3 : 2, background: accent }}
          />
        )}

        {/* expand/collapse chevron */}
        <button
          onClick={(e) => {
            e.stopPropagation()
            if (hasChildren) toggle(node.id)
          }}
          className="flex h-7 shrink-0 items-center justify-center"
          style={{ width: 14 + depth * 12, paddingLeft: depth * 12 }}
          aria-label={hasChildren ? (isExpanded ? 'Collapse' : 'Expand') : undefined}
          tabIndex={hasChildren ? 0 : -1}
        >
          {hasChildren ? (
            <ChevronRight
              size={13}
              className={`text-ink-faint transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}`}
            />
          ) : (
            <span className="inline-block w-[13px]" />
          )}
        </button>

        {/* single-click = expand (no view change) · double-click = open · Ctrl/⌘ = add */}
        <button
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey) {
              useGraph.getState().toggleAdded(node.id)
              return
            }
            clearTimeout(clickTimer.current)
            clickTimer.current = setTimeout(() => {
              if (hasChildren) toggle(node.id)
            }, 220)
          }}
          onDoubleClick={(e) => {
            if (e.metaKey || e.ctrlKey) return
            clearTimeout(clickTimer.current)
            useGraph.getState().navigateTo(node.id)
          }}
          className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-2 text-left"
          aria-current={isCurrentParent ? 'true' : undefined}
          title="Click to expand · double-click to open · Ctrl/⌘-click to add to view"
        >
          <Icon
            size={12}
            className="shrink-0"
            style={{ color: inRegion ? accent : 'var(--ink-faint)' }}
          />
          <span
            className={`truncate text-[12.5px] ${node.type === 'package' ? 'font-sans' : 'font-mono'} ${
              inRegion || onPath ? 'font-medium text-ink' : 'text-ink-muted'
            }`}
          >
            {node.name}
          </span>
          {isAdded && (
            <Pin size={11} className="ml-auto shrink-0" style={{ color: accent }} />
          )}
          {isCurrentParent && !isAdded && (
            <span
              className="ml-auto shrink-0 rounded-full px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide"
              style={{ color: accent, background: withAlpha(accent, 0.16) }}
            >
              here
            </span>
          )}
        </button>
      </div>

      {hasChildren && isExpanded && (
        <div>
          {node.children
            .map((cid) => index.node(cid))
            .filter((c): c is GraphNode => Boolean(c))
            .map((child) => (
              <TreeRow
                key={child.id}
                node={child}
                depth={depth + 1}
                expanded={expanded}
                toggle={toggle}
                currentParentId={currentParentId}
                path={path}
              />
            ))}
        </div>
      )}
    </div>
  )
}
