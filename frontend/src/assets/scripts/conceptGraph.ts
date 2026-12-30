import cytoscape, { type Core, type ElementDefinition, type Stylesheet } from 'cytoscape';
import { DEFAULT_MAX_GRAPH_NODES } from './sparqlGraphElements';

// Renders the concept/relation graph Advanced Search's "View as graph" tab
// (and, once wired, the SPARQL Editor's "Graph" tab) build from AgroLD
// entity descriptions. Replaces the legacy KnetMaps.js + jQuery render
// (CLAUDE.md point 13/15): the node/edge JSON knetmaps_adaptator.js already
// produces is cytoscape-native ({group, data}), only the per-concept-type
// styling needed porting from its _conceptStyles -> cytoscape's own
// data(...)-mapped style syntax, ported 1:1 below.
const CONCEPT_STYLESHEET: Stylesheet[] = [
  {
    selector: 'node',
    style: {
      label: 'data(displayValue)',
      'text-wrap': 'wrap',
      'font-size': 8,
      'text-valign': 'bottom',
      'text-margin-y': 4,
      shape: 'data(conceptShape)',
      width: 'data(conceptSize)',
      height: 'data(conceptSize)',
      'background-color': 'data(conceptColor)',
      'border-color': 'data(conceptBorderColor)',
      'border-width': 'data(conceptBorderWidth)',
      'border-style': 'data(conceptBorderStyle)'
    }
  },
  {
    selector: 'edge',
    style: {
      label: 'data(label)',
      'font-size': 7,
      'curve-style': 'bezier',
      width: 'data(relationSize)',
      'line-color': 'data(relationColor)',
      'target-arrow-shape': 'triangle',
      'target-arrow-color': 'data(relationColor)'
    }
  },
  {
    selector: ':selected',
    style: {
      'border-width': 4,
      'border-color': '#CCCC33'
    }
  }
];

// Generic triple-graph styling for the SparqlEditor "Graph" tab: plain
// SPARQL results carry no AgroLD concept-type styling (conceptShape/
// conceptColor/...), so URIs and literals are told apart with a simple
// shape/color distinction instead.
const TRIPLE_STYLESHEET: Stylesheet[] = [
  {
    selector: 'node',
    style: {
      label: 'data(label)',
      'text-wrap': 'wrap',
      'text-max-width': '80px',
      'font-size': 8,
      'text-valign': 'bottom',
      'text-margin-y': 4,
      shape: 'ellipse',
      width: 18,
      height: 18,
      'background-color': '#6c8ebf',
      'border-color': '#333',
      'border-width': 1
    }
  },
  {
    selector: 'node[?isLiteral]',
    style: {
      shape: 'rectangle',
      'background-color': '#d4a017'
    }
  },
  {
    selector: 'edge',
    style: {
      label: 'data(label)',
      'font-size': 7,
      'curve-style': 'bezier',
      width: 1,
      'line-color': '#999',
      'target-arrow-shape': 'triangle',
      'target-arrow-color': '#999'
    }
  },
  {
    selector: ':selected',
    style: {
      'border-width': 4,
      'border-color': '#CCCC33'
    }
  }
];

const instances = new Map<string, Core>();

// knetmaps_adaptator.js's Attribute(attrname, value) pairs, as carried on a
// concept node's data().attributes. Bookkeeping entries processDescribe
// adds for every concept (not real literal properties of the described
// entity) are left out of the table.
interface ConceptAttribute {
  attrname: string;
  value: string;
}
const NON_LITERAL_ATTRIBUTE_NAMES = new Set(['visible', 'flagged', 'IRI']);

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toPlainElements(elements: ElementDefinition[]) {
  return elements.map((e) => ({ group: (e as any).group, data: { ...(e as any).data } }));
}

