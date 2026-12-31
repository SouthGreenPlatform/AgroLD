import { API_BASE_URL } from './config';

// Native TS/fetch port of knetmaps_adaptator.js's KnetmapsAdaptator (jQuery
// Deferred + window.KNETMAPS_ADAPTATOR singleton), for Advanced Search's
// "View as graph" tab (CLAUDE.md point 15 migration, step 1). Produces the
// exact same cytoscape-native {group, data} shape conceptGraph.ts already
// consumes, so conceptGraph.ts itself needs no change. Conames/coaccessions/
// evidences/elementOf from the legacy Concept class are dropped: nothing
// outside knetmaps_adaptator.js ever read them (confirmed by grep), so they
// were dead weight carried only for its own internal bookkeeping.

export interface ConceptAttribute {
  attrname: string;
  value: string;
}

interface NodeData {
  iri: string;
  id: string;
  pid: string;
  value: string;
  flagged: string;
  annotation: string;
  displayValue: string;
  conceptBorderColor: string;
  conceptType: string;
  conceptSize: string;
  conceptTextBGopacity: string;
  conceptDisplay: string;
  conceptColor: string;
  conceptBorderStyle: string;
  conceptBorderWidth: string;
  conceptShape: string;
  conceptTextBGcolor: string;
  attributes: ConceptAttribute[];
}

interface EdgeData {
  id: string;
  relationDisplay: string;
  source: string;
  target: string;
  label: string;
  relationColor: string;
  relationSize: string;
}

interface GraphNode {
  group: 'nodes';
  data: NodeData;
}
interface GraphEdge {
  group: 'edges';
  data: EdgeData;
}
export type GraphElement = GraphNode | GraphEdge;

export interface IncrementalDelta {
  newElements: GraphElement[];
  updatedNode: GraphNode | null;
}

// Duck-typed jQuery-Deferred-alike, so conceptGraph.ts's existing
// `adaptator()?.expandConcept(iri)?.done(cb)` call site needs no change.
interface DonePromise<T> {
  done(callback: (value: T) => void): void;
}

interface DescribeRow {
  graph?: string;
  property: string;
  hasValue?: string;
  isValueOf?: string;
  type?: string;
}

interface ConceptStyleDef {
  conceptBorderColor: string;
  conceptSize: string;
  conceptTextBGopacity: string;
  conceptDisplay: string;
  conceptColor: string;
  conceptBorderStyle: string;
  conceptBorderWidth: string;
  conceptShape: string;
  conceptTextBGcolor: string;
}

// Ported 1:1 from knetmaps_adaptator.js's _conceptStyles.
const CONCEPT_STYLES: Record<string, ConceptStyleDef> = {
  Gene: { conceptBorderColor: 'black', conceptSize: '22px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'lightBlue', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'triangle', conceptTextBGcolor: 'black' },
  Protein: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'red', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'ellipse', conceptTextBGcolor: 'black' },
  QTL: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'red', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'triangle', conceptTextBGcolor: 'black' },
  Chromosome: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'gray', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'ellipse', conceptTextBGcolor: 'black' },
  Pathway: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: '#06FB80', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'star', conceptTextBGcolor: 'black' },
  Reaction: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: '#ACFE37', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'star', conceptTextBGcolor: 'black' },
  CDS: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'green', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'ellipse', conceptTextBGcolor: 'black' },
  Exon: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'blue', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'rectangle', conceptTextBGcolor: 'black' },
  five_prime_UTR: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'violet', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'vee', conceptTextBGcolor: 'black' },
  mRNA: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'violet', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'rectangle', conceptTextBGcolor: 'black' },
  three_prime_UTR: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'red', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'vee', conceptTextBGcolor: 'black' },
  Taxon: { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'green', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'vee', conceptTextBGcolor: 'black' }
};

