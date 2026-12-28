"""
SPARQL query builders for the Gene domain.

Ported from agrold.webservices.dao.GeneDAO (JAX-RS/JSP backend). Each
function mirrors its Java counterpart's SPARQL text as closely as possible.
"""
from __future__ import annotations

import re

from core.external_services import (
    get_publications_from_europepmc_by_label,
    get_publications_from_europepmc_by_pmids,
    sort_publications_by_year_desc,
)
from core.sparql_client import (
    add_limit_offset,
    execute_select,
    keyword_search,
    orthology_relation_block,
    resolve_species_names,
    types_union,
)
from core.sparql_safety import validate_iri, validate_token

GENE_TYPE_URI = "http://purl.agrold.org/resource/Gene"
GENE_TYPE_URI2 = "http://purl.agrold.org/vocabulary/Gene"
TYPE_URIS = [GENE_TYPE_URI, GENE_TYPE_URI2]

PUBMED_ID_RE = re.compile(r"pubmed/(\d+)$")


def get_genes(page: int, page_size: int) -> list[dict]:
    query = (
        "prefix	agrold:<http://purl.agrold.org/vocabulary/> \n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT distinct ?gene ?geneId ?geneName ?geneDescription\n"
        "WHERE {\n"
        "  ?gene rdfs:label ?geneName.\n"
        "  ?gene agrold:description ?geneDescription.          \n"
        f"{types_union('?gene', TYPE_URIS)}"
        "  BIND(REPLACE(str(?gene), '^.*(#|/)', \"\") AS ?geneId) .\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_genes_by_keyword(
    keyword: str, page: int, page_size: int, taxon_ids: list[str] | None = None
) -> list[dict]:
    return keyword_search(keyword, TYPE_URIS, page, page_size, taxon_ids)


def get_genes_by_pathway_id(pathway_id: str, page: int, page_size: int) -> list[dict]:
    """Genes participating in a pathway given its local name (Id)."""
    pathway_id = validate_token(pathway_id, field="pathwayId")
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX vocab:<vocabulary/>\n"
        "PREFIX graph:<gramene.cyc>\n"
        "PREFIX taxonGraph:<ncbitaxon>\n"
        "SELECT DISTINCT ?geneId ?gene_name ?taxon (str(?taxon_name) AS ?taxon_name) (?gene AS ?URI)\n"
        "WHERE {\n"
        "    ?gene vocab:is_agent_in ?pathway.\n"
        "    BIND(REPLACE(str(?pathway), '^.*(#|/)', \"\") AS ?pathwayId) .\n"
        f"    FILTER(STR(?pathwayId) = \"{pathway_id}\")"
        "    ?gene rdfs:label ?gene_name.\n"
        "    ?gene vocab:taxon ?taxon.\n"
        "    BIND(REPLACE(str(?gene), '^.*(#|/)', \"\") AS ?geneId) .\n"
        "    ?taxon rdfs:label ?taxon_name.\n"
        f"{types_union('?gene', TYPE_URIS)}"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_genes_encoding_protein(protein_id: str, page: int, page_size: int) -> list[dict]:
    protein_id = validate_token(protein_id, field="proteinId")
    # vocab:encodes has zero triples in the live store (confirmed via a
    # direct COUNT against the production endpoint) -- the gene->protein
    # relation is actually asserted with the SIO ontology's "is encoded by"
    # property, in the opposite direction (gene SIO_010078 protein), which
    # does hold data (87k+ triples, confirmed live).
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX vocab: <vocabulary/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        f"PREFIX protein: <http://purl.uniprot.org/uniprot/{protein_id}>\n"
        "SELECT DISTINCT ?Id group_concat(distinct ?Name;separator=\"; \") as ?Names "
        "group_concat(distinct ?d;separator=\"; \") as ?Description (?gene AS ?URI)\n"
        "WHERE{\n"
        "  ?gene sio:SIO_010078 protein:.\n"
        "  OPTIONAL{?gene rdfs:label ?Name.}\n"
        "  OPTIONAL{?gene vocab:description ?d}\n"
        "  BIND(REPLACE(str(?gene), '^.*(#|/)', \"\") AS ?Id) .\n"
        f"{types_union('?gene', TYPE_URIS)}"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_cds_gene(page: int, page_size: int) -> list[dict]:
    """Count of CDS features per mRNA. Experimental/unfinished in the
    original app (flagged as WIP in its README); kept for parity."""
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX obo:<http://purl.obolibrary.org/obo/>\n"
        "PREFIX uniprot:<http://purl.uniprot.org/uniprot/>\n"
        "PREFIX vocab:<vocabulary/>\n"
        "PREFIX graph:<protein.annotations>\n"
        "PREFIX id:<http://identifiers.org/ensembl.plant/BGIOSGA000040>\n"
        "PREFIX agrold_schema:<http://www.southgreen.fr/agrold/resource/>\n"
        "SELECT (COUNT(DISTINCT ?cds) AS ?count)\n"
        "WHERE {\n"
        "GRAPH ?g {\n"
        "?mrna  rdf:type  agrold_schema:mRNA .\n"
        "?mrna ?p id: .\n"
        "?cds ?p2 ?mrna.\n"
        "?cds  rdf:type  agrold_schema:CDS .\n"
        "?cds vocab:has_start_position ?st .\n"
        "?cds vocab:has_end_position ?end .\n"
        "?cds vocab:is_located_on ?chrm.\n"
        "} \n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_genes_by_locus(
    chromosome_num: str, chromosome_start: int, chromosome_end: int, page: int, page_size: int
) -> list[dict]:
    """chromosome_start/chromosome_end must already be ints (parsed and
    validated by the view) — they're embedded directly as numeric literals."""
    chromosome_num = validate_token(chromosome_num, field="chromosomeNum")
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX vocab: <vocabulary/>\n"
        "PREFIX obo:<http://purl.obolibrary.org/obo/> \n"
        "PREFIX chrom: <chromosome/>\n"
        "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n"
        "SELECT DISTINCT ?genes ?start ?taxon_name \n"
        "WHERE{\n"
        "?genes rdf:type <http://purl.agrold.org/vocabulary/Gene>.\n"
        f"?genes vocab:is_located_on chrom:{chromosome_num} .\n"
        "?genes vocab:taxon ?taxon_name .\n"
        "?genes vocab:has_start_position ?start_position .\n"
        "bind(xsd:int(?start_position) as ?start)\n"
        f"FILTER(?start >= {int(chromosome_start)} && ?start <= {int(chromosome_end)})\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_gene_labels(gene_id: str) -> set[str]:
    gene_id = validate_token(gene_id, field="geneId")
    query = (
        "prefix	agrold:<http://purl.agrold.org/vocabulary/> \n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT distinct ?label\n"
        "WHERE {\n"
        "    ?gene rdfs:label ?label.\n"
        f"{types_union('?gene', TYPE_URIS)}"
        "    BIND(REPLACE(str(?gene), '^.*(#|/)', \"\") AS ?id) .\n"
        f"    FILTER(STR(?id) = \"{gene_id}\")\n"
        "}"
    )
    rows = execute_select(query)
    labels = {row["label"] for row in rows if row.get("label")}
    if labels:
        labels.add(gene_id)
    return labels


