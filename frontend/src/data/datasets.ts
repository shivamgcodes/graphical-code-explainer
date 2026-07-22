import type { CodeGraph } from '@/types/graph'
import { sampleGraph } from './sampleGraph'
import { frontendGraph } from './frontendGraph'
import toyrepoJson from './toyrepoGraph.json'
import novapilotJson from './novapilotGraph.json'

// The graphs the UI can render. `toyrepo` is REAL extracted data — produced by
// backend/mapper.py from a scip-python index (see scip-playground/). The other
// two are hand-written mocks; a fetched `GET /api/graph` response slots in the
// same way.
export type DatasetKey = 'nanoformer' | 'frontend' | 'toyrepo' | 'novapilot'

export const DATASETS: Record<DatasetKey, { label: string; graph: CodeGraph }> = {
  nanoformer: { label: 'nanoformer · demo', graph: sampleGraph },
  frontend: { label: 'this frontend', graph: frontendGraph },
  toyrepo: { label: 'toyrepo · scip', graph: toyrepoJson as CodeGraph },
  novapilot: { label: 'novapilot · scip', graph: novapilotJson as CodeGraph },
}