// Neither the legacy KnetmapsAdaptator nor the port above defines a style
// for an Ontology term (or any other type with no entry in CONCEPT_STYLES)
// -- the legacy code crashed outright on such a central entity (Concept's
// constructor calling conceptType.getName() on undefined). Rather than
// reproduce that crash or silently mislabel the node as "Gene" (wrong
// shape/color *and* a wrong "Type:" in the side panel), fall back to this
// neutral style while keeping the real extracted type name as conceptType.
const DEFAULT_CONCEPT_STYLE: ConceptStyleDef = { conceptBorderColor: 'black', conceptSize: '18px', conceptTextBGopacity: '0', conceptDisplay: 'element', conceptColor: 'lightgray', conceptBorderStyle: 'solid', conceptBorderWidth: '1px', conceptShape: 'ellipse', conceptTextBGcolor: 'black' };

const DEFAULT_RELATION_SIZE = '1px';
const PAGE_SIZE = 1000;

// knetmaps_adaptator.js's getIRILocalname/getIRIFullLocalname/
// getPrefixedFormOfURI, ported off the global URI.js dependency (this
// module has no classic-script dependency, unlike the legacy bridge).
function getIRILocalname(iri?: string): string | undefined {
  if (iri === undefined) return iri;
  const hashIdx = iri.indexOf('#');
  if (hashIdx !== -1) return iri.slice(hashIdx + 1);
  return iri.slice(iri.lastIndexOf('/') + 1);
}

function getIRIFullLocalname(iri?: string): string | undefined {
  if (iri === undefined) return iri;
  const hashIdx = iri.indexOf('#');
  if (hashIdx !== -1) {
    const beforeHash = iri.slice(0, hashIdx);
    return `${beforeHash.slice(beforeHash.lastIndexOf('/') + 1)}#${iri.slice(hashIdx + 1)}`;
  }
  return iri.slice(iri.lastIndexOf('/') + 1);
}

const REGISTERED_PREFIXES: Record<string, string> = {
  'http://www.w3.org/1999/02/22-rdf-syntax-ns': 'rdf',
  'http://www.w3.org/2000/01/rdf-schema': 'rdfs',
  'http://www.w3.org/2002/07/owl': 'owl',
  'http://www.southgreen.fr/agrold': 'agrold',
  'http://purl.org/dc/terms': 'dc',
  'http://purl.obolibrary.org/obo': 'obo',
  'http://purl.uniprot.org/uniprot': 'uniprot',
  'http://identifiers.org/ensembl.plant': 'ensembl.plant'
};

function isValidURI(value: unknown): value is string {
  return typeof value === 'string' && value !== '' && value.includes('/');
}

function getPrefixedFormOfURI(uriStr: string): string {
  if (!isValidURI(uriStr)) return String(uriStr);
  let dirUriStr: string;
  let localname: string;
  const hashIdx = uriStr.indexOf('#');
  if (hashIdx !== -1) {
    localname = uriStr.slice(hashIdx + 1);
    dirUriStr = uriStr.slice(0, hashIdx);
  } else {
    const slashIdx = uriStr.lastIndexOf('/');
    localname = uriStr.slice(slashIdx + 1);
    dirUriStr = uriStr.slice(0, slashIdx);
  }
  let prefix: string | undefined;
  if (dirUriStr.includes('agrold') && !dirUriStr.endsWith('agrold')) {
    prefix = `agrold:${dirUriStr.slice(dirUriStr.lastIndexOf('/') + 1)}/`;
  } else {
    const registered = REGISTERED_PREFIXES[dirUriStr];
    prefix = registered !== undefined ? `${registered}:` : undefined;
  }
  return prefix !== undefined ? prefix + localname : uriStr;
}

interface RelationStyle {
  color: string;
  size: string;
}

/**
 * One instance per described entity (mirrors knetmaps_adaptator.js's "new
 * KnetmapsAdaptator() per viewAsGraph() call" lifecycle) -- not meant to be
 * reused across different central entities.
 */
export class ConceptGraphController {
  readonly completeConceptURIs: Record<string, true> = {};
  readonly mapConceptURI2Id: Record<string, string> = {};
  availableRelationCounts: Record<string, number> = {};

