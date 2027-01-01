import type { FilterConfig } from '@/components/advanced-search/PaginatedResultTab.vue';
import { API_BASE_URL } from './config';

// Replaces the 5 legacy global scripts (public/scripts/advanced-search/
// gene.js, protein.js, qtl.js, pathway.js, ontology.js), deleted alongside
// this file: one declarative table instead of 5 copies of the same
// getDescription/addEvents/html/searchX shape. Every describe query and
// every endpoint path/param below is copied verbatim from those scripts,
// including two known-wrong SPARQL predicates (see CLAUDE.md) -- this is a
// like-for-like port, not a fix.

const DEFAULT_PAGE_SIZE = 30;

export interface EntityContext {
  // Derived client-side from the URI (deriveId below), not read back from
  // the describe query's own JSON response the way the legacy scripts did
  // (ModalContext.id = json.results.bindings[0].Id.value) -- that made
  // every tab depend on the describe query succeeding at all; a failed or
  // slow describe lookup left the whole modal blank. Tabs now work even
  // when the header's describe query fails.
  id: string;
  uri: string;
}

function fetchApiJSON(path: string): Promise<Record<string, unknown>[]> {
  return fetch(`${API_BASE_URL}/api${path}`, {
    // Harmless against a normal backend; required when API_BASE_URL points
    // at an ngrok tunnel (free tier), which otherwise serves an HTML
    // interstitial warning page instead of the real JSON response. Not
    // sent by the describe-query fetch (useEntityDescribe.ts) -- that one
    // goes straight to Virtuoso, where a custom header would trigger a
    // CORS preflight for no reason.
    headers: { 'ngrok-skip-browser-warning': 'true' }
  }).then((response) => {
    if (!response.ok) throw new Error(`Request failed (${response.status}): ${path}`);
    return response.json();
  });
}

