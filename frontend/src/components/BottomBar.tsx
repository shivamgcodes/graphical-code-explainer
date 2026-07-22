import { ArrowLeft, Map } from 'lucide-react'
import { useGraph } from '@/lib/store'

export function BottomBar() {
  const path = useGraph((s) => s.path)
  const minimapOpen = useGraph((s) => s.minimapOpen)
  const visibleCount = useGraph((s) => s.visibleNodes().length)

  return (
    <footer className="z-20 flex h-12 shrink-0 items-center justify-between border-t border-hairline bg-canvas/80 px-4 backdrop-blur-md">
      {/* Left: back navigation */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => useGraph.getState().back()}
          disabled={path.length === 0}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
        >
          <ArrowLeft size={14} />
          Back
        </button>

      </div>

      {/* Center: context */}
      <div className="font-mono text-[11px] text-ink-faint">
        {visibleCount} node{visibleCount === 1 ? '' : 's'} at this level
      </div>

      {/* Right: minimap toggle + interaction hint */}
      <div className="flex items-center gap-3">
        <span className="hidden text-[11px] text-ink-faint md:block">scroll to zoom · drag to pan</span>
        <button
          onClick={() => useGraph.getState().toggleMinimap()}
          aria-pressed={minimapOpen}
          title="Toggle graph minimap"
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] outline-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active ${
            minimapOpen
              ? 'border-hairline bg-surface/60 text-ink'
              : 'border-transparent text-ink-faint hover:text-ink-muted'
          }`}
        >
          <Map size={13} />
          Minimap
        </button>
      </div>
    </footer>
  )
}