/**
 * Mounts a fresh cytoscape instance in the element matched by
 * `containerSelector`, replacing any previous graph mounted there by
 * this module. `elements` is copied into plain {group, data} objects
 * before use -- cytoscape accepts class instances fine at construction
 * time, but `cy.add()` on an already-created empty instance silently
 * adds nothing for them (no error); passing plain objects at
 * construction time avoids that and avoids holding a live reference
 * into a caller's own state.
 *
 * Builds a two-column layout: the cytoscape canvas plus a persistent side
 * panel (`.concept-graph-panel`) that `onTap` fills in -- replaces the
 * previous floating, non-interactive overlay, which couldn't host a
 * scrollable table or a clickable button.
 *
 * Canvas and panel are wrapped in their own flex row (`.concept-graph-row`)
 * instead of making `containerSelector`'s element itself a flex container:
 * for Advanced Search's "View as graph" tab, that element (`#graphViewResult`)
 * also receives a relation-filter checkbox bar, `.prepend()`-ed into it
 * separately by legacy code (lib.js:renderGraphRelationFilter) right after
 * this renders -- making the element flex would turn that bar into a third
 * flex item competing for horizontal space with the canvas, squeezing it
 * down to a sliver next to the panel instead of leaving it stacked above.
 */
function mountGraph(
  containerSelector: string,
  elements: ElementDefinition[],
  style: Stylesheet[],
  onTap: (cy: Core, panel: HTMLElement) => void
): Core | undefined {
  const root = document.querySelector<HTMLElement>(containerSelector);
  if (!root) return undefined;

  instances.get(containerSelector)?.destroy();
  root.innerHTML = '';
  const row = document.createElement('div');
  row.className = 'concept-graph-row';
  const canvas = document.createElement('div');
  canvas.className = 'concept-graph-canvas';
  const panel = document.createElement('div');
  panel.className = 'concept-graph-panel';
  panel.innerHTML = '<p class="concept-graph-panel-hint">Cliquez sur un nœud ou une relation pour en voir le détail.</p>';
  row.appendChild(canvas);
  row.appendChild(panel);
  root.appendChild(row);

  const cy = cytoscape({
    container: canvas,
    elements: toPlainElements(elements),
    style,
    layout: { name: 'cose', animate: false }
  });
  instances.set(containerSelector, cy);

  // Cytoscape sizes its canvas once at construction and never re-reads the
  // container on its own: now that the canvas shares its row with a fixed-
  // width side panel, any later resize of #graphViewResult (a responsive
  // Bootstrap container, so this includes an ordinary window resize) left
  // the already-rendered graph at its old, wider canvas size -- visually
  // sliding under the panel instead of shrinking to fit next to it.
  // cy.resize() alone (not cy.fit(), which would also re-pan/re-zoom) just
  // corrects the drawing surface to the container's current size.
  const resizeObserver = new ResizeObserver(() => cy.resize());
  resizeObserver.observe(canvas);
  cy.on('destroy', () => resizeObserver.disconnect());

  onTap(cy, panel);
  return cy;
}

function conceptPanelHtml(data: Record<string, any>, alreadyExpanded: boolean): string {
  const attributes: ConceptAttribute[] = Array.isArray(data.attributes) ? data.attributes : [];
  const literalRows = attributes.filter((a) => !NON_LITERAL_ATTRIBUTE_NAMES.has(a.attrname));
  const rowsHtml = literalRows.length
    ? literalRows.map((a) => `<tr><td>${escapeHtml(a.attrname)}</td><td>${escapeHtml(a.value)}</td></tr>`).join('')
    : '<tr><td colspan="2"><em>Aucune valeur littérale</em></td></tr>';

  const expandHtml = alreadyExpanded
    ? '<p class="concept-graph-expand-state">Entités connectées déjà chargées.</p>'
    : '<button type="button" class="concept-graph-expand-btn">Étendre les entités connectées</button>';

  return (
    `<h4>${escapeHtml(data.displayValue)}</h4>` +
    `<p><b>Type :</b> ${escapeHtml(data.conceptType)}</p>` +
    `<table class="concept-graph-attr-table"><tbody>${rowsHtml}</tbody></table>` +
    expandHtml
  );
}

/**
 * Renders `elements` (the {group, data} array knetmaps_adaptator.js's
 * updateNetwork() already builds) into the element matched by
 * `containerSelector`, replacing any previous graph in it.
 */
export function renderConceptGraph(containerSelector: string, elements: ElementDefinition[]): void {
  mountGraph(containerSelector, elements, CONCEPT_STYLESHEET, (cy, panel) => {
    cy.on('tap', 'node', (evt) => {
      renderConceptNodePanel(containerSelector, evt.target.id(), panel);
    });
    cy.on('tap', 'edge', (evt) => {
      const d = evt.target.data();
      panel.innerHTML = `<p><b>Relation :</b> ${escapeHtml(d.label)}</p>`;
    });
  });
}

