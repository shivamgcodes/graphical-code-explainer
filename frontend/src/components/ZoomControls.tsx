import { useReactFlow } from '@xyflow/react'
import { Plus, Minus, Maximize2, CornerLeftUp, RotateCcw } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { FIT_PADDING } from '@/lib/constants'
import { camDur } from '@/lib/motion'

/** Floating vertical zoom widget pinned to the bottom-right of the canvas. */
export function ZoomControls() {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  const canGoUp = useGraph((s) => s.path.length > 0)

  return (
    <div className="absolute bottom-4 right-4 z-10 flex flex-col overflow-hidden rounded-xl border border-hairline bg-surface/90 shadow-card backdrop-blur-md">
      {canGoUp && (
        <>
          <ZBtn onClick={() => useGraph.getState().back()} label="Zoom out one level">
            <CornerLeftUp size={15} />
          </ZBtn>
          <div className="h-px bg-hairline" />
        </>
      )}
      <ZBtn onClick={() => zoomIn({ duration: camDur(180) })} label="Zoom in">
        <Plus size={16} />
      </ZBtn>
      <div className="h-px bg-hairline" />
      <ZBtn onClick={() => fitView({ duration: camDur(320), padding: FIT_PADDING })} label="Fit graph to screen">
        <Maximize2 size={14} />
      </ZBtn>
      <div className="h-px bg-hairline" />
      <ZBtn onClick={() => useGraph.getState().requestReframe()} label="Reset view (tidy layout + reframe)">
        <RotateCcw size={14} />
      </ZBtn>
      <div className="h-px bg-hairline" />
      <ZBtn onClick={() => zoomOut({ duration: camDur(180) })} label="Zoom out">
        <Minus size={16} />
      </ZBtn>
    </div>
  )
}

function ZBtn({
  onClick,
  label,
  children,
}: {
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex h-9 w-9 items-center justify-center text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-edge-active"
    >
      {children}
    </button>
  )
}
