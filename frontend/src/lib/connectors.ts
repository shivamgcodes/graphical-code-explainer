import type { GraphIndex } from './graph'
import type { GraphNode } from '@/types/graph'

// When a node is pinned (Ctrl-clicked) into a view, it usually has no direct
// call edge to the visible nodes. We instead connect it to the nearest visible
// ANCESTOR through the containment hierarchy:
//   - exactly one level away → a direct labeled containment edge
//   - more than one level     → an "extend" node hiding the in-between nodes,
//                               which double-click reveals.

export interface ExtendSpec {
  id: string
  anchorId: string
  targetId: string
  hiddenIds: string[]
}

export interface ConnectorEdge {
  id: string
  source: string
  target: string
  label: string
}

export interface Connectors {
  extendNodes: ExtendSpec[]
  edges: ConnectorEdge[]
}

function containmentLabel(parent: GraphNode, child: GraphNode): string {
  if (parent.type === 'package') {
    const kind = child.type === 'class' ? 'class' : 'module'
    return `contains the ${child.name} ${kind}`
  }
  if (child.type === 'function') return `defines ${child.name}()`
  return `contains ${child.name}`
}

export function computeConnectors(
  index: GraphIndex,
  visibleIds: Set<string>,
  pinnedIds: string[],
): Connectors {
  const extendNodes: ExtendSpec[] = []
  const edges: ConnectorEdge[] = []
  const seen = new Set<string>()

  for (const pid of pinnedIds) {
    const target = index.node(pid)
    if (!target) continue

    // chain = [root ancestor, …, parent, pid]
    const chain = [...index.ancestry(pid), pid]

    // nearest ancestor (closest to pid) that is currently rendered
    let anchorIdx = -1
    for (let i = chain.length - 2; i >= 0; i--) {
      if (visibleIds.has(chain[i])) {
        anchorIdx = i
        break
      }
    }
    if (anchorIdx === -1) continue // no visible ancestor → leave it floating

    const anchorId = chain[anchorIdx]
    const between = chain.slice(anchorIdx + 1, chain.length - 1)

    if (between.length === 0) {
      // one level away → direct containment edge
      const id = `cont_${anchorId}__${pid}`
      if (!seen.has(id)) {
        seen.add(id)
        edges.push({
          id,
          source: anchorId,
          target: pid,
          label: containmentLabel(index.node(anchorId)!, target),
        })
      }
    } else {
      // multi-level → an "extend" node hiding the in-between nodes
      const extId = `ext_${anchorId}__${pid}`
      extendNodes.push({ id: extId, anchorId, targetId: pid, hiddenIds: between })
      edges.push({ id: `cont_${anchorId}__${extId}`, source: anchorId, target: extId, label: '' })
      edges.push({ id: `cont_${extId}__${pid}`, source: extId, target: pid, label: '' })
    }
  }

  return { extendNodes, edges }
}
