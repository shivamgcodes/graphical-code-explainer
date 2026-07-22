// The graph data model. Mirrors backend/BACKEND.md exactly — this is the shape
// the FastAPI backend will emit at GET /api/graph, and the shape the sample
// data conforms to today. Keep this file in sync with the backend contract.

export type NodeType = 'package' | 'module' | 'class' | 'function'

/** 0 = packages, 1 = files, 2 = classes & top-level functions, 3 = methods.
 * Branches may be sparse (a file at the repo root sits at level 0; its
 * functions at level 1) — `type` is the semantic kind, `level` the zoom depth. */
export type GraphLevel = 0 | 1 | 2 | 3

export type EdgeRelation = 'calls' | 'imports' | 'instantiates' | 'inherits'

/** EXTRACTED = certain (static analysis). INFERRED = LLM-deduced, may be imprecise. */
export type EdgeConfidence = 'EXTRACTED' | 'INFERRED'

export interface GraphNode {
  /** Globally unique, dot-separated path from package to symbol. */
  id: string
  /** Just the symbol name, for display. */
  name: string
  type: NodeType
  level: GraphLevel
  /** id of the containing node one level up, or null for top-level packages. */
  parent: string | null
  /** Top-level package key — used for consistent color assignment across levels. */
  package_color: string
  /** LLM-generated, 1–3 sentences: what it does and why it exists. */
  description: string
  /**
   * LLM-generated walkthrough of HOW the code works — the implementation
   * narrative, paragraph(s) separated by blank lines. Complements
   * `description` (what/why) with the how. Functions/methods primarily;
   * optional so structural nodes and pre-LLM graphs omit it.
   */
  code_explanation?: string
  source_file: string
  source_line_start: number
  source_line_end: number
  /** Full source text of the symbol. */
  source_code: string
  /** For functions and methods only. */
  signature?: string
  /** Child node ids (empty for leaf nodes). */
  children: string[]
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  relation: EdgeRelation
  /** Which zoom level this edge belongs to. */
  level: GraphLevel
  /** LLM-generated, one sentence on why the connection exists + what passes. */
  label: string
  confidence: EdgeConfidence
  /** How many underlying references this edge represents (roll-ups aggregate). */
  weight?: number
  /** For `calls` edges: 1-based source lines of each call site, in file order. */
  call_sites?: number[]
}

export interface CodeGraph {
  repo: string
  generated_at: string
  nodes: GraphNode[]
  edges: GraphEdge[]
}