function stripToLocalName(uri: string): string {
  return uri.replace(/^.*[#/]/, '');
}

export type PaginatedTabSpec = {
  kind: 'paginated';
  id: string;
  label: string;
  entityType: string;
  fetchPage: (ctx: EntityContext) => (page: number, filterValue: string) => Promise<Record<string, unknown>[]>;
  filter?: FilterConfig;
};

export type PublicationsTabSpec = {
  kind: 'publications';
  id: string;
  label: string;
  fetchPublications: (ctx: EntityContext) => () => Promise<Record<string, unknown>[]>;
};

export type TermsAssociatedTabSpec = {
  kind: 'terms-associated';
  id: string;
  label: string;
  fetchTerms: (ctx: EntityContext) => () => Promise<Record<string, unknown>[]>;
};

export type ExpressionTabSpec = {
  kind: 'expression';
  id: string;
  label: string;
};

export type SeeAlsoTabSpec = {
  kind: 'see-also';
  id: string;
  label: string;
  pageSize: number;
  fetchPage: (ctx: EntityContext) => (page: number) => Promise<Record<string, unknown>[]>;
};

export type GraphTabSpec = {
  kind: 'graph';
  id: string;
  label: string;
};

export type TabSpec =
  | PaginatedTabSpec
  | PublicationsTabSpec
  | TermsAssociatedTabSpec
  | ExpressionTabSpec
  | SeeAlsoTabSpec
  | GraphTabSpec;

export interface EntityTypeConfig {
  // Matches each describeQuery's own ?Id BIND exactly (see deriveId's own
  // comment per entity type below).
  deriveId: (uri: string) => string;
  describeQuery: (uri: string) => string;
  tabs: TabSpec[];
}

export const ENTITY_MODAL_CONFIG: Record<string, EntityTypeConfig> = {
  gene: {
    deriveId: stripToLocalName,
    describeQuery: (uri) => `PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/>
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
SELECT distinct ?Id ?Name ?Description (?entity AS ?Uri)
WHERE {
  VALUES ?entity{ <${uri}> }
  OPTIONAL{?entity agrold:description ?Description}
  OPTIONAL{?entity rdfs:label ?Name .}
  BIND(REPLACE(str(?entity), '^.*(#|/)', "") AS ?Id)
}`,
    tabs: [
      {
        kind: 'paginated', id: 'proteins', label: 'Proteins', entityType: 'protein',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/proteins/encoded-by-gene/?geneId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'orthology', label: 'Orthology', entityType: 'gene',
        fetchPage: (ctx) => (page, relation) => {
          let url = `/genes/orthologs-paralogs/?geneId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`;
          if (relation) url += `&relation=${encodeURIComponent(relation)}`;
          return fetchApiJSON(url);
        },
        filter: {
          kind: 'select', label: 'Relation',
          options: [{ value: '', label: 'All' }, { value: 'ortholog', label: 'Ortholog' }, { value: 'paralog', label: 'Paralog' }]
        }
      },
      {
        kind: 'paginated', id: 'regulators', label: 'Regulators', entityType: 'gene',
        fetchPage: (ctx) => (page, direction) => {
          let url = `/genes/regulators/?geneId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`;
          if (direction) url += `&direction=${encodeURIComponent(direction)}`;
          return fetchApiJSON(url);
        },
        filter: {
          kind: 'select', label: 'Show',
          options: [{ value: '', label: 'All' }, { value: 'regulated_by', label: 'Regulators' }, { value: 'regulates', label: 'Regulated genes' }]
        }
      },
      {
        kind: 'publications', id: 'publications', label: 'Publications',
        fetchPublications: (ctx) => () => fetchApiJSON(`/genes/publications/?geneId=${encodeURIComponent(ctx.id)}&pageSize=500&page=0`)
      },
      {
        kind: 'terms-associated', id: 'terms', label: 'Terms associated',
        fetchTerms: (ctx) => () => fetchApiJSON(`/ontologies/terms/associated-with-gene/?geneId=${encodeURIComponent(ctx.id)}`)
      },
      { kind: 'graph', id: 'graph', label: 'View as graph' },
      { kind: 'expression', id: 'expression', label: 'Expression' },
      {
        kind: 'see-also', id: 'see-also', label: 'See also', pageSize: DEFAULT_PAGE_SIZE,
        // geneUri, not the id -- see-also/?geneUri= expects the full URI.
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/genes/see-also/?geneUri=${encodeURIComponent(ctx.uri)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      }
    ]
  },

  protein: {
    deriveId: stripToLocalName,
    describeQuery: (uri) => `PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/>
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
SELECT distinct ?Id ?Name ?Description (?entity AS ?Uri)
WHERE {
  VALUES ?entity{ <${uri}> }
  OPTIONAL{?entity agrold:description ?Description .}
  OPTIONAL{?entity rdfs:label ?Name .}
  BIND(REPLACE(str(?entity), '^.*(#|/)', "") AS ?Id)
}`,
    tabs: [
      {
        kind: 'paginated', id: 'gene', label: 'is encoded by', entityType: 'gene',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/genes/encoding-protein/?proteinId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'orthology', label: 'Orthology', entityType: 'gene',
        fetchPage: (ctx) => (page, relation) => {
          let url = `/proteins/orthologs-paralogs/?proteinId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`;
          if (relation) url += `&relation=${encodeURIComponent(relation)}`;
          return fetchApiJSON(url);
        },
        filter: {
          kind: 'select', label: 'Relation',
          options: [{ value: '', label: 'All' }, { value: 'ortholog', label: 'Ortholog' }, { value: 'paralog', label: 'Paralog' }]
        }
      },
      {
        kind: 'paginated', id: 'ppi', label: 'PPI', entityType: 'protein',
        fetchPage: (ctx) => (page, minScore) => {
          let url = `/proteins/ppi/?proteinId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`;
          if (minScore !== '') url += `&minScore=${encodeURIComponent(minScore)}`;
          return fetchApiJSON(url);
        },
        filter: { kind: 'number', label: 'Min score (/1000)', min: 0, max: 1000, step: 10 }
      },
      {
        kind: 'paginated', id: 'ontology', label: 'Ontology', entityType: 'ontology',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/ontologies/terms/associated-with-protein/?proteinId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      { kind: 'graph', id: 'graph', label: 'View as graph' },
      {
        kind: 'publications', id: 'publications', label: 'Publications',
        // Never took page/pageSize -- already returns every linked
        // publication in one shot (see CLAUDE.md point 22).
        fetchPublications: (ctx) => () => fetchApiJSON(`/proteins/publications/?proteinId=${encodeURIComponent(ctx.id)}`)
      }
    ]
  },

  qtl: {
    deriveId: stripToLocalName,
    describeQuery: (uri) => `PREFIX agrold:<http://www.southgreen.fr/agrold/vocabulary/>
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
SELECT distinct ?Id ?Name group_concat(distinct ?d;separator="; ") as ?Description (?entity AS ?Uri)
WHERE {
VALUES ?entity{ <${uri}> }
OPTIONAL{?entity agrold:hasTrait ?d .}
OPTIONAL{?entity rdfs:label ?Name .}
BIND(REPLACE(str(?entity), '^.*(#|/)', "") AS ?Id)
}`,
    tabs: [
      {
        kind: 'paginated', id: 'protein', label: 'Protein associations', entityType: 'protein',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/proteins/associated-with-qtl/?qtlId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'ontology', label: 'Ontology associations', entityType: 'ontology',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/ontologies/terms/associated-with-qtl/?qtlId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      { kind: 'graph', id: 'graph', label: 'View as graph' }
    ]
  },

  pathway: {
    deriveId: stripToLocalName,
    describeQuery: (uri) => `PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
SELECT distinct ?Id ?Name (?entity AS ?Uri)
WHERE {
VALUES ?entity{ <${uri}> }
OPTIONAL{?entity rdfs:label ?Name .}
BIND(REPLACE(str(?entity), '^.*(#|/)', "") AS ?Id)
}`,
    tabs: [
      {
        kind: 'paginated', id: 'gene', label: 'Participating genes', entityType: 'gene',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/genes/participating-in-pathway/?pathwayId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      { kind: 'graph', id: 'graph', label: 'View as graph' }
    ]
  },

  ontology: {
    // Differs from every other type: strip to local name, then turn the
    // underscore into a colon (GO_0005634 -> GO:0005634), matching this
    // type's own describeQuery ?Id BIND exactly.
    deriveId: (uri) => stripToLocalName(uri).replace(/_/g, ':'),
    describeQuery: (uri) => `PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
PREFIX meaning:<http://purl.obolibrary.org/obo/IAO_0000115>
SELECT distinct ?Id ?Name ?Description (?entity AS ?Uri)
WHERE {
  VALUES ?entity{ <${uri}> }
{?entity meaning: ?Description}UNION{BIND("" as ?Description)} .
{?entity rdfs:label ?Name}UNION{BIND("" as ?Name)}
BIND(REPLACE(str(?entity), '^.*(#|/)', "") AS ?localname)
BIND(REPLACE(?localname, "_", ":") as ?Id).}`,
    tabs: [
      {
        kind: 'paginated', id: 'parent', label: 'Parents', entityType: 'ontology',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/ontologies/terms/parents/?id=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'children', label: 'Children', entityType: 'ontology',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/ontologies/terms/children/?id=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'protein', label: 'Proteins associated', entityType: 'protein',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/proteins/associated-with-onto-id/?ontoId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      {
        kind: 'paginated', id: 'qtl', label: 'QTL associated', entityType: 'qtl',
        fetchPage: (ctx) => (page) =>
          fetchApiJSON(`/qtls/id-associated-with-onto-id/?ontoId=${encodeURIComponent(ctx.id)}&pageSize=${DEFAULT_PAGE_SIZE}&page=${page}`)
      },
      { kind: 'graph', id: 'graph', label: 'View as graph' }
    ]
  }
};
