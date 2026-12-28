import cytoscape, { type Core, type ElementDefinition, type Stylesheet } from 'cytoscape';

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

function showInfoPanel(root: HTMLElement, html: string) {
  let panel = root.querySelector<HTMLDivElement>('.concept-graph-info');
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'concept-graph-info';
    root.appendChild(panel);
  }
  panel.innerHTML = html;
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
 */
function mountGraph(containerSelector: string, elements: ElementDefinition[], style: Stylesheet[], onTap: (cy: Core, root: HTMLElement) => void): void {
  const root = document.querySelector<HTMLElement>(containerSelector);
  if (!root) return;

  instances.get(containerSelector)?.destroy();
  root.innerHTML = '';
  const canvas = document.createElement('div');
  canvas.className = 'concept-graph-canvas';
  root.appendChild(canvas);

  const plainElements = elements.map((e) => ({ group: (e as any).group, data: { ...(e as any).data } }));
  const cy = cytoscape({
    container: canvas,
    elements: plainElements,
    style,
    layout: { name: 'cose', animate: false }
  });
  instances.set(containerSelector, cy);
  onTap(cy, root);
}

/**
 * Renders `elements` (the {group, data} array knetmaps_adaptator.js's
 * updateNetwork() already builds) into the element matched by
 * `containerSelector`, replacing any previous graph in it.
 */
export function renderConceptGraph(containerSelector: string, elements: ElementDefinition[]): void {
  mountGraph(containerSelector, elements, CONCEPT_STYLESHEET, (cy, root) => {
    cy.on('tap', 'node', (evt) => {
      const d = evt.target.data();
      showInfoPanel(root, `<b>Concept:</b> ${d.displayValue}<br><b>Type:</b> ${d.conceptType}`);
    });
    cy.on('tap', 'edge', (evt) => {
      const d = evt.target.data();
      showInfoPanel(root, `<b>Relation:</b> ${d.label}`);
    });
  });
}

/**
 * Renders a generic s/p/o triple graph (SparqlEditor's "Graph" tab, see
 * sparqlGraphElements.ts for how `elements` is built from SPARQL-JSON
 * bindings) into the element matched by `containerSelector`.
 */
export function renderTripleGraph(containerSelector: string, elements: ElementDefinition[]): void {
  mountGraph(containerSelector, elements, TRIPLE_STYLESHEET, (cy, root) => {
    cy.on('tap', 'node', (evt) => {
      const d = evt.target.data();
      showInfoPanel(root, `<b>${d.isLiteral ? 'Literal' : 'Resource'}:</b> ${d.fullValue}`);
    });
    cy.on('tap', 'edge', (evt) => {
      const d = evt.target.data();
      showInfoPanel(root, `<b>Predicate:</b> ${d.label}`);
    });
  });
}

declare global {
  interface Window {
    renderConceptGraph?: typeof renderConceptGraph;
  }
}