def get_publications_of_gene_by_id(gene_id: str, page: int, page_size: int) -> list[dict]:
    """Publications for a gene's encoded protein(s), via sio:SIO_010078
    (encodes) + the protein's own dcterms:references triples.

    The previous query restricted itself to the rapdb named graph and
    bridged gene->mRNA->publication (vocab:develops_from/SIO_010081 +
    dcterms:references on the mRNA) -- that path returns nothing for genes
    outside rapdb, and even inside it, the real dcterms:references triples
    are asserted on the protein, not the mRNA. EuropePMC only stores the
    PubMed id, not the title/authors/journal/year the frontend displays,
    so each id found this way is enriched via get_publications_from_europepmc_by_pmids.
    """
    gene_id = validate_token(gene_id, field="geneId")
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        "PREFIX dcterms:<http://purl.org/dc/terms/>\n"
        f"PREFIX gene: <http://purl.agrold.org/resource/{gene_id}>\n"
        "SELECT DISTINCT ?pub WHERE {\n"
        "  gene: sio:SIO_010078 ?protein.\n"
        "  ?protein dcterms:references ?pub.\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    rows = execute_select(query)
    pmids = {
        match.group(1)
        for row in rows
        if (match := PUBMED_ID_RE.search(row.get("pub", "") or ""))
    }
    results = get_publications_from_europepmc_by_pmids(pmids)
    return sort_publications_by_year_desc(results)


def get_publications_of_gene_by_label(gene_id: str) -> list[dict]:
    """Publications for a gene, fanned out across EuropePMC by each of its
    known labels. Mirrors the (originally commented-out) label-based path
    in GeneDAO.getPublicationsOfGeneById."""
    results: list[dict] = []
    for label in get_gene_labels(gene_id):
        results.extend(get_publications_from_europepmc_by_label(label))
    return sort_publications_by_year_desc(results)


