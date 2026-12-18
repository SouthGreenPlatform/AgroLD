"""
SPARQL query builders for the Protein domain.

Ported from agrold.webservices.dao.ProteinDAO.
"""
from __future__ import annotations

import re

from core.external_services import (
    get_publications_from_europepmc_by_pmids,
    sort_publications_by_year_desc,
)
from core.sparql_client import (
    add_limit_offset,
    execute_select,
    keyword_search,
    orthology_relation_block,
    resolve_species_names,
)
from core.sparql_safety import escape_literal, token_as_regex, validate_token

PUBMED_ID_RE = re.compile(r"pubmed/(\d+)$")

PROTEIN_TYPE_URI = "http://purl.obolibrary.org/obo/SO_0000104"
PROTEIN_TYPE_URI2 = "http://purl.agrold.org/vocabulary/Protein"
TYPE_URIS = [PROTEIN_TYPE_URI, PROTEIN_TYPE_URI2]


def get_proteins(page: int, page_size: int) -> list[dict]:
    # Restructured like qtls.dao.get_qtls: the original flat query (a
    # property-path type filter + group_concat over an OPTIONAL description)
    # took 5+ seconds and got worse under load, for the same reasons —
    # group_concat/DISTINCT forces full materialization before LIMIT, and
    # rdf:type|rdfs:subClassOf + FILTER(?type IN (...)) is a slow combo once
    # joined with other patterns. Paginate first (fast, UNION-based type
    # match), then aggregate description only for that page's proteins.
    query = (
        "prefix	agrold:<http://purl.agrold.org/vocabulary/> \n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "SELECT ?proteinId ?proteinName (group_concat(distinct ?d;separator=\"; \") as ?Description) ?URI\n"
        "WHERE {\n"
        "  {\n"
        "    SELECT DISTINCT ?s ?proteinId ?proteinName ?URI\n"
        "    WHERE {\n"
        f"      {{ ?s rdf:type <{PROTEIN_TYPE_URI}> }}\n"
        "      UNION\n"
        f"      {{ ?s rdfs:subClassOf <{PROTEIN_TYPE_URI}> }}\n"
        "      UNION\n"
        f"      {{ ?s rdf:type <{PROTEIN_TYPE_URI2}> }}\n"
        "      UNION\n"
        f"      {{ ?s rdfs:subClassOf <{PROTEIN_TYPE_URI2}> }}\n"
        "      ?s rdfs:label ?proteinName .\n"
        "      BIND(REPLACE(str(?s), '^.*(#|/)', \"\") AS ?proteinId)\n"
        "      BIND(?s AS ?URI)\n"
        "    }\n"
        f"    LIMIT {page_size}\n"
        f"    OFFSET {page_size * page}\n"
        "  }\n"
        "  OPTIONAL {?s agrold:description ?d}\n"
        "}\n"
        "GROUP BY ?proteinId ?proteinName ?URI"
    )
    return execute_select(query)


def get_proteins_by_keyword(keyword: str, page: int, page_size: int) -> list[dict]:
    return keyword_search(keyword, TYPE_URIS, page, page_size)


def get_proteins_id_associated_with_onto_id(onto_id: str, page: int, page_size: int) -> list[dict]:
    onto_id = validate_token(onto_id, field="ontoId")
    # ":" -> "_" and the regex pattern are both computed in Python rather
    # than via SPARQL's own REPLACE/CONCAT: onto_id may contain '.', which
    # validate_token allows but which is a regex wildcard — token_as_regex
    # escapes it, and escape_literal then makes the (now possibly
    # backslash-containing) pattern safe to embed as a SPARQL literal.
    onto_pattern = escape_literal(token_as_regex(onto_id.replace(":", "_")) + "$")
    query = (
        " BASE <http://purl.agrold.org/> \n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        " PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT DISTINCT ?proteinId (REPLACE(str(?predicate), '^.*(#|/)', \"\") AS ?Association) (?protein AS ?URI) \n"
        " WHERE \n"
        "{ \n"
        "    {  \n"
        "SELECT ?ontoElt \n"
        " WHERE \n"
        " { \n"
        "    ?ontoElt rdfs:subClassOf ?ontoEltClass. \n"
        f"     FILTER REGEX(STR(?ontoElt), \"{onto_pattern}\") \n"
        "   } limit 1 \n"
        " }  \n"
        " ?protein ?predicate ?ontoElt . \n"
        f" ?protein rdf:type <{PROTEIN_TYPE_URI2}>. \n"
        " BIND(REPLACE(str(?protein), '^.*(#|/)', \"\") AS ?proteinId) . \n"
        " }"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_proteins_associated_with_qtl(qtl_id: str, page: int, page_size: int) -> list[dict]:
    qtl_id = validate_token(qtl_id, field="qtlId")
    # hasTrait, not has_trait (confirmed live: the snake_case variant has
    # zero triples), and no GRAPH restriction -- same fixes as the mirror
    # function, qtls.get_qtls_associated_with_protein_id. The `qtl:` IRI
    # (http://www.identifiers.org/gramene.qtl/{id}) is unverified and left
    # as-is: every QTL id seen live in this app actually resolves under
    # http://purl.agrold.org/resource/qtaro.qtl/{id} instead, so this
    # function may still return nothing until that's confirmed and fixed
    # too -- out of scope here pending that check.
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX vocab:<vocabulary/>\n"
        f"PREFIX qtl: <http://www.identifiers.org/gramene.qtl/{qtl_id}>\n"
        "\n"
        "SELECT distinct ?Id ?Name (?protein AS ?URI) \n"
        "WHERE {\n"
        "  ?protein vocab:hasTrait ?to.\n"
        "  ?protein rdfs:label ?Name.\n"
        "  BIND(REPLACE(str(?protein), '^.*(#|/)', \"\") AS ?Id) .\n"
        "  qtl: vocab:hasTrait ?to.\n"
        "}\n"
        "ORDER BY ?Name"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_proteins_encoded_by_gene(gene_id: str, page: int, page_size: int) -> list[dict]:
    gene_id = validate_token(gene_id, field="geneId")
    # vocab:encodes has zero triples in the live store (same finding as
    # genes.get_genes_encoding_protein) -- the real predicate is the SIO
    # ontology's "is encoded by" property (87k+ triples, confirmed live).
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX vocab: <vocabulary/>\n"
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        f"PREFIX gene: <http://purl.agrold.org/resource/{gene_id}>\n"
        "SELECT DISTINCT ?Id ?Name group_concat(distinct ?d;separator=\"; \") as ?Description (?protein AS ?URI)\n"
        "WHERE{\n"
        "  gene: sio:SIO_010078 ?protein.\n"
        "  ?protein rdfs:label ?Name.\n"
        "  OPTIONAL {?protein vocab:description ?d}\n"
        "  BIND(REPLACE(str(?protein), '^.*(#|/)', \"\") AS ?Id) .\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_protein_labels(protein_id: str) -> set[str]:
    protein_id = validate_token(protein_id, field="proteinId")
    query = (
        "prefix	agrold:<http://purl.agrold.org/vocabulary/> \n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT distinct ?label\n"
        "WHERE {\n"
        "  ?protein rdf:type|rdfs:subClassOf ?type.\n"
        "  ?protein rdfs:label ?label . \n"
        f"  FILTER(?type IN (<{PROTEIN_TYPE_URI}>,<{PROTEIN_TYPE_URI2}>))\n"
        "    BIND(REPLACE(str(?protein), '^.*(#|/)', \"\") AS ?id) .\n"
        f"    FILTER(STR(?id) = \"{protein_id}\")\n"
        "}"
    )
    rows = execute_select(query)
    labels = {row["label"] for row in rows if row.get("label")}
    if labels:
        labels.add(protein_id)
    return labels


def get_publications_of_protein_by_id(protein_id: str) -> list[dict]:
    """Publications linked to this protein via its own dcterms:references
    triples (AgroLD's real links), enriched with metadata from EuropePMC --
    which only stores the PubMed id, not the title/authors/journal/year the
    frontend displays. Replaces the previous free-text EuropePMC search by
    protein label/name, which doesn't reflect AgroLD's own publication links
    at all.
    """
    protein_id = validate_token(protein_id, field="proteinId")
    query = (
        "PREFIX dcterms:<http://purl.org/dc/terms/>\n"
        f"PREFIX protein: <http://purl.uniprot.org/uniprot/{protein_id}>\n"
        "SELECT DISTINCT ?pub WHERE {\n"
        "  protein: dcterms:references ?pub.\n"
        "}"
    )
    rows = execute_select(query)
    pmids = {
        match.group(1)
        for row in rows
        if (match := PUBMED_ID_RE.search(row.get("pub", "") or ""))
    }
    results = get_publications_from_europepmc_by_pmids(pmids)
    return sort_publications_by_year_desc(results)


def get_orthologs_and_paralogs_of_protein(
    protein_id: str, page: int, page_size: int, relation: str | None = None
) -> list[dict]:
    """Orthologous and paralogous genes for this protein's encoding gene(s).

    sio:SIO_000558 (is orthologous to) and sio:SIO_000630 (is paralogous to)
    are only ever asserted between gene resources, never directly on a
    protein (confirmed live: zero such triples on any protein URI). The
    protein's gene(s) are reached the same way as the "is encoded by" tab
    (sio:SIO_010078), but also via rdfs:seeAlso -- confirmed separately that
    most genes only link to their protein this way, not through
    sio:SIO_010078, so a protein whose gene uses only rdfs:seeAlso would
    otherwise show no orthologs/paralogs at all even though its gene has
    plenty.

    `relation` optionally restricts to just "ortholog" or "paralog"; any
    other value (including None) returns both. See
    genes.get_orthologs_and_paralogs_of_gene for the species-column note.
    """
    protein_id = validate_token(protein_id, field="proteinId")
    query = (
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        f"PREFIX protein: <http://purl.uniprot.org/uniprot/{protein_id}>\n"
        "SELECT DISTINCT ?Id ?Name ?Relation ?g (?other AS ?URI)\n"
        "WHERE {\n"
        "  { ?gene sio:SIO_010078 protein: } UNION { ?gene rdfs:seeAlso protein: }\n"
        f"  {orthology_relation_block('?gene', relation)}\n"
        "  OPTIONAL { GRAPH ?g { ?other rdfs:label ?Name } }\n"
        "  BIND(REPLACE(str(?other), '^.*(#|/)', \"\") AS ?Id)\n"
        "}\n"
        "ORDER BY ?Relation ?Name"
    )
    query = add_limit_offset(query, page, page_size)
    rows = execute_select(query)
    species_names = resolve_species_names(row.get("g") for row in rows)
    return [
        {
            "Id": row.get("Id"),
            "Name": row.get("Name"),
            "Relation": row.get("Relation"),
            "Species": species_names.get(row.get("g"), ""),
            "URI": row.get("URI"),
        }
        for row in rows
    ]
