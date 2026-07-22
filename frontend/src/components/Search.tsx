import { useEffect, useMemo, useRef, useState } from 'react'
import { Search as SearchIcon, CornerDownLeft, Plus, X, Workflow } from 'lucide-react'
import { useGraph } from '@/lib/store'

const TYPE_LABEL: Record<string, string> = {
  package: 'package',
  module: 'module',
  class: 'class',
  function: 'fn',
}

export function Search() {
  const index = useGraph((s) => s.index)
  const [query, setQuery] = useState('')
  const [chain, setChain] = useState<string[]>([]) // anchor node ids, in order
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Don't offer nodes already in the chain.
  const results = useMemo(
    () => index.search(query).filter((n) => !chain.includes(n.id)),
    [index, query, chain],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
      }
      if (e.key === 'Escape') {
        inputRef.current?.blur()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Element)) setOpen(false)
    }
    window.addEventListener('mousedown', onClick)
    return () => window.removeEventListener('mousedown', onClick)
  }, [])

  const jump = (id: string) => {
    useGraph.getState().jumpToNode(id)
    setQuery('')
    setChain([])
    setOpen(false)
    inputRef.current?.blur()
  }

  const addToChain = (id: string) => {
    setChain((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setQuery('')
    setActive(0)
    inputRef.current?.focus()
  }

  const removeChip = (id: string) => setChain((prev) => prev.filter((x) => x !== id))

  const runFlow = () => {
    if (chain.length < 2) return
    useGraph.getState().enterFlowFocus(chain)
    setQuery('')
    setChain([])
    setOpen(false)
    inputRef.current?.blur()
  }

  // Main action on a result: jump if no chain building, else extend the chain.
  const choose = (id: string) => (chain.length === 0 ? jump(id) : addToChain(id))

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && query === '' && chain.length) {
      e.preventDefault()
      setChain((prev) => prev.slice(0, -1))
      return
    }
    if (e.key === 'Tab' && open && results.length) {
      e.preventDefault()
      addToChain(results[active].id)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (query && results.length) choose(results[active].id)
      else if (chain.length >= 2) runFlow()
      else if (chain.length === 1) jump(chain[0])
      return
    }
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a - 1 + results.length) % results.length)
    }
  }

  const building = chain.length > 0

  return (
    <div ref={boxRef} className="relative w-[300px]">
      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-hairline bg-surface/70 px-2.5 py-1.5 transition-colors focus-within:border-edge-active/60">
        <SearchIcon size={14} className="shrink-0 text-ink-faint" />
        {chain.map((id) => {
          const n = index.node(id)
          if (!n) return null
          const accent = index.accentFor(n)
          return (
            <span
              key={id}
              className="flex items-center gap-1 rounded bg-white/[0.06] py-0.5 pl-1.5 pr-1 font-mono text-[11px] text-ink"
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
              {n.name}
              <button
                onClick={() => removeChip(id)}
                aria-label={`Remove ${n.name} from flow`}
                className="text-ink-faint transition-colors hover:text-ink"
              >
                <X size={11} />
              </button>
            </span>
          )
        })}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={building ? 'add node…' : 'Search, or build a flow…'}
          className="min-w-[80px] flex-1 bg-transparent text-[13px] text-ink placeholder:text-ink-faint focus:outline-none"
          role="combobox"
          aria-expanded={open && Boolean(query)}
          aria-controls="search-listbox"
          aria-autocomplete="list"
          aria-label="Search nodes or build a flow chain"
        />
        {chain.length >= 2 ? (
          <button
            onClick={runFlow}
            title="Analyze the flow between these nodes (Enter)"
            className="flex shrink-0 items-center gap-1 rounded bg-edge-active/20 px-1.5 py-0.5 text-[10.5px] font-medium text-edge-active transition-colors hover:bg-edge-active/30"
          >
            <Workflow size={11} /> flow
          </button>
        ) : (
          <kbd className="hidden shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-faint sm:block">
            ⌘K
          </kbd>
        )}
      </div>

      {open && query && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-[380px] overflow-hidden rounded-xl border border-hairline bg-surface shadow-card">
          {results.length === 0 ? (
            <div className="px-4 py-6 text-center text-[12.5px] text-ink-faint">No matches for “{query}”</div>
          ) : (
            <ul className="max-h-[60vh] overflow-y-auto py-1.5" role="listbox" id="search-listbox" aria-label="Search results">
              {results.map((n, i) => {
                const accent = index.accentFor(n)
                return (
                  <li key={n.id} id={`search-opt-${n.id}`} role="option" aria-selected={i === active}>
                    <div
                      onMouseEnter={() => setActive(i)}
                      className={`group flex w-full items-center gap-2.5 px-3 py-2 ${
                        i === active ? 'bg-white/[0.06]' : ''
                      }`}
                    >
                      <button
                        tabIndex={-1}
                        onClick={() => choose(n.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: accent }} />
                        <span className="truncate font-mono text-[12.5px] text-ink">{n.name}</span>
                        <span className="shrink-0 rounded bg-white/5 px-1.5 py-0.5 text-[9.5px] uppercase tracking-wide text-ink-faint">
                          {TYPE_LABEL[n.type]}
                        </span>
                        <span className="ml-auto truncate font-mono text-[10.5px] text-ink-faint">{n.id}</span>
                      </button>
                      <button
                        tabIndex={-1}
                        onClick={() => addToChain(n.id)}
                        title="Add to flow chain (Tab)"
                        aria-label={`Add ${n.name} to flow chain`}
                        className="flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-ink-faint opacity-0 transition-opacity hover:bg-white/10 hover:text-edge-active group-hover:opacity-100"
                      >
                        <Plus size={12} />
                      </button>
                      {i === active && !building && <CornerDownLeft size={12} className="shrink-0 text-ink-faint" />}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {building && (
            <div className="border-t border-hairline px-3 py-2 text-[11px] text-ink-faint">
              {chain.length < 2 ? (
                <>Pick another node — <span className="text-ink-muted">Tab</span> or ＋ to add · flow needs 2+</>
              ) : (
                <>
                  <span className="text-edge-active">Enter</span> to analyze the flow between {chain.length} nodes
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
