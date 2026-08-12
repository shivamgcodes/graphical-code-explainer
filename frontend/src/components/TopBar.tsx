import { useMemo } from 'react'
import { ChevronRight, Boxes, PanelLeft, Sparkles, Workflow, X } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { useAssistant } from '@/assist/store'
import type { BreadcrumbCrumb } from '@/lib/store'
import { DATASETS, type DatasetKey } from '@/data/datasets'
import { Search } from './Search'

export function TopBar() {
  const index = useGraph((s) => s.index)
  const datasetKey = useGraph((s) => s.datasetKey)
  const path = useGraph((s) => s.path)
  const focus = useGraph((s) => s.focus)
  const assistOpen = useAssistant((s) => s.open)
  // Derive crumbs from the stable `path` ref — never call an array-returning
  // store method inside a selector (it allocates a new array → render loop).
  const crumbs = useMemo<BreadcrumbCrumb[]>(() => {
    const list: BreadcrumbCrumb[] = [{ id: null, label: 'System' }]
    for (const id of path) list.push({ id, label: index.node(id)?.name ?? id })
    return list
  }, [path, index])

  return (
    <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-hairline bg-canvas/80 px-4 backdrop-blur-md">
      {/* Overview sidebar toggle */}
      <button
        onClick={() => useGraph.getState().toggleOverview()}
        aria-label="Toggle overview sidebar"
        title="Toggle overview"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
      >
        <PanelLeft size={16} />
      </button>

      {/* Logo + dataset switcher */}
      <div className="flex shrink-0 items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-edge-active/15 text-edge-active">
          <Boxes size={16} />
        </span>
        <select
          value={datasetKey}
          onChange={(e) => useGraph.getState().setDataset(e.target.value as DatasetKey)}
          title="Switch the graph being explored"
          className="cursor-pointer rounded-md border border-hairline bg-surface/60 px-2 py-1 font-mono text-[12px] text-ink outline-none transition-colors hover:border-edge-active/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
        >
          {Object.entries(DATASETS).map(([k, v]) => (
            <option key={k} value={k} className="bg-surface-panel text-ink">
              {v.label}
            </option>
          ))}
        </select>
      </div>

      <div className="h-5 w-px bg-hairline" />

      {/* Focus-mode banner: the active flow chain + a close button. Replaces the
          breadcrumb's leading edge so it reads as the current lens. */}
      {focus && (
        <div className="flex shrink-0 items-center gap-1.5 rounded-md border border-edge-active/40 bg-edge-active/10 py-1 pl-2 pr-1">
          <Workflow size={13} className="shrink-0 text-edge-active" />
          <span className="flex items-center gap-1 truncate font-mono text-[12px] text-ink">
            {focus.anchors.map((id, ai) => (
              <span key={id} className="flex items-center gap-1">
                {ai > 0 && <ChevronRight size={11} className="text-ink-faint" />}
                <span className="truncate">{index.node(id)?.name ?? id}</span>
              </span>
            ))}
          </span>
          <button
            onClick={() => useGraph.getState().exitFlowFocus()}
            aria-label="Exit focus mode"
            title="Exit focus mode"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-muted outline-none transition-colors hover:bg-white/10 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Breadcrumb */}
      <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {crumbs.map((c, ci) => {
          const isLast = ci === crumbs.length - 1
          return (
            <div key={c.id ?? 'root'} className="flex min-w-0 items-center gap-1">
              {ci > 0 && <ChevronRight size={14} className="shrink-0 text-ink-faint" />}
              <button
                disabled={isLast}
                onClick={() => useGraph.getState().goToCrumb(ci - 1)}
                className={`truncate rounded-md px-2 py-1 text-[13px] transition-colors ${
                  isLast
                    ? 'cursor-default font-medium text-ink'
                    : 'text-ink-muted hover:bg-white/5 hover:text-ink'
                } ${ci === 0 ? 'font-mono' : 'font-mono'}`}
              >
                {c.label}
              </button>
            </div>
          )
        })}
      </nav>

      {/* AI assistant toggle */}
      <button
        onClick={() => useAssistant.getState().toggleOpen()}
        aria-label="Toggle AI assistant"
        title="Toggle AI assistant"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active ${
          assistOpen
            ? 'bg-edge-active/10 text-edge-active'
            : 'text-ink-muted hover:bg-white/5 hover:text-ink'
        }`}
      >
        <Sparkles size={16} />
      </button>

      <Search />
    </header>
  )
}
