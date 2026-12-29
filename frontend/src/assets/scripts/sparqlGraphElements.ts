import type { ElementDefinition } from 'cytoscape';

// Turns a SPARQL-JSON results document's bindings into a cytoscape
// elements array, for the SparqlEditor "Graph" tab. Two shapes are
// recognized, in order:
//
// 1. Triple mode: the result has a subject/predicate/object column (under
//    any of the common aliases below), such as a plain `SELECT ?s ?p ?o
//    WHERE {...}`, a CONSTRUCT, or AgroLD's own `SELECT * WHERE { GRAPH
//    ?graph { ?subject ?property ?object } }` convention (the extra
//    `?graph` column is simply ignored). Each row is one edge:
//    subject --predicate--> object.
// 2. Star fallback: the result isn't triple-shaped but has >= 2 columns,
//    e.g. `SELECT ?graph ?species ?tripleCount` or `SELECT ?Id ?Name
//    ?Species (?other AS ?URI)`. One column (the first holding URI values,
//    else the first column) anchors the row; every other bound cell in
//    that row becomes a node connected to the anchor, labelled by its own
//    variable name. This is what most of the app's own example queries
//    (querypatterns.ts) actually return -- they report facts about one
//    resource per row, not literal subject/predicate/object triples.
//
// A result with 0 or 1 column can never form an edge and has no graph view.
export interface SparqlBindingValue {
  type?: string;
  value?: string;
}
export type SparqlBindingRow = Record<string, SparqlBindingValue>;

export interface TripleGraphResult {
  elements: ElementDefinition[];
  mode: 'triple' | 'star';
  totalEdges: number;
  shownEdges: number;
  truncated: boolean;
}

export const DEFAULT_MAX_GRAPH_NODES = 500;

const SUBJECT_ALIASES = ['s', 'subject'];
const PREDICATE_ALIASES = ['p', 'predicate', 'property'];
const OBJECT_ALIASES = ['o', 'object'];

interface TripleVarKeys {
  sKey: string;
  pKey: string;
  oKey: string;
}

function findAlias(vars: string[], aliases: string[]): string | undefined {
  const lower = vars.map((v) => v.toLowerCase());
  for (const alias of aliases) {
    const idx = lower.indexOf(alias);
    if (idx !== -1) return vars[idx];
  }
  return undefined;
}

function resolveTripleVars(vars: string[]): TripleVarKeys | null {
  const sKey = findAlias(vars, SUBJECT_ALIASES);
  const pKey = findAlias(vars, PREDICATE_ALIASES);
  const oKey = findAlias(vars, OBJECT_ALIASES);
  if (!sKey || !pKey || !oKey) return null;
  return { sKey, pKey, oKey };
}

/** True when a result can be shown as a graph at all: see the module
 * comment above for the triple/star distinction. */
export function isGraphAvailable(vars: string[] | undefined): boolean {
  if (!vars) return false;
  return resolveTripleVars(vars) !== null || vars.length >= 2;
}

function isUriType(value: SparqlBindingValue | undefined): boolean {
  return value?.type === 'uri';
}

// Anything that isn't a URI or a blank node is a literal (plain, typed, or
// language-tagged) -- confirmed live against sparql.southgreen.fr that a
// numeric literal (e.g. a COUNT(*) result) comes back as
// {"type":"literal","datatype":"...integer",...}, not "typed-literal".
function isLiteralType(value: SparqlBindingValue | undefined): boolean {
  const t = value?.type;
  return !!t && t !== 'uri' && t !== 'bnode';
}

