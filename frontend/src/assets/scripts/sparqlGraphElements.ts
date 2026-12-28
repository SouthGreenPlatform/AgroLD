import type { ElementDefinition } from 'cytoscape';

// Turns a SPARQL-JSON results document's bindings into a cytoscape
// elements array, for any query shaped as (or CONSTRUCTing) triples --
// the SparqlEditor "Graph" tab detects this by the result having exactly
// the s/p/o variables (any order), which a plain `SELECT ?s ?p ?o WHERE
// {...}` or a CONSTRUCT both produce through the existing /api/sparql/
// proxy (Virtuoso returns a CONSTRUCT's SPARQL-JSON in the same
// {head:{vars},results:{bindings}} shape as a SELECT -- confirmed live,
// no backend change needed).
export interface SparqlBindingValue {
  type?: string;
  value?: string;
}
export type SparqlBindingRow = Record<string, SparqlBindingValue>;

export interface TripleGraphResult {
  elements: ElementDefinition[];
  totalTriples: number;
  shownTriples: number;
  truncated: boolean;
}

export const DEFAULT_MAX_GRAPH_NODES = 500;

const TRIPLE_VARS = ['s', 'p', 'o'];

/** True when a SPARQL-JSON result's variables are exactly s/p/o (any order, any case). */
export function isTripleShaped(vars: string[] | undefined): boolean {
  if (!vars || vars.length !== 3) return false;
  const lower = vars.map((v) => v.toLowerCase()).sort();
  return lower.join(',') === TRIPLE_VARS.slice().sort().join(',');
}

function shortLabel(value: string, maxLength = 40): string {
  const trimmed = value.replace(/[/#]+$/, '');
  const cutAt = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('#'));
  const tail = cutAt >= 0 ? trimmed.slice(cutAt + 1) : trimmed;
  return tail.length > maxLength ? `${tail.slice(0, maxLength - 1)}\u2026` : tail;
}

/**
 * Builds cytoscape elements from s/p/o bindings, capped at `maxNodes`
 * distinct nodes: a triple whose subject/object would push the node
 * count past the cap is skipped, but later triples that only reference
 * already-included nodes are still added -- maximizing shown edges
 * rather than just slicing the first N binding rows.
 */
export function tripleBindingsToElements(bindings: SparqlBindingRow[], maxNodes = DEFAULT_MAX_GRAPH_NODES): TripleGraphResult {
  const nodes = new Map<string, { label: string; isLiteral: boolean }>();
  const edges: ElementDefinition[] = [];
  let shown = 0;

  bindings.forEach((row, index) => {
    const s = row.s?.value;
    const p = row.p?.value;
    const o = row.o?.value;
    if (!s || !p || !o) return;

    const needsNewS = !nodes.has(s);
    const needsNewO = !nodes.has(o);
    const newNodeCount = (needsNewS ? 1 : 0) + (needsNewO ? 1 : 0);
    if (nodes.size + newNodeCount > maxNodes) return;

    if (needsNewS) nodes.set(s, { label: shortLabel(s), isLiteral: false });
    if (needsNewO) nodes.set(o, { label: shortLabel(o), isLiteral: row.o?.type === 'literal' });

    edges.push({ group: 'edges', data: { id: `e${index}`, source: s, target: o, label: shortLabel(p) } });
    shown++;
  });

  const elements: ElementDefinition[] = [
    ...Array.from(nodes.entries()).map(([id, n]) => ({ group: 'nodes' as const, data: { id, label: n.label, fullValue: id, isLiteral: n.isLiteral } })),
    ...edges
  ];

  return { elements, totalTriples: bindings.length, shownTriples: shown, truncated: shown < bindings.length };
}