  private readonly excludeRelations: string[];
  private readonly mapConceptOfType: Record<string, string> = {};
  private readonly mapRelationId2Relation: Record<string, true> = {};
  private readonly relationStyles: Record<string, RelationStyle> = {};
  private readonly entitiesUnprocessedLinks: Record<string, { property: string; hasValue: string; isValueOf: string; type: string }[]> = {};
  private readonly graphJSON: { nodes: GraphNode[]; edges: GraphEdge[] } = { nodes: [], edges: [] };
  private nextId = 0;
  private lastRenderedNodeCount = 0;
  private lastRenderedEdgeCount = 0;

  constructor(excludeRelations: string[] = []) {
    this.excludeRelations = excludeRelations;
  }

  private generateConceptId(): string {
    this.nextId += 1;
    return this.nextId.toString();
  }

  // See knetmaps_adaptator.js:extractConceptTypeName -- a linked entity's
  // ?type is a group_concat of every rdf:type it has, so this picks the
  // first candidate recognized as an AgroLD concept type rather than just
  // the last segment of the whole concatenated string.
  private extractConceptTypeName(typeURI?: string): string | undefined {
    if (!typeURI) return typeURI;
    const normalize = (name: string) => (name === 'Metabolic_Pathway' ? 'Pathway' : name);
    const candidates = typeURI.split(';').map((s) => s.trim()).filter(Boolean);
    for (const candidate of candidates) {
      const name = normalize(getIRILocalname(candidate) ?? '');
      if (name in CONCEPT_STYLES) return name;
    }
    return normalize(getIRILocalname(candidates[0] ?? typeURI) ?? typeURI);
  }

  private addConceptAndNode(conceptURI: string, ofType: string, displayValue: string, attributes: ConceptAttribute[]): void {
    if (conceptURI in this.completeConceptURIs) return;
    let id = this.mapConceptURI2Id[conceptURI];
    if (id === undefined) {
      id = this.generateConceptId();
      this.mapConceptURI2Id[conceptURI] = id;
    }
    this.mapConceptOfType[conceptURI] = ofType;
    const style = CONCEPT_STYLES[ofType] ?? DEFAULT_CONCEPT_STYLE;
    const data: NodeData = {
      iri: conceptURI,
      id,
      pid: '',
      value: displayValue,
      flagged: 'true',
      annotation: '',
      displayValue,
      conceptBorderColor: style.conceptBorderColor,
      conceptType: ofType,
      conceptSize: style.conceptSize,
      conceptTextBGopacity: style.conceptTextBGopacity,
      conceptDisplay: style.conceptDisplay,
      conceptColor: style.conceptColor,
      conceptBorderStyle: style.conceptBorderStyle,
      conceptBorderWidth: style.conceptBorderWidth,
      conceptShape: style.conceptShape,
      conceptTextBGcolor: style.conceptTextBGcolor,
      attributes
    };
    const foundAt = this.graphJSON.nodes.findIndex((n) => n.data.id === data.id);
    if (foundAt > -1) {
      // Full replace, not a per-field merge: re-describing an entity that
      // already exists as a bare linked-concept node (added by some other
      // entity's processDescribe, with empty attributes) must also refresh
      // its attributes/displayValue/style, not just a handful of fields.
      this.graphJSON.nodes[foundAt] = { group: 'nodes', data };
    } else {
      this.graphJSON.nodes.push({ group: 'nodes', data });
    }
  }

  private addEdge(data: EdgeData): void {
    const foundAt = this.graphJSON.edges.findIndex((e) => e.data.id === data.id);
    if (foundAt > -1) {
      this.graphJSON.edges[foundAt].data.label += `;${data.label}`;
    } else {
      this.graphJSON.edges.push({ group: 'edges', data });
    }
  }