// knetmaps_adaptator.js's single global instance (a classic script loaded
// by AdvancedSearch.vue's addPlugin() chain, not an ESM import): read
// lazily, at tap/expand time, rather than imported, since this module has
// no build-time dependency on that legacy bridge.
function adaptator(): any {
  return (window as any).KNETMAPS_ADAPTATOR;
}

function renderConceptNodePanel(containerSelector: string, nodeId: string, panel: HTMLElement): void {
  const cy = instances.get(containerSelector);
  const node = cy?.getElementById(nodeId);
  if (!node || node.empty()) return;
  const data = node.data();
  const alreadyExpanded = Boolean(adaptator()?.completeConceptURIs?.[data.iri]);
  panel.innerHTML = conceptPanelHtml(data, alreadyExpanded);

  const expandBtn = panel.querySelector<HTMLButtonElement>('.concept-graph-expand-btn');
  expandBtn?.addEventListener('click', () => {
    expandBtn.disabled = true;
    expandBtn.textContent = 'Extension en cours…';
    const result = adaptator()?.expandConcept(data.iri);
    result?.done((delta: { newElements: ElementDefinition[]; updatedNode: ElementDefinition | null }) => {
      applyExpansion(containerSelector, data.iri, delta);
      renderConceptNodePanel(containerSelector, nodeId, panel);
    });
  });
}

/**
 * Merges an expand's delta into the already-mounted cytoscape instance:
 * refreshes the expanded node's own data (its literal properties, now
 * fetched) and adds any newly discovered neighbors near it, without
 * touching the position of any node already on screen. Capped at
 * DEFAULT_MAX_GRAPH_NODES, same convention as the SparqlEditor Graph tab.
 */
function applyExpansion(
  containerSelector: string,
  expandedIri: string,
  delta: { newElements: ElementDefinition[]; updatedNode: ElementDefinition | null }
): void {
  const cy = instances.get(containerSelector);
  if (!cy) return;

  if (delta.updatedNode) {
    const nodeId = (delta.updatedNode as any).data.id;
    cy.getElementById(nodeId).data((delta.updatedNode as any).data);
  }

  const newNodeCount = delta.newElements.filter((e) => (e as any).group === 'nodes').length;
  if (newNodeCount === 0) return;
  if (cy.nodes().length + newNodeCount > DEFAULT_MAX_GRAPH_NODES) {
    return;
  }

  const anchorId = (adaptator()?.mapConceptURI2Id ?? {})[expandedIri] ?? '';
  const anchor = cy.getElementById(anchorId);
  const anchorPos = anchor && !anchor.empty() ? anchor.position() : { x: 0, y: 0 };

  const added = cy.add(toPlainElements(delta.newElements));
  const newNodes = added.nodes();
  newNodes.forEach((n) => {
    n.position({
      x: anchorPos.x + (Math.random() - 0.5) * 60,
      y: anchorPos.y + (Math.random() - 0.5) * 60
    });
  });
  if (newNodes.length) {
    newNodes.layout({ name: 'cose', animate: false, randomize: false, fit: false } as any).run();
  }
}

/**
 * Renders a generic s/p/o triple graph (SparqlEditor's "Graph" tab, see
 * sparqlGraphElements.ts for how `elements` is built from SPARQL-JSON
 * bindings) into the element matched by `containerSelector`.
 */
export function renderTripleGraph(containerSelector: string, elements: ElementDefinition[]): void {
  mountGraph(containerSelector, elements, TRIPLE_STYLESHEET, (cy, panel) => {
    cy.on('tap', 'node', (evt) => {
      const d = evt.target.data();
      panel.innerHTML = `<p><b>${d.isLiteral ? 'Literal' : 'Resource'} :</b> ${escapeHtml(d.fullValue)}</p>`;
    });
    cy.on('tap', 'edge', (evt) => {
      const d = evt.target.data();
      panel.innerHTML = `<p><b>Predicate :</b> ${escapeHtml(d.label)}</p>`;
    });
  });
}

declare global {
  interface Window {
    renderConceptGraph?: typeof renderConceptGraph;
  }
}
