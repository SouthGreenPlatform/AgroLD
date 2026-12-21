export interface QueryPattern {
  label: string;
  query: string;
  params: string[];
  // Optional, same length/order as params: a short semantic name shown
  // next to each Settings field (e.g. "Species") instead of just the
  // raw value being replaced. Omit to keep the generic "Replace «value»
  // by:" label.
  paramLabels?: string[];
  // Optional: the "Execution timeout" (ms) to apply when this pattern is
  // selected, for one that's known to genuinely need longer than the
  // editor's own default (e.g. a pattern whose query does a full scan
  // over several graphs). Omit to leave the current timeout field alone.
  timeoutMs?: number;
}

export const prefixes = `BASE <http://www.southgreen.fr/agrold/>
PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>
`;

export const queryPatterns: QueryPattern[] = [
  {
    label: 'Retrieve species graphs, with species name and triple count',
    // Replaces the old "Retrieve list of graphs" pattern (removed: an
    // unbound ?graph WHERE {GRAPH ?graph {?s ?p ?o}} scan over the whole
    // quad store no longer completes within any reasonable timeout on the
    // current data volume -- confirmed live, still 0 results after 60s).
    // This pattern avoids that scan: AgroLD stores each species' data in
    // its own named graph (http://purl.agrold.org/graph/species/<taxon
    // id>), and every one of them has at least one Gene-typed resource, so
    // binding rdf:type to a known, indexed class (vocab:Gene) discovers all
    // 51 species graphs in well under a second -- instead of scanning
    // every unbound triple in the store just to see which graph it's in.
    // The actual per-graph triple COUNT(*) still has to scan each of those
    // 51 graphs in full (there's no way around counting every triple to
    // count every triple), which is the slow part: confirmed live at
    // ~28s total -- longer than the editor's 20s default "Execution
    // timeout", so timeoutMs below raises it automatically when this
    // pattern is selected (reported as a bug: relying on the user to bump
    // the Settings-panel field by hand doesn't scale to anyone who hasn't
    // read this comment).
    // The species label itself is resolved the same way
    // core.sparql_client.resolve_species_names does: the per-graph count
    // is computed first (51 rows), label lookup only on that small result
    // (not on every individual triple) -- doing it the other way around
    // (OPTIONAL label lookup inside the per-triple join) was confirmed
    // live to make Virtuoso evaluate it once per *triple* instead of once
    // per *graph*, both far slower (~41s) and silently wrong (1 row
    // instead of 51, from how OPTIONAL interacts with COUNT/GROUP BY in
    // that position).
    query: `PREFIX obo:<http://purl.obolibrary.org/obo/>
PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>

SELECT ?graph ?species ?tripleCount
WHERE {
  {
    SELECT ?graph (COUNT(*) AS ?tripleCount)
    WHERE {
      {
        SELECT DISTINCT ?graph WHERE {
          GRAPH ?graph { ?s a <http://purl.agrold.org/vocabulary/Gene> }
        }
      }
      GRAPH ?graph { ?s2 ?p2 ?o2 }
    }
    GROUP BY ?graph
  }
  BIND(IRI(CONCAT(STR(obo:), "NCBITaxon_", REPLACE(STR(?graph), "^.*/", ""))) AS ?taxon)
  OPTIONAL { ?taxon rdfs:label ?species. }
}
ORDER BY ?species`,
    params: [],
    timeoutMs: 40000
  },
  {
    label: 'Search terms by label',
    // Uses Virtuoso's free-text index (bif:contains) rather than an
    // unindexed regex() scan across every graph in the store: the regex
    // form reliably exceeds the query timeout (~20s+ observed), while this
    // form runs in well under a second.
    query: `PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>

SELECT DISTINCT ?term_id (?s1 AS ?term_id_uri) (?g AS ?graph) ?term_name
WHERE {
  quad map virtrdf:DefaultQuadMap
  {
    graph ?g
    {
      ?s1 rdfs:label ?term_name .
      ?term_name bif:contains '"disease resistance"' option (score ?sc) .
    }
  }
  BIND(REPLACE(str(?s1), '^.*(#|/)', "") AS ?term_id)
}
ORDER BY DESC(?sc)
LIMIT 50`,
    params: ['disease resistance']
  },
  {
    label: 'List relation types in a given graph',
    // Rewritten (2026-12-21): the old graph:<uniprot.plants> (relative to
    // BASE <http://www.southgreen.fr/agrold/>) has zero triples in the live
    // store -- same vocabulary-drift bug class as other patterns fixed this
    // session, always returned empty regardless of the example graph.
    // Species graphs use the convention already relied on elsewhere in this
    // file (http://purl.agrold.org/graph/species/<taxon id>); confirmed
    // live for 3702 (Arabidopsis thaliana): 64 distinct relation types in
    // well under a second.
    query: `SELECT DISTINCT ?relation
WHERE {
  GRAPH <http://purl.agrold.org/graph/species/3702> {
    ?subject ?relation ?object.
  }
}
ORDER BY ?relation`,
    params: ['3702'],
    paramLabels: ['Species (NCBI taxon id)']
  },
  {
    label: 'Retrieve the local neighbourhood of Oryza sativa japonica protein: <b>IAA16</b> - Auxin-responsive protein IAA16 (UniProt access:P0C127)',
    query: `PREFIX obo:<http://purl.obolibrary.org/obo/>
PREFIX uniprot:<http://purl.uniprot.org/uniprot/>
PREFIX vocab:<vocabulary/>

SELECT distinct ?predicate ?object ?object_label ?graph
WHERE {
 GRAPH ?graph {
  uniprot:P0C127 ?predicate ?object.
 }
 OPTIONAL {
    ?object rdfs:label ?object_label.
  }
}`,
    params: ['uniprot:P0C127']
  },
  {
    label: 'Identify Wheat proteins that are involved in root development.',
    // Rewritten (2026-12-20): the original pattern restricted to GRAPH
    // <protein.annotations> and matched via vocab:taxon / vocab:has_annotation
    // / vocab:evidence_code / vocab:evidence -- confirmed live that every one
    // of those has zero triples anywhere in the store (the same vocabulary-
    // drift class of bug as the "Fix SPARQL vocabulary drift" commit), so the
    // pattern always returned empty, for any species. The real data lives in
    // per-species named graphs (http://purl.agrold.org/graph/species/<taxon>,
    // confirmed live for wheat: 4565 = Triticum aestivum, 4572 = another wheat
    // accession, both with hundreds of matching triples), and the GO-term
    // link itself is a plain triple (seen live as rdfs:seeAlso, hence the
    // wildcard ?p below, matching the predicate-agnostic style already used
    // by this file's other ontology-association patterns) -- no separate
    // evidence/evidence_code annotation data exists to join against, so those
    // columns are dropped rather than left to silently return nothing.
    query: `PREFIX obo:<http://purl.obolibrary.org/obo/>

SELECT distinct ?protein ?name
WHERE {
  {
    GRAPH <http://purl.agrold.org/graph/species/4565> {
      ?protein rdfs:label ?name.
      { ?protein ?p obo:GO_0048364. } UNION { ?protein ?p obo:GO_2000280. }
    }
  } UNION {
    GRAPH <http://purl.agrold.org/graph/species/4572> {
      ?protein rdfs:label ?name.
      { ?protein ?p obo:GO_0048364. } UNION { ?protein ?p obo:GO_2000280. }
    }
  }
}`,
    params: []
  },
  {
    label: 'Retrieve orthologous genes of <b>AT4G18390</b> (Arabidopsis thaliana)',
    // Replaces a pathway pattern that always returned empty: vocab:is_agent_in
    // has zero triples in the live store, and there are zero Pathway-typed
    // entities in the dataset at all (confirmed live, see CLAUDE.md's
    // technical-debt notes) -- not a predicate-naming fix, the underlying
    // pathway data was simply never loaded. sio:SIO_000558 ("is orthologous
    // to") is confirmed live and symmetric (asserted in both directions
    // already), same predicate genes.dao's Orthology tab uses. Species name
    // resolved the same way core.sparql_client.resolve_species_names does:
    // the other gene's label lives in its own per-species named graph
    // (http://purl.agrold.org/graph/species/<taxon id>), whose id plugs into
    // the NCBITaxon ontology's rdfs:label. The IRI(CONCAT(...)) building the
    // taxon IRI has to sit outside the OPTIONAL that looks up its label --
    // confirmed live that nesting it inside that OPTIONAL silently drops
    // ?Species from every row, Virtuoso not binding the join it would have
    // needed to evaluate the BIND in that position.
    query: `PREFIX sio:<http://semanticscience.org/resource/>
PREFIX gene:<http://purl.agrold.org/resource/AT4G18390>

SELECT DISTINCT ?Id ?Name ?Species (?other AS ?URI)
WHERE {
  gene: sio:SIO_000558 ?other.
  OPTIONAL { GRAPH ?g { ?other rdfs:label ?Name. } }
  BIND(IRI(CONCAT("http://purl.obolibrary.org/obo/NCBITaxon_", REPLACE(str(?g), '^.*/', ""))) AS ?taxon)
  OPTIONAL { ?taxon rdfs:label ?Species. }
  BIND(REPLACE(str(?other), '^.*(#|/)', "") AS ?Id).
}
ORDER BY ?Name
LIMIT 100`,
    params: ['AT4G18390']
  },
  {
    label: 'Retrieve regulator genes of <b>AT4G18390</b>',
    // obo:RO_0002211 ("regulates") is the same predicate AT4G18390's own
    // triple set shows it asserted FROM (AT4G18390 regulates many AT1G...
    // genes) -- this pattern queries it in the opposite direction (?regulator
    // RO_0002211 gene:) to get the genes that regulate the given gene, not
    // the ones it regulates. Confirmed live: 12 results for AT4G18390, each
    // with a human-readable rdfs:label (LHY, MYB13, MYB51, ...).
    query: `PREFIX obo:<http://purl.obolibrary.org/obo/>
PREFIX gene:<http://purl.agrold.org/resource/AT4G18390>

SELECT DISTINCT ?Id ?Name (?regulator AS ?URI)
WHERE {
  ?regulator obo:RO_0002211 gene:.
  OPTIONAL { ?regulator rdfs:label ?Name. }
  BIND(REPLACE(str(?regulator), '^.*(#|/)', "") AS ?Id).
}
ORDER BY ?Id`,
    params: ['AT4G18390']
  },
  {
    label: 'Retrieve protein-protein interactions of <b>Q93V43</b> (protein encoded by AT4G18390)',
    // Replaces a QTL pattern that always returned empty: vocab:has_trait and
    // the GRAPH <protein.annotations>/<qtl.annotations> aliases have zero
    // triples in the live store (same vocabulary-drift class of bug as the
    // wheat root-development pattern fixed earlier). Real PPI data comes
    // from StringDB, imported via obo:RO_0002461 ("partner in") association
    // nodes -- same predicate proteins.dao.get_protein_protein_interactions
    // uses for the Advanced Search PPI tab. Each association node carries
    // the partner (as a string:TAXON.ACCESSION id, rebuilt into a UniProt
    // IRI below) and rdf:value (STRING's combined confidence score, 0-1000).
    // Q93V43 (TCP2_ARATH) is the protein sio:SIO_010078 ("is encoded by")
    // links to gene AT4G18390, confirmed live to have 8 high-confidence
    // interaction partners.
    query: `PREFIX ro:<http://purl.obolibrary.org/obo/>
PREFIX protein:<http://purl.uniprot.org/uniprot/Q93V43>

SELECT DISTINCT ?Id ?Name ?Score (?partner AS ?URI)
WHERE {
  protein: ro:RO_0002461 ?assoc.
  ?assoc ro:RO_0002463 ?target.
  ?assoc rdf:value ?Score.
  BIND(IRI(CONCAT('http://purl.uniprot.org/uniprot/', REPLACE(STR(?target), '^.*string:[0-9]+\\\\.', ''))) AS ?partner)
  OPTIONAL { ?partner rdfs:label ?Name. }
  BIND(REPLACE(str(?partner), '^.*(#|/)', "") AS ?Id).
}
ORDER BY DESC(?Score) ?Id`,
    params: ['Q93V43']
  },
  {
    label: 'Get the ID corresponding to the ontology term "<b>homoaconitate hydratase activity</b>"',
    // Rewritten (2026-12-20): the exact-match form ("..."^^xsd:string)
    // always returned empty -- confirmed live that ontology labels are
    // stored as plain literals, not typed xsd:string, so Virtuoso's literal
    // equality never held (matching with just FILTER(STR(?label) = "...")
    // did work, proving it's a typing mismatch, not a label text error).
    // Beyond that type fix, also switched from an exact match to a
    // case-insensitive substring one (CONTAINS/LCASE): the original
    // single-result LIMIT 1 form is brittle against the slightest wording
    // difference (confirmed live with "jasmonic acid mediated signaling
    // pathway", a 1-word-off typo would already have missed it), so this
    // now returns every term whose label contains the search text, shortest
    // label first (closest to an exact match), letting the user pick the
    // right one from several candidates instead of silently getting zero.
    query: `PREFIX owl: <http://www.w3.org/2002/07/owl#>

SELECT ?id ?label
WHERE {
  ?subject rdfs:label ?label.
  ?subject a owl:Class.
  FILTER(CONTAINS(LCASE(STR(?label)), LCASE("homoaconitate hydratase activity")))
  BIND(REPLACE(REPLACE(str(?subject), '^.*(#|/)', ""), "_", ":") AS ?id).
}
ORDER BY STRLEN(?label)
LIMIT 20`,
    params: ['homoaconitate hydratase activity']
  },
  {
    label: 'Get the name of the ontological element that has the ID "<b>GO:0009753</b>"',
    // Rewritten (2026-12-20): the original pattern went through
    // rdfs:subClassOf + an unanchored suffix REGEX to locate ?subject,
    // instead of just building its IRI directly from the ID -- a term with
    // no asserted rdfs:subClassOf triple of its own (confirmed live: a
    // leaf/root term with nothing below or no parent asserted) silently
    // returned nothing, and even when a subClassOf triple did exist, the
    // unanchored "$"-only REGEX made this a slow full scan (confirmed live:
    // up to ~6s on GO:0003824, vs <0.1s below). OBO ontology IDs map
    // directly to their IRI (GO:0009753 -> obo:GO_0009753), so there is no
    // need to search for ?subject at all.
    query: `PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX obo:<http://purl.obolibrary.org/obo/>

SELECT DISTINCT ?OntoTerm
WHERE {
  BIND(IRI(CONCAT(STR(obo:), REPLACE("GO:0009753", ":", "_"))) AS ?subject)
  ?subject rdfs:label ?OntoTerm.
  ?subject a owl:Class.
}`,
    params: ['GO:0009753']
  },
  {
    label: 'Get protein ids associated with the ontological id <b>GO:0009753</b>',
    // Rewritten (2026-12-20): the original pattern's final join,
    // ?protein rdfs:subClassOf <obo:SO_0000104>, matches zero triples
    // anywhere in the store (confirmed live) -- it always returned empty,
    // for GO:0003824 (the previous example) just as much as for any other
    // term, so this wasn't specific to the example id. The real predicate
    // linking a protein to a GO term is vocab:classifiedWith (confirmed
    // live at http://purl.agrold.org/vocabulary/classifiedWith -- note
    // http, not https, which silently matches nothing), but it's also used
    // from other subject types (InterPro ids, Oryzabase gene ids, keyword
    // resources all "classifiedWith" a term too), so a namespace filter on
    // ?protein (http://purl.uniprot.org/uniprot/) keeps this pattern to
    // actual proteins specifically, as its label promises. Example id
    // switched to GO:0009753 (checked with the user first): confirmed live
    // 827 matching UniProt proteins, vs 0 for the old query shape.
    query: `PREFIX vocab:<http://purl.agrold.org/vocabulary/>
PREFIX obo:<http://purl.obolibrary.org/obo/>

SELECT DISTINCT ?proteinId
WHERE {
  BIND(IRI(CONCAT(STR(obo:), REPLACE("GO:0009753", ":", "_"))) AS ?ontoElt)
  ?protein vocab:classifiedWith ?ontoElt.
  FILTER(STRSTARTS(STR(?protein), "http://purl.uniprot.org/uniprot/"))
  BIND(REPLACE(str(?protein), '^.*(#|/)', "") AS ?proteinId).
}
ORDER BY ?proteinId
LIMIT 5 # page size > 0
OFFSET 0 # page number >= 0`,
    params: ['GO:0009753']
  },
  {
    label: 'Describe <b>uniprot:P0C127</b>',
    query: `PREFIX uniprot:<http://purl.uniprot.org/uniprot/>
SELECT ?property ?hasValue ?isValueOf
WHERE {
  values (?q){(uniprot:P0C127)}
  { ?q ?property ?hasValue }
  UNION
  { ?isValueOf ?property ?q }
}`,
    params: ['uniprot:P0C127']
  },
  {
    label: 'Retrieve <b>Oryza sativa japonica genes</b> on <b>chromosome 1</b> whose <b>start position</b> is between <b>1000 and 30000</b>',
    // Rewritten (2026-12-20): vocab:is_located_on, vocab:taxon and
    // vocab:has_start_position have zero triples in the live store (same
    // vocabulary-drift bug class as other patterns fixed this session),
    // and the class IRI itself was wrong too (southgreen.fr domain instead
    // of purl.agrold.org). Confirmed live that a gene's position is a
    // FALDO location (faldo:location), encoded as one IRI per gene:
    // chromosome/<taxon>/<assembly>/<chromNum>:<start>-<end>:<strand> --
    // there's no separate start/end predicate to query, so the chromosome
    // number and start position are both pulled out of that IRI by REGEX.
    // Species scoping uses the per-species named graph
    // (http://purl.agrold.org/graph/species/<taxon>, the same convention
    // other fixed patterns this session rely on) rather than a taxon
    // triple, specifically to avoid an "in taxon" predicate IRI like
    // obo:RO_0002162 -- confirmed live this silently corrupted the
    // chromosome parameter below: the Settings panel's per-parameter
    // substring replace isn't scoped by word boundary, so replacing the
    // "1" parameter (chromosome) matched the stray "1" inside "0002162"
    // instead, turning it into "0002262" and leaving the real chromosome
    // filter untouched. The $1/$2 regex backreferences were replaced with
    // an unused leading group + $2/$3 for the same reason (a literal "$1"
    // in the query text would have been an equally stray "1").
    query: `PREFIX faldo:<http://biohackathon.org/resource/faldo#>

SELECT DISTINCT ?gene ?start ?end ?strand
WHERE {
  GRAPH <http://purl.agrold.org/graph/species/39947> {
    ?gene a <http://purl.agrold.org/vocabulary/Gene>.
    ?gene faldo:location ?loc.
  }
  BIND(STR(?loc) AS ?locStr)
  BIND(REPLACE(?locStr, "^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$", "$2") AS ?chrom)
  BIND(xsd:integer(REPLACE(?locStr, "^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$", "$3")) AS ?start)
  BIND(xsd:integer(REPLACE(?locStr, "^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$", "$4")) AS ?end)
  BIND(xsd:integer(REPLACE(?locStr, "^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$", "$5")) AS ?strand)
  FILTER(?chrom = "1")
  FILTER(?start >= 1000 && ?start <= 30000)
}
ORDER BY ?start`,
    params: ['39947', '1', '1000', '30000'],
    paramLabels: ['Species (NCBI taxon id)', 'Chromosome', 'Start', 'End']
  }
];