def get_orthologs_and_paralogs_of_gene(
    gene_id: str, page: int, page_size: int, relation: str | None = None
) -> list[dict]:
    """Orthologous and paralogous genes, via sio:SIO_000558 (is orthologous
    to) and sio:SIO_000630 (is paralogous to). Both are symmetric properties
    and confirmed live to be asserted in both directions already (not
    relying on reasoning), so a single subject-bound query is enough.

    `relation` optionally restricts to just "ortholog" or "paralog"; any
    other value (including None) returns both. The related gene's species
    is resolved from the named graph its own rdfs:label lives in (the
    orthology/paralogy triple itself lives in a dedicated, not
    species-specific graph: http://purl.agrold.org/graph/compara/orthology,
    confirmed live) via the same NCBITaxon lookup keyword_search uses.
    """
    gene_id = validate_token(gene_id, field="geneId")
    query = (
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        f"PREFIX gene: <http://purl.agrold.org/resource/{gene_id}>\n"
        "SELECT DISTINCT ?Id ?Name ?Relation ?g (?other AS ?URI)\n"
        "WHERE {\n"
        f"  {orthology_relation_block('gene:', relation)}\n"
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


_REGULATION_DIRECTION_CLAUSES = {
    # ?Direction is the relationship of ?other TO the focus gene (the row's
    # own subject), not the query param's own name -- "regulates" (genes the
    # focus gene regulates) yields ?other being a "Regulated gene", and
    # "regulated_by" (genes that regulate the focus gene) yields ?other being
    # a "Regulator". Kept in sync with renderRegulatorsDirectionFilter's
    # option labels in lib.js.
    "regulates": '{ gene: ro: ?other . BIND("Regulated gene" AS ?Direction) }',
    "regulated_by": '{ ?other ro: gene: . BIND("Regulator" AS ?Direction) }',
}


def get_regulators_and_regulated_genes(
    gene_id: str, page: int, page_size: int, direction: str | None = None
) -> list[dict]:
    """Genes that regulate this gene, and genes this gene regulates, via
    obo:RO_0002211 ("regulates"). Unlike the orthology/paralogy predicates,
    confirmed live to be directional/asymmetric, not reasoned in both
    directions: for AT4G18390, `COUNT(DISTINCT ?o) WHERE { gene: ro: ?o .
    ?o ro: gene: }` (genes both regulated by it and regulating it back)
    returned 0 -- the two sets are disjoint for that gene, not merely
    asserted under two different predicate directions.

    `direction` optionally restricts to "regulates" (genes this one
    regulates) or "regulated_by" (genes that regulate this one); any other
    value (including None) returns both. Same species-column mechanism as
    get_orthologs_and_paralogs_of_gene.
    """
    gene_id = validate_token(gene_id, field="geneId")
    clause = _REGULATION_DIRECTION_CLAUSES.get(direction)
    direction_block = clause if clause else " UNION ".join(_REGULATION_DIRECTION_CLAUSES.values())
    query = (
        "PREFIX ro:<http://purl.obolibrary.org/obo/RO_0002211>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        f"PREFIX gene: <http://purl.agrold.org/resource/{gene_id}>\n"
        "SELECT DISTINCT ?Id ?Name ?Direction ?g (?other AS ?URI)\n"
        "WHERE {\n"
        f"  {direction_block}\n"
        "  OPTIONAL { GRAPH ?g { ?other rdfs:label ?Name } }\n"
        "  BIND(REPLACE(str(?other), '^.*(#|/)', \"\") AS ?Id)\n"
        "}\n"
        "ORDER BY ?Direction ?Name"
    )
    query = add_limit_offset(query, page, page_size)
    rows = execute_select(query)
    species_names = resolve_species_names(row.get("g") for row in rows)
    return [
        {
            "Id": row.get("Id"),
            "Name": row.get("Name"),
            "Direction": row.get("Direction"),
            "Species": species_names.get(row.get("g"), ""),
            "URI": row.get("URI"),
        }
        for row in rows
    ]


def get_see_also_by_uri(gene_uri: str, page: int, page_size: int) -> list[dict]:
    gene_uri = validate_iri(gene_uri, field="geneUri")
    query = (
        "BASE <http://purl.agrold.org/>\n"
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT distinct ?link\n"
        "WHERE { \n"
        f"  <{gene_uri}> rdfs:seeAlso|<vocabulary/has_dbxref> ?link .\n"
        f"{types_union(f'<{gene_uri}>', TYPE_URIS)}"
        "} "
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)