  private processLink(conceptURI: string, link: { property: string; hasValue: string; isValueOf: string; type: string }): void {
    const linkURI = link.hasValue === '' ? link.isValueOf : link.hasValue;
    const sourceURI = link.hasValue === '' ? linkURI : conceptURI;
    const targetURI = link.hasValue === '' ? conceptURI : linkURI;

    const rName = getIRILocalname(link.property) ?? link.property;
    const sourceId = this.mapConceptURI2Id[sourceURI];
    const targetId = this.mapConceptURI2Id[targetURI];
    const rId = `${sourceId}-${targetId}`;
    if (rId in this.mapRelationId2Relation) return;
    this.mapRelationId2Relation[rId] = true;

    const sourceType = this.mapConceptOfType[sourceURI];
    const targetType = this.mapConceptOfType[targetURI];
    const relationTypeId = `${sourceType}-${rName}-${targetType}`;
    let style = this.relationStyles[relationTypeId];
    if (!style) {
      const sourceStyle = CONCEPT_STYLES[sourceType] ?? DEFAULT_CONCEPT_STYLE;
      style = { color: sourceStyle.conceptColor, size: DEFAULT_RELATION_SIZE };
      this.relationStyles[relationTypeId] = style;
    }

    this.addEdge({
      id: rId,
      relationDisplay: 'element',
      source: sourceId,
      target: targetId,
      label: rName,
      relationColor: style.color,
      relationSize: style.size
    });
  }

  private processDescribe(conceptURI: string, entityData: DescribeRow[]): void {
    this.entitiesUnprocessedLinks[conceptURI] = [];
    let displayValue = getIRIFullLocalname(conceptURI) ?? conceptURI;
    // A real entity often has several separate rdf:type triples (e.g. a
    // gene also typed as a GO/Ensembl glossary term, or as a more specific
    // AgroLD subtype such as Transcription_Factor) rather than one
    // group_concat'd value -- unlike a *linked* entity's single ?type row
    // (handled by extractConceptTypeName's own group_concat splitting
    // above). Collecting every "type" row's value and preferring one
    // recognized as an AgroLD concept type, instead of just the first row
    // Virtuoso happens to return, avoids picking e.g. "Transcription_Factor"
    // over "Gene" and crashing CONCEPT_STYLES[ofType] lookups downstream.
    const typeCandidates: string[] = [];
    const attributes: ConceptAttribute[] = [
      { attrname: 'visible', value: 'true' },
      { attrname: 'flagged', value: 'true' },
      { attrname: 'IRI', value: conceptURI }
    ];

    if (this.mapConceptURI2Id[conceptURI] === undefined) {
      this.mapConceptURI2Id[conceptURI] = this.generateConceptId();
    }

    for (const row of entityData) {
      // core/sparql_client.py:flatten_bindings omits an unbound SPARQL
      // variable's key entirely (the historical Java backend always
      // included it as ""); default back to "" since the rest of this
      // method's ""-means-unbound checks assume that.
      const hasValue = row.hasValue ?? '';
      const isValueOf = row.isValueOf ?? '';
      const type = this.extractConceptTypeName(row.type);
      const relationName = getIRILocalname(row.property) ?? row.property;
      if (this.excludeRelations.includes(relationName)) continue;

      switch (relationName) {
        case 'type':
          if (hasValue) typeCandidates.push(hasValue);
          break;
        case 'label':
          displayValue = hasValue;
          break;
        default:
          if (type && type in CONCEPT_STYLES) {
            this.entitiesUnprocessedLinks[conceptURI].push({ property: row.property, hasValue, isValueOf, type });
            const oURI = hasValue === '' ? isValueOf : hasValue;
            const oDisplayValue = getIRIFullLocalname(oURI) ?? oURI;
            this.addConceptAndNode(oURI, type, oDisplayValue, []);
          }
          if (isValueOf === '') {
            attributes.push({ attrname: getPrefixedFormOfURI(row.property), value: getPrefixedFormOfURI(hasValue) });
          }
      }
    }

    let conceptOfType: string | undefined;
    for (const candidate of typeCandidates) {
      const name = this.extractConceptTypeName(candidate);
      if (name && name in CONCEPT_STYLES) {
        conceptOfType = name;
        break;
      }
    }
    if (conceptOfType === undefined && typeCandidates.length) {
      // None of this entity's type rows matched a known AgroLD concept
      // type (e.g. an Ontology term, typed only as owl:Class/skos:Concept
      // upstream) -- keep the real extracted name rather than guessing;
      // addConceptAndNode/processLink fall back to a neutral style for any
      // name not in CONCEPT_STYLES, so this never crashes downstream.
      conceptOfType = this.extractConceptTypeName(typeCandidates[0]);
    }
    // An entity with no "type" row at all (e.g. describe4visualization's
    // CBD for an OBO ontology term carries no rdf:type triple) -- the
    // legacy code crashed here outright (Concept's constructor calling
    // .getName() on an undefined conceptType); labelling it "Gene" would
    // avoid the crash but assert a false biological type in the panel, so
    // use a plainly neutral placeholder instead (addConceptAndNode/
    // processLink's DEFAULT_CONCEPT_STYLE fallback covers its styling).
    this.addConceptAndNode(conceptURI, conceptOfType ?? 'Unknown', displayValue, attributes);
    for (const link of this.entitiesUnprocessedLinks[conceptURI]) {
      this.processLink(conceptURI, link);
    }
    this.completeConceptURIs[conceptURI] = true;
  }

