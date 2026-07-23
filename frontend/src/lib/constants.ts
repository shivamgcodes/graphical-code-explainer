import type { GraphLevel } from '@/types/graph'

// Rendered card dimensions per level. The layout engine and the node
// components must agree on these so positions line up exactly.
export const NODE_SIZE: Record<GraphLevel, { width: number; height: number }> = {
  0: { width: 344, height: 164 }, // package — large
  1: { width: 364, height: 146 }, // module / class — medium
  2: { width: 400, height: 116 }, // function — compact but wide (signature)
  3: { width: 400, height: 116 }, // method — same card as function
}

// Camera animation duration for drill-in / zoom-out, in ms (UX.md: ~300ms).
export const CAMERA_MS = 320

// Per-level card corner radius and hover/selected glow blur (design system).
export const NODE_RADIUS: Record<GraphLevel, number> = { 0: 14, 1: 12, 2: 10, 3: 10 }
export const GLOW_BLUR: Record<GraphLevel, number> = { 0: 24, 1: 20, 2: 16, 3: 16 }

// "Extend" placeholder node (collapsed hierarchy gap between pinned + anchor).
export const EXTEND_SIZE = { width: 104, height: 36 }

// Class container (flow view): a class renders as a translucent box with its
// flow-relevant methods stacked inside. Geometry here must match both the
// container component and containerView's ELK sizing math.
export const CONTAINER = { headerH: 44, padX: 16, padBottom: 14, gap: 12, radius: 14 }
export const METHOD_CARD = { width: 280, height: 74 }
export const CONTAINER_W = METHOD_CARD.width + 2 * CONTAINER.padX // 312
export const containerRowY = (i: number) => CONTAINER.headerH + i * (METHOD_CARD.height + CONTAINER.gap)
export const containerHeight = (k: number) =>
  CONTAINER.headerH + k * METHOD_CARD.height + Math.max(0, k - 1) * CONTAINER.gap + CONTAINER.padBottom

// React Flow fitView padding so cards never kiss the viewport edge.
export const FIT_PADDING = 0.22

// Cap fitView zoom: levels with 2-3 cards should not blow up to max zoom.
export const FIT_MAX_ZOOM = 1.05