function shortLabel(value: string, isUri: boolean, maxLength = 40): string {
  let text = value;
  if (isUri) {
    const trimmed = value.replace(/[/#]+$/, '');
    const cutAt = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('#'));
    text = cutAt >= 0 ? trimmed.slice(cutAt + 1) : trimmed;
  }
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}\u2026` : text;
}

function findAnchorKey(vars: string[], bindings: SparqlBindingRow[]): string {
  for (const v of vars) {
    if (bindings.some((row) => isUriType(row[v]))) return v;
  }
  return vars[0];
}

interface NodeAcc {
  label: string;
  isLiteral: boolean;
}

function toElements(nodes: Map<string, NodeAcc>, edges: ElementDefinition[]): ElementDefinition[] {
  return [
    ...Array.from(nodes.entries()).map(([id, n]) => ({
      group: 'nodes' as const,
      data: { id, label: n.label, fullValue: id, isLiteral: n.isLiteral }
    })),
    ...edges
  ];
}

/**
 * Builds a graph from s/p/o-shaped bindings, capped at `maxNodes` distinct
 * nodes: a triple whose subject/object would push the node count past the
 * cap is skipped, but later triples that only reference already-included
 * nodes are still added -- maximizing shown edges rather than just slicing
 * the first N binding rows.
 */
function buildTripleGraph(bindings: SparqlBindingRow[], keys: TripleVarKeys, maxNodes: number): TripleGraphResult {
  const nodes = new Map<string, NodeAcc>();
  const edges: ElementDefinition[] = [];
  let shown = 0;

  bindings.forEach((row, index) => {
    const sVal = row[keys.sKey];
    const pVal = row[keys.pKey];
    const oVal = row[keys.oKey];
    const s = sVal?.value;
    const p = pVal?.value;
    const o = oVal?.value;
    if (!s || !p || !o) return;

    const needsNewS = !nodes.has(s);
    const needsNewO = !nodes.has(o);
    const newNodeCount = (needsNewS ? 1 : 0) + (needsNewO ? 1 : 0);
    if (nodes.size + newNodeCount > maxNodes) return;

    if (needsNewS) nodes.set(s, { label: shortLabel(s, isUriType(sVal)), isLiteral: isLiteralType(sVal) });
    if (needsNewO) nodes.set(o, { label: shortLabel(o, isUriType(oVal)), isLiteral: isLiteralType(oVal) });

    edges.push({ group: 'edges', data: { id: `e${index}`, source: s, target: o, label: shortLabel(p, isUriType(pVal)) } });
    shown++;
  });

  return { elements: toElements(nodes, edges), mode: 'triple', totalEdges: bindings.length, shownEdges: shown, truncated: shown < bindings.length };
}

// Separator for the synthetic id scoping a literal "other" cell to its row's
// anchor and column -- otherwise two unrelated rows sharing the same literal
// value (e.g. the same triple count for two different species) would
// wrongly collapse onto a single shared node. A URI cell doesn't need this:
// it already identifies one real resource, so repeats across rows correctly
// collapse onto the same node, same as in triple mode.
const LITERAL_NODE_SCOPE = '\u241F';

/**
 * Fallback for a result that isn't triple-shaped but has >= 2 columns: see
 * the module comment above. Capped the same way as buildTripleGraph.
 */
function buildStarGraph(bindings: SparqlBindingRow[], vars: string[], maxNodes: number): TripleGraphResult {
  const anchorKey = findAnchorKey(vars, bindings);
  const otherKeys = vars.filter((v) => v !== anchorKey);
  const nodes = new Map<string, NodeAcc>();
  const edges: ElementDefinition[] = [];
  let shown = 0;
  let total = 0;
  let edgeId = 0;

  bindings.forEach((row) => {
    const anchorVal = row[anchorKey];
    const anchor = anchorVal?.value;
    if (!anchor) return;

    otherKeys.forEach((key) => {
      const cell = row[key];
      if (!cell?.value) return;
      total++;

      const cellIsUri = isUriType(cell);
      const targetId = cellIsUri ? cell.value : `${anchor}${LITERAL_NODE_SCOPE}${key}${LITERAL_NODE_SCOPE}${cell.value}`;
      const needsNewAnchor = !nodes.has(anchor);
      const needsNewTarget = !nodes.has(targetId);
      const newNodeCount = (needsNewAnchor ? 1 : 0) + (needsNewTarget ? 1 : 0);
      if (nodes.size + newNodeCount > maxNodes) return;

      if (needsNewAnchor) nodes.set(anchor, { label: shortLabel(anchor, isUriType(anchorVal)), isLiteral: isLiteralType(anchorVal) });
      if (needsNewTarget) nodes.set(targetId, { label: shortLabel(cell.value, cellIsUri), isLiteral: isLiteralType(cell) });

      edges.push({ group: 'edges', data: { id: `e${edgeId++}`, source: anchor, target: targetId, label: key } });
      shown++;
    });
  });

  return { elements: toElements(nodes, edges), mode: 'star', totalEdges: total, shownEdges: shown, truncated: shown < total };
}

/** Builds the graph for whichever shape `isGraphAvailable` detected, or
 * returns null if neither applies (caller should have checked first). */
export function graphElementsFromBindings(
  vars: string[] | undefined,
  bindings: SparqlBindingRow[],
  maxNodes = DEFAULT_MAX_GRAPH_NODES
): TripleGraphResult | null {
  if (!vars) return null;
  const tripleKeys = resolveTripleVars(vars);
  if (tripleKeys) return buildTripleGraph(bindings, tripleKeys, maxNodes);
  if (vars.length >= 2) return buildStarGraph(bindings, vars, maxNodes);
  return null;
}
