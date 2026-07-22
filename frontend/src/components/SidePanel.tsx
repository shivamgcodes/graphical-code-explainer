import { useEffect, useRef, useState } from 'react'
import { X, ArrowRight, ArrowLeft, FileCode2 } from 'lucide-react'
import { useGraph } from '@/lib/store'
import { highlightPython } from '@/lib/highlighter'
import type { GraphNode } from '@/types/graph'

export function SidePanel() {
  const selectedId = useGraph((s) => s.selectedId)
  const index = useGraph((s) => s.index)
  const node = selectedId ? index.node(selectedId) : undefined

  return (
    <aside
      className="relative h-full shrink-0 overflow-hidden border-l border-hairline bg-surface-panel transition-[width] duration-[260ms] ease-ui"
      // Responsive ~35% of viewport (UI.md), clamped so it never gets absurd.
      style={{ width: node ? 'var(--panel-w)' : 0 }}
      aria-hidden={!node}
    >
      {node && <PanelContent key={node.id} node={node} />}
    </aside>
  )
}

function PanelContent({ node }: { node: GraphNode }) {
  const index = useGraph((s) => s.index)
  const accent = index.accentFor(node)
  const calls = index.calls(node.id)
  const calledBy = index.calledBy(node.id)
  const [html, setHtml] = useState<string>('')
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let cancelled = false
    highlightPython(node.source_code || '# no source available').then((out) => {
      if (!cancelled) setHtml(out)
    })
    return () => {
      cancelled = true
    }
  }, [node.id, node.source_code])

  // Move focus into the panel on open, and close on Escape.
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useGraph.getState().selectLeaf(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [node.id])

  return (
    <div className="flex h-full flex-col" style={{ width: 'var(--panel-w)' }} role="dialog" aria-label={`Source: ${node.name}`}>
      {/* Header */}
      <div className="flex items-start gap-2 border-b border-hairline px-5 pb-4 pt-4">
        <span
          className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
          style={{ background: `${accent}22`, color: accent }}
        >
          <FileCode2 size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-mono text-[15px] font-medium text-ink">{node.name}</h2>
          <div className="mt-0.5 font-mono text-[11px] text-ink-muted">
            {node.source_file} · line {node.source_line_start}
          </div>
        </div>
        <button
          ref={closeRef}
          onClick={() => useGraph.getState().selectLeaf(null)}
          className="rounded-md p-1.5 text-ink-muted outline-none transition-colors hover:bg-white/5 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-edge-active"
          aria-label="Close source panel"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {node.signature && (
          <div className="mb-4 rounded-lg border border-hairline bg-black/20 px-3 py-2 font-mono text-[11.5px] leading-relaxed text-ink-muted">
            {node.signature}
          </div>
        )}

        <Section label="Purpose" accent={accent}>
          <p className="text-[13px] font-normal leading-relaxed text-ink">{node.description}</p>
        </Section>

        {node.code_explanation && (
          <Section label="How it works" accent={accent}>
            <div className="flex flex-col gap-2.5">
              {node.code_explanation.split(/\n\n+/).map((para, i) => (
                <p key={i} className="text-[13px] font-normal leading-relaxed text-ink-muted">
                  {para}
                </p>
              ))}
            </div>
          </Section>
        )}

        <Section label="Source" accent={accent}>
          <div
            className="source-block overflow-x-auto rounded-lg border border-hairline bg-black/30 text-[12.5px] leading-relaxed"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </Section>

        {calls.length > 0 && (
          <Section label="Calls" accent={accent}>
            <RefList nodes={calls} direction="out" />
          </Section>
        )}
        {calledBy.length > 0 ? (
          <Section label="Called by" accent={accent}>
            <RefList nodes={calledBy} direction="in" />
          </Section>
        ) : (
          node.type === 'function' && (
            <Section label="Called by" accent={accent}>
              <p className="text-[12px] leading-relaxed text-ink-faint">
                No callers found in the indexed code — possibly dead code, or only
                invoked from outside this repo slice.
              </p>
            </Section>
          )
        )}
      </div>
    </div>
  )
}

function Section({ label, accent, children }: { label: string; accent: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h3
        className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.12em]"
        style={{ color: accent }}
      >
        {label}
      </h3>
      {children}
    </section>
  )
}

function RefList({ nodes, direction }: { nodes: GraphNode[]; direction: 'in' | 'out' }) {
  const index = useGraph((s) => s.index)
  return (
    <ul className="flex flex-col gap-1">
      {nodes.map((n) => {
        const accent = index.accentFor(n)
        return (
          <li key={n.id}>
            <button
              onClick={() => useGraph.getState().jumpToNode(n.id)}
              className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-white/5"
            >
              {direction === 'out' ? (
                <ArrowRight size={13} style={{ color: accent }} />
              ) : (
                <ArrowLeft size={13} style={{ color: accent }} />
              )}
              <span className="truncate font-mono text-[12.5px] text-ink-muted group-hover:text-ink">
                {n.name}
              </span>
              <span className="ml-auto truncate font-mono text-[10px] text-ink-faint">{n.parent}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