  async fetchConceptDescription(conceptURI: string): Promise<void> {
    const url = `${API_BASE_URL}/api/describe4visualization/?pageSize=${PAGE_SIZE}&uri=${encodeURIComponent(conceptURI)}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`describe4visualization failed (${response.status}) for ${conceptURI}`);
    }
    const entityData: DescribeRow[] = await response.json();

    // Counted *before* exclusion filtering, and with the same "does this
    // row become a graph edge" condition processDescribe's default case
    // uses, so the relation-filter checkboxes can list every relation type
    // actually present -- including currently-excluded ones -- with how
    // many edges each contributes.
    const counts: Record<string, number> = {};
    for (const row of entityData) {
      const relationName = getIRILocalname(row.property) ?? row.property;
      const type = this.extractConceptTypeName(row.type);
      if (type && type in CONCEPT_STYLES) {
        counts[relationName] = (counts[relationName] ?? 0) + 1;
      }
    }
    this.availableRelationCounts = counts;

    this.processDescribe(conceptURI, entityData);
  }

  getAllElements(): GraphElement[] {
    return [...this.graphJSON.nodes, ...this.graphJSON.edges];
  }

  markRendered(): void {
    this.lastRenderedNodeCount = this.graphJSON.nodes.length;
    this.lastRenderedEdgeCount = this.graphJSON.edges.length;
  }

  getIncrementalElements(centralURI: string): IncrementalDelta {
    const newNodes = this.graphJSON.nodes.slice(this.lastRenderedNodeCount);
    const newEdges = this.graphJSON.edges.slice(this.lastRenderedEdgeCount);
    this.markRendered();
    const centralId = this.mapConceptURI2Id[centralURI];
    const updatedNode = this.graphJSON.nodes.find((n) => n.data.id === centralId) ?? null;
    return { newElements: [...newNodes, ...newEdges], updatedNode };
  }

  // Entry point for the "View as graph" tab's side panel "Expand" button
  // (conceptGraph.ts), which expects a jQuery-Deferred-shaped `.done(cb)`
  // return value -- kept duck-typed-compatible so conceptGraph.ts itself
  // needs no change.
  expandConcept(conceptURI: string): DonePromise<IncrementalDelta> {
    if (conceptURI in this.completeConceptURIs) {
      const emptyDelta: IncrementalDelta = { newElements: [], updatedNode: null };
      return { done: (cb) => cb(emptyDelta) };
    }
    const promise = this.fetchConceptDescription(conceptURI).then(() => this.getIncrementalElements(conceptURI));
    return { done: (cb) => { promise.then(cb); } };
  }
}

export function createConceptGraphController(excludeRelations: string[] = []): ConceptGraphController {
  return new ConceptGraphController(excludeRelations);
}

// Legacy-bridge label overrides for the relation-filter checkboxes, ported
// from lib.js's GRAPH_RELATION_LABELS.
export const GRAPH_RELATION_LABELS: Record<string, string> = {
  SIO_000558: 'Orthologs',
  SIO_000630: 'Paralogs',
  SIO_010078: 'Encodes',
  RO_0002211: 'Regulates',
  seeAlso: 'See also'
};
