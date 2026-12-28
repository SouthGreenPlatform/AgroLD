import cytoscape, { type Core, type ElementDefinition, type Stylesheet } from 'cytoscape';

// Renders the concept/relation graph Advanced Search's "View as graph" tab
// (and, once wired, the SPARQL Editor's "Graph" tab) build from AgroLD
// entity descriptions. Replaces the legacy KnetMaps.js + jQuery render
// (CLAUDE.md point 13/15): the node/edge JSON knetmaps_adaptator.js already
// produces is cytoscape-native ({group, data}), only the per-concept-type
// styling needed porting from its _conceptStyles -> cytoscape's own
// data(...)-mapped style syntax, ported 1:1 below.
const STYLESHEET: Stylesheet[] = [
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

let currentInstance: Core | null = null;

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
 * Renders `elements` (the {group, data} array knetmaps_adaptator.js's
 * updateNetwork() already builds) into the element matched by
 * `containerSelector`, replacing any previous graph in it.
 */
export function renderConceptGraph(containerSelector: string, elements: ElementDefinition[]): void {
  const root = document.querySelector<HTMLElement>(containerSelector);
  if (!root) return;

  currentInstance?.destroy();
  root.innerHTML = '';
  const canvas = document.createElement('div');
  canvas.className = 'concept-graph-canvas';
  root.appendChild(canvas);

  // knetmaps_adaptator.js's Node/Edge/NodeData/EdgeData are custom
  // constructor-function instances, not plain objects. Handing them to
  // cytoscape() as elements works; handing the exact same objects to
  // cy.add() after an empty cytoscape() does not (0 nodes/edges added,
  // no error) -- copied here into plain {group, data} objects, which
  // also avoids holding a live reference into the legacy script's state.
  const plainElements = elements.map((e) => ({ group: (e as any).group, data: { ...(e as any).data } }));
  const cy = cytoscape({
    container: canvas,
    elements: plainElements,
    style: STYLESHEET,
    layout: { name: 'cose', animate: false }
  });
  currentInstance = cy;

  cy.on('tap', 'node', (evt) => {
    const d = evt.target.data();
    showInfoPanel(root, `<b>Concept:</b> ${d.displayValue}<br><b>Type:</b> ${d.conceptType}`);
  });
  cy.on('tap', 'edge', (evt) => {
    const d = evt.target.data();
    showInfoPanel(root, `<b>Relation:</b> ${d.label}`);
  });
}

declare global {
  interface Window {
    renderConceptGraph?: typeof renderConceptGraph;
  }
}
