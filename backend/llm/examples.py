"""
Curated SPARQL example queries for the chat assistant's few-shot context.

Pulled from frontend/src/assets/scripts/querypatterns.ts (the SPARQL Query
Editor's own "Query Patterns" list): the same hand-verified, working query
shapes already shown to users there. Kept here in Python, duplicated rather
than shared, since this backend can't import a .ts file -- keep the two
lists in sync by hand when either changes; nothing automated ties them
together.
"""
from __future__ import annotations

PREFIXES = (
    "BASE <http://www.southgreen.fr/agrold/>\n"
    "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
    "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
)

# (label, query) pairs. Query text excludes PREFIXES above, which every
# pattern in querypatterns.ts implicitly relies on (BASE for the relative
# prefixes below, rdf:/rdfs: for the bare ones many patterns use without
# redeclaring them).
EXAMPLES: list[tuple[str, str]] = [
    (
        "Search ontology terms by label (free-text, via Virtuoso's bif:contains index)",
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n\n"
        "SELECT DISTINCT ?term_id (?s1 AS ?term_id_uri) (?g AS ?graph) ?term_name\n"
        "WHERE {\n"
        "  quad map virtrdf:DefaultQuadMap\n"
        "  {\n"
        "    graph ?g\n"
        "    {\n"
        "      ?s1 rdfs:label ?term_name .\n"
        "      ?term_name bif:contains '\"disease resistance\"' option (score ?sc) .\n"
        "    }\n"
        "  }\n"
        "  BIND(REPLACE(str(?s1), '^.*(#|/)', \"\") AS ?term_id)\n"
        "}\n"
        "ORDER BY DESC(?sc)\n"
        "LIMIT 50",
    ),
    (
        "Describe a UniProt protein: all triples with it as subject or object",
        "PREFIX uniprot:<http://purl.uniprot.org/uniprot/>\n"
        "SELECT ?property ?hasValue ?isValueOf\n"
        "WHERE {\n"
        "  values (?q){(uniprot:P0C127)}\n"
        "  { ?q ?property ?hasValue }\n"
        "  UNION\n"
        "  { ?isValueOf ?property ?q }\n"
        "}",
    ),
    (
        "Retrieve orthologous genes of a given gene (sio:SIO_000558, \"is orthologous to\"), with species name",
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        "PREFIX gene:<http://purl.agrold.org/resource/AT4G18390>\n\n"
        "SELECT DISTINCT ?Id ?Name ?Species (?other AS ?URI)\n"
        "WHERE {\n"
        "  gene: sio:SIO_000558 ?other.\n"
        "  OPTIONAL { GRAPH ?g { ?other rdfs:label ?Name. } }\n"
        "  BIND(IRI(CONCAT(\"http://purl.obolibrary.org/obo/NCBITaxon_\", REPLACE(str(?g), '^.*/', \"\"))) AS ?taxon)\n"
        "  OPTIONAL { ?taxon rdfs:label ?Species. }\n"
        "  BIND(REPLACE(str(?other), '^.*(#|/)', \"\") AS ?Id).\n"
        "}\n"
        "ORDER BY ?Name\n"
        "LIMIT 100",
    ),
    (
        "Retrieve regulator genes of a given gene (obo:RO_0002211, \"regulates\", queried in reverse)",
        "PREFIX obo:<http://purl.obolibrary.org/obo/>\n"
        "PREFIX gene:<http://purl.agrold.org/resource/AT4G18390>\n\n"
        "SELECT DISTINCT ?Id ?Name (?regulator AS ?URI)\n"
        "WHERE {\n"
        "  ?regulator obo:RO_0002211 gene:.\n"
        "  OPTIONAL { ?regulator rdfs:label ?Name. }\n"
        "  BIND(REPLACE(str(?regulator), '^.*(#|/)', \"\") AS ?Id).\n"
        "}\n"
        "ORDER BY ?Id",
    ),
    (
        "Retrieve protein-protein interactions of a given protein (StringDB data via obo:RO_0002461, \"partner in\")",
        "PREFIX ro:<http://purl.obolibrary.org/obo/>\n"
        "PREFIX protein:<http://purl.uniprot.org/uniprot/Q93V43>\n\n"
        "SELECT DISTINCT ?Id ?Name ?Score (?partner AS ?URI)\n"
        "WHERE {\n"
        "  protein: ro:RO_0002461 ?assoc.\n"
        "  ?assoc ro:RO_0002463 ?target.\n"
        "  ?assoc rdf:value ?Score.\n"
        "  BIND(IRI(CONCAT('http://purl.uniprot.org/uniprot/', REPLACE(STR(?target), '^.*string:[0-9]+\\\\.', ''))) AS ?partner)\n"
        "  OPTIONAL { ?partner rdfs:label ?Name. }\n"
        "  BIND(REPLACE(str(?partner), '^.*(#|/)', \"\") AS ?Id).\n"
        "}\n"
        "ORDER BY DESC(?Score) ?Id",
    ),
    (
        "Search ontology terms whose label contains a phrase, case-insensitive, closest match first",
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n\n"
        "SELECT ?id ?label\n"
        "WHERE {\n"
        "  ?subject rdfs:label ?label.\n"
        "  ?subject a owl:Class.\n"
        "  FILTER(CONTAINS(LCASE(STR(?label)), LCASE(\"homoaconitate hydratase activity\")))\n"
        "  BIND(REPLACE(REPLACE(str(?subject), '^.*(#|/)', \"\"), \"_\", \":\") AS ?id).\n"
        "}\n"
        "ORDER BY STRLEN(?label)\n"
        "LIMIT 20",
    ),
    (
        "Get the label of an ontology term from its ID (OBO IDs map directly to an IRI: GO:0009753 -> obo:GO_0009753)",
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
        "PREFIX obo:<http://purl.obolibrary.org/obo/>\n\n"
        "SELECT DISTINCT ?OntoTerm\n"
        "WHERE {\n"
        "  BIND(IRI(CONCAT(STR(obo:), REPLACE(\"GO:0009753\", \":\", \"_\"))) AS ?subject)\n"
        "  ?subject rdfs:label ?OntoTerm.\n"
        "  ?subject a owl:Class.\n"
        "}",
    ),
    (
        "Get UniProt protein ids classified with a given ontology id (vocab:classifiedWith, http not https)",
        "PREFIX vocab:<http://purl.agrold.org/vocabulary/>\n"
        "PREFIX obo:<http://purl.obolibrary.org/obo/>\n\n"
        "SELECT DISTINCT ?proteinId\n"
        "WHERE {\n"
        "  BIND(IRI(CONCAT(STR(obo:), REPLACE(\"GO:0009753\", \":\", \"_\"))) AS ?ontoElt)\n"
        "  ?protein vocab:classifiedWith ?ontoElt.\n"
        "  FILTER(STRSTARTS(STR(?protein), \"http://purl.uniprot.org/uniprot/\"))\n"
        "  BIND(REPLACE(str(?protein), '^.*(#|/)', \"\") AS ?proteinId).\n"
        "}\n"
        "ORDER BY ?proteinId\n"
        "LIMIT 5\n"
        "OFFSET 0",
    ),
    (
        "Get GO terms for a gene (genes are NOT directly vocab:classifiedWith a GO "
        "term -- a gene's GO annotations are on the PROTEIN it encodes: hop from "
        "the gene to its protein via sio:SIO_010078 (\"is encoded by\", asserted "
        "FROM the gene TO the protein) first, then vocab:classifiedWith from "
        "there)",
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        "PREFIX vocab:<http://purl.agrold.org/vocabulary/>\n"
        "PREFIX obo:<http://purl.obolibrary.org/obo/>\n"
        "PREFIX gene:<http://purl.agrold.org/resource/AT4G18390>\n\n"
        "SELECT DISTINCT ?protein ?goTerm ?goLabel\n"
        "WHERE {\n"
        "  gene: sio:SIO_010078 ?protein.\n"
        "  ?protein vocab:classifiedWith ?goTerm.\n"
        "  FILTER(STRSTARTS(STR(?goTerm), STR(obo:)))\n"
        "  OPTIONAL { ?goTerm rdfs:label ?goLabel. }\n"
        "}",
    ),
    (
        "Retrieve genes of a species on a chromosome, start position in a range (position lives in a FALDO location IRI, not a separate predicate)",
        "PREFIX faldo:<http://biohackathon.org/resource/faldo#>\n\n"
        "SELECT DISTINCT ?gene ?start ?end ?strand\n"
        "WHERE {\n"
        "  GRAPH <http://purl.agrold.org/graph/species/39947> {\n"
        "    ?gene a <http://purl.agrold.org/vocabulary/Gene>.\n"
        "    ?gene faldo:location ?loc.\n"
        "  }\n"
        "  BIND(STR(?loc) AS ?locStr)\n"
        "  BIND(REPLACE(?locStr, \"^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$\", \"$2\") AS ?chrom)\n"
        "  BIND(xsd:integer(REPLACE(?locStr, \"^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$\", \"$3\")) AS ?start)\n"
        "  BIND(xsd:integer(REPLACE(?locStr, \"^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$\", \"$4\")) AS ?end)\n"
        "  BIND(xsd:integer(REPLACE(?locStr, \"^.*/()([0-9]+):([0-9]+)-([0-9]+):(-?[0-9]+)$\", \"$5\")) AS ?strand)\n"
        "  FILTER(?chrom = \"1\")\n"
        "  FILTER(?start >= 1000 && ?start <= 30000)\n"
        "}\n"
        "ORDER BY ?start",
    ),
]


def build_examples_block() -> str:
    parts = [
        "Known-working example SPARQL queries against this endpoint. Each "
        "one is the correct, verified shape for a specific kind of "
        "operation (e.g. parsing a FALDO location, or walking from a gene "
        "to the GO terms of the protein it encodes). Reuse their exact "
        "regex patterns and predicate paths verbatim whenever a question "
        "needs that same operation -- do not invent a different regex or "
        "a different predicate path for something an example already "
        "shows. When a question needs more than one of these operations "
        "at once (e.g. a location filter AND a GO-term filter), combine "
        "the matching examples into a single query that satisfies all of "
        "them, instead of solving only one and dropping the rest. Adapt "
        "IRIs/literals to match what the user asked for, but keep the "
        "underlying patterns unchanged unless the user's own data clearly "
        "requires something else:"
    ]
    for label, query in EXAMPLES:
        parts.append(f"\n{label}:\n```sparql\n{PREFIXES}\n{query}\n```")
    return "\n".join(parts)


EXAMPLES_BLOCK = build_examples_block()
