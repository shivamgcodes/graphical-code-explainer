import { useEffect, useRef, useState } from 'react'
import { Settings } from 'lucide-react'
import { useGraph } from '@/lib/store'

/**
 * Bottom-right settings widget (left of the zoom stack). A gear button opening
 * an upward popover of toggles — the home for view options as they accumulate.
 */
export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const settings = useGraph((s) => s.settings)
  const boxRef = useRef<HTMLDivElement>(null)

  // Click-away + Escape close.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={boxRef} className="absolute bottom-4 right-[60px] z-10">
      {open && (
        <div className="absolute bottom-11 right-0 w-[248px] rounded-xl border border-hairline bg-surface/95 p-1.5 shadow-card backdrop-blur-md">
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            Call sites panel
          </p>
          <Toggle
            label="Show caller sites"
            hint="nodes that call into this view"
            checked={settings.showCallerSites}
            onChange={(v) => useGraph.getState().setSetting('showCallerSites', v)}
          />
          <Toggle
            label="Show callee sites"
            hint="nodes this view calls out to"
            checked={settings.showCalleeSites}
            onChange={(v) => useGraph.getState().setSetting('showCalleeSites', v)}
          />
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            Edge labels
          </p>
          <Toggle
            label="Labels on hover only"
            hint="declutter: show a label only while hovering a connected node"
            checked={settings.edgeLabelsOnHover}
            onChange={(v) => useGraph.getState().setSetting('edgeLabelsOnHover', v)}
          />
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="View settings"
        aria-expanded={open}
        title="View settings"
        className={`flex h-9 w-9 items-center justify-center rounded-xl border border-hairline bg-surface/90 shadow-card backdrop-blur-md outline-none transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-edge-active ${
          open ? 'text-ink' : 'text-ink-muted hover:text-ink'
        }`}
      >
        <Settings size={15} />
      </button>
    </div>
  )
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/5"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] text-ink">{label}</span>
        <span className="block text-[10.5px] text-ink-faint">{hint}</span>
      </span>
      <span
        className="relative h-4 w-7 shrink-0 rounded-full transition-colors"
        style={{ background: checked ? 'var(--edge-active, #7c8cff)' : 'rgba(255,255,255,0.14)' }}
      >
        <span
          className="absolute top-0.5 h-3 w-3 rounded-full bg-white transition-[left]"
          style={{ left: checked ? 14 : 2 }}
        />
      </span>
    </button>
  )
}
