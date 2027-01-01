"""
SPARQL query builders for the Ontology domain.

Ported from agrold.webservices.dao.OntologyDAO.
"""
from __future__ import annotations

from core.external_services import get_onto_terms_associated_with_gene_gramene
from core.sparql_client import add_limit_offset, execute_select
from core.sparql_safety import escape_literal, token_as_regex, validate_token

# Named graph holding ontology term definitions in AgroLD. The legacy Java
# DAO scoped these queries to 7 separate per-ontology graphs
# (http://purl.agrold.org/{so,go,eco,eo,pato,po,to}); on the live dataset
# none of those exist (confirmed by direct SPARQL query) — every ontology
# term actually lives in this single graph instead, which is also why every
# query below returned zero rows before this fix, independent of timeouts.
ONTOLOGY_GRAPHS = ("http://purl.agrold.org/graph/obo.ontologies",)


def _from_clauses(graphs=ONTOLOGY_GRAPHS) -> str:
    return "".join(f"    FROM <{g}>\n" for g in graphs)


def get_ontology_terms_by_keyword(keyword: str, page: int, page_size: int) -> list[dict]:
    """Search ontology term ID, name, description and URI for a keyword match.

    keyword may itself be an ID (e.g. "EO:0007403") or a free-text term.
    """
    keyword = escape_literal(keyword)
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX meaning:<http://purl.obolibrary.org/obo/IAO_0000115>\n"
        "PREFIX hasExactSynonym:<http://www.geneontology.org/formats/oboInOwl#hasExactSynonym>\n"
        "SELECT distinct ?Id (str(?name) AS ?Name) (str(?description) AS ?Description) (?term as ?URI)\n"
        f"{_from_clauses()}"
        "WHERE {   \n"
        "VALUES ?keyword {\n"
        f"    \"{keyword}\" \n"
        "  } \n"
        "    {?term meaning: ?description} UNION {BIND(\"\" AS ?description)}  \n"
        "  {?term rdfs:label ?name.} UNION  {?term hasExactSynonym: ?name.}\n"
        "    BIND(REPLACE(str(?term), '^.*(#|/)', \"\") AS ?Localname)\n"
        "   	BIND(REPLACE(?Localname, \"_\", \":\") as ?Id)     \n"
        "    BIND ( CONCAT(?description, ?name, ?Id) AS ?text)   \n"
        "  FILTER(REGEX(?text, ?keyword,\"i\"))\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_id_by_onto_term(onto_term: str, page: int, page_size: int) -> list[dict]:
    """ID of the ontology class whose rdfs:label exactly matches onto_term."""
    onto_term = escape_literal(onto_term)
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>\n"
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
        "\n"
        "SELECT DISTINCT ?id (?subject AS ?URI)\n"
        f"{_from_clauses()}"
        "WHERE { \n"
        " {\n"
        "  SELECT ?subject\n"
        "  WHERE\n"
        "  {\n"
        f"   ?subject rdfs:label \"{onto_term}\"^^xsd:string .\n"
        "   ?subject a owl:Class ."
        "  }    \n"
        " }\n"
        " BIND(REPLACE(str(?subject), '^.*(#|/)', \"\") AS ?localname)\n"
        " BIND(REPLACE(?localname, \"_\", \":\") as ?id).\n"
        "} "
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_onto_term_by_id(term_id: str, page: int, page_size: int) -> list[dict]:
    term_id = validate_token(term_id, field="id")
    term_pattern = escape_literal(token_as_regex(term_id.replace(":", "_")) + "$")
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
        "SELECT DISTINCT ?OntoTerm  (?subject AS ?URI)\n"
        f"{_from_clauses()}"
        "WHERE { \n"
        " {\n"
        "  SELECT ?subject\n"
        "  WHERE\n"
        "  {\n"
        "   ?subject rdfs:subClassOf ?o.\n"
        f"   FILTER REGEX(STR(?subject), \"{term_pattern}\")\n"
        "  } LIMIT 1\n"
        " }\n"
        " ?subject rdfs:label ?OntoTerm .\n"
        "}  "
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_ancestor_by_id(term_id: str, level: int, page: int, page_size: int) -> list[dict]:
    """N-level ancestors (rdfs:subClassOf chain) of an ontology term."""
    term_id = validate_token(term_id, field="id")
    term_pattern = escape_literal(token_as_regex(term_id.replace(":", "_")) + "$")
    i = 1
    pattern = ""
    while i < level:
        pattern += f"    ?ancestor{i} rdfs:subClassOf ?ancestor{i + 1}.\n"
        i += 1
    # The inner subquery resolves ?subject alone (LIMIT 1 is safe here: the
    # id should identify exactly one term) using a throwaway anchor
    # (?subject rdfs:subClassOf ?o — any parent at all, cheap+selective with
    # the id regex). The actual ancestor traversal happens *outside* that
    # limit, against the now-bound ?subject, so a term with multiple parents
    # still returns all of them — an earlier version limited the traversal
    # itself, which silently dropped ancestors for any multi-parent class.
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
        f"SELECT DISTINCT ?ancestorId  (?ancestor{i} AS ?uri)\n"
        f"{_from_clauses()}"
        " WHERE \n"
        " {     \n"
        "  { \n"
        "    SELECT ?subject\n"
        "    WHERE\n"
        "    {\n"
        "    	?subject rdfs:subClassOf ?o.          	\n"
        f"  		FILTER REGEX(STR(?subject), \"{term_pattern}\")\n"
        "    } LIMIT 1\n"
        "  }\n"
        "    ?subject rdfs:subClassOf ?ancestor1.\n"
        f"{pattern}"
        f"   BIND(REPLACE(str(?ancestor{i}), '^.*(#|/)', \"\") AS ?ancestorLocalname)\n"
        "   BIND(REPLACE(?ancestorLocalname, \"_\", \":\") as ?ancestorId)\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_descendants_by_id(term_id: str, level: int, page: int, page_size: int) -> list[dict]:
    """N-level descendants (rdfs:subClassOf chain) of an ontology term."""
    term_id = validate_token(term_id, field="id")
    term_pattern = escape_literal(token_as_regex(term_id.replace(":", "_")) + "$")
    i = 1
    pattern = ""
    while i < level:
        pattern += f"    ?descendent{i + 1} rdfs:subClassOf ?descendent{i}.\n"
        i += 1
    # Same two-phase restructuring as get_ancestor_by_id, but the throwaway
    # anchor for resolving ?subject is "a owl:Class" rather than "has a
    # parent": a root-level term (children but no parent of its own) is a
    # valid, common case here, and would otherwise never match.
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX owl: <http://www.w3.org/2002/07/owl#>\n"
        f"SELECT DISTINCT ?descendentId (?descendent{i} AS ?URI)\n"
        f"{_from_clauses()}"
        " WHERE \n"
        " {     \n"
        "  { \n"
        "    SELECT ?subject\n"
        "    WHERE\n"
        "    {\n"
        "    	?subject a owl:Class . \n"
        f"  		FILTER REGEX(STR(?subject), \"{term_pattern}\")\n"
        "    } LIMIT 1\n"
        "  }\n"
        "    ?descendent1 rdfs:subClassOf ?subject.\n"
        f"{pattern}"
        f"  ?descendent{i} a owl:Class .\n"
        f"   BIND(REPLACE(str(?descendent{i}), '^.*(#|/)', \"\") AS ?descendentLocalname)\n"
        "   BIND(REPLACE(?descendentLocalname, \"_\", \":\") as ?descendentId)\n"
        "}"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_onto_terms_associated_with_qtl(qtl_id: str, page: int, page_size: int) -> list[dict]:
    qtl_id = validate_token(qtl_id, field="qtlId")
    query = (
        "BASE <http://www.southgreen.fr/agrold/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        f"PREFIX qtl: <http://www.identifiers.org/gramene.qtl/{qtl_id}>\n"
        "SELECT DISTINCT ?Id (str(?Name) as ?Name) ?Association (?Concept AS ?URI)\n"
        f"{_from_clauses(ONTOLOGY_GRAPHS + ('http://purl.agrold.org/graph/qtl.annotations', 'http://purl.agrold.org/graph/gramene.qtl'))}"
        "WHERE\n"
        "{\n"
        "   qtl: ?relation ?Concept.\n"
        "   BIND(REPLACE(str(?relation), '^.*(#|/)', \"\") AS ?Association)\n"
        "   FILTER(! regex(?Association, \"Object\", \"i\"))\n"
        "   ?Concept rdfs:label ?Name\n"
        "   BIND(REPLACE(str(?Concept), '^.*(#|/)', \"\") AS ?ConceptLocalname)\n"
        "   BIND(REPLACE(?ConceptLocalname, \"_\", \":\") as ?Id)\n"
        "}\n"
        "ORDER BY ?Association"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def get_onto_terms_associated_with_protein(protein_id: str, page: int, page_size: int) -> list[dict]:
    protein_id = validate_token(protein_id, field="proteinId")
    # No FROM clause here, unlike this file's other queries: it previously
    # restricted the query to ONTOLOGY_GRAPHS (just the term-definition
    # graph), but a protein's own classification triples (e.g. classifiedWith
    # a GO term) live in its species' graph instead -- confirmed live that
    # restricting to ONTOLOGY_GRAPHS alone always returned zero rows for a
    # protein that does have GO associations. Querying the default (union)
    # graph finds them regardless of which species graph they're actually in.
    query = (
        "BASE <http://www.southgreen.fr/agrold/>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        f"PREFIX protein: <http://purl.uniprot.org/uniprot/{protein_id}>\n"
        "SELECT DISTINCT ?Id (str(?Name) as ?Name) ?Association (?Concept AS ?URI)\n"
        "WHERE\n"
        "{\n"
        "   protein: ?relation ?Concept.\n"
        "   BIND(REPLACE(str(?relation), '^.*(#|/)', \"\") AS ?Association)\n"
        "   FILTER(! regex(?Association, \"Object\", \"i\"))\n"
        "   ?Concept rdfs:label ?Name\n"
        "   BIND(REPLACE(str(?Concept), '^.*(#|/)', \"\") AS ?ConceptLocalname)\n"
        "   BIND(REPLACE(?ConceptLocalname, \"_\", \":\") as ?Id)\n"
        "}\n"
        "ORDER BY ?Association"
    )
    query = add_limit_offset(query, page, page_size)
    return execute_select(query)


def _get_onto_terms_associated_with_gene_sparql(gene_id: str) -> list[dict]:
    """GO/PO/TO terms for a gene's encoded protein(s), from AgroLD's own
    local SPARQL data rather than the external Gramene lookup.

    The original version of this query joined a gene directly to
    participates_in/located_in/has_function/expressed_in/expressed_at, with
    no bridge through its encoded protein -- confirmed live (2026-12-31,
    CLAUDE.md point 23) that participates_in/located_in/has_function have
    zero triples store-wide, and expressed_in/expressed_at exist but attach
    free-text UniProt "tissue specificity" comments to Proteins, not term
    IRIs, so none of the five ever matched.

    The real local path is gene -sio:SIO_010078-> protein -(any relation)->
    term, the same bridge genes.dao's own publications lookup uses. The
    relation itself varies by how a species' data was loaded (confirmed
    live: vocab:classifiedWith for Arabidopsis, rdfs:seeAlso for wheat, per
    querypatterns.ts's own comment) -- matching any predicate and filtering
    on the term's own IRI, the same predicate-agnostic style
    get_onto_terms_associated_with_protein already uses, is what actually
    finds them regardless. namespace/def are OPTIONAL: a term is still
    reported by id/name if either is missing on it. evidence_code isn't
    stored locally at all (confirmed live: the old vocab:evidence_code
    predicate this mirrors has zero triples store-wide) and isn't selected
    here; the tab already renders a missing key as blank (point 18).

    Known gap, not fixed here: this only finds terms for a gene that has a
    SIO_010078 link to a protein in the store. A gene with no such link
    (confirmed live for a sampled rice gene, and for the wheat transcripts
    querypatterns.ts's own pattern reaches, which aren't bridged from any
    gene via SIO_010078 either) returns nothing from this function --
    get_onto_terms_associated_with_gene still merges in Gramene's own
    result for those.
    """
    gene_id = validate_token(gene_id, field="geneId")
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "PREFIX meaning:<http://purl.obolibrary.org/obo/IAO_0000115>\n"
        "PREFIX oboInOwl:<http://www.geneontology.org/formats/oboInOwl#>\n"
        "PREFIX sio:<http://semanticscience.org/resource/>\n"
        f"PREFIX gene:<http://purl.agrold.org/resource/{gene_id}>\n"
        "SELECT DISTINCT (str(?id) as ?id) (str(?name) as ?name)"
        " (str(?namespace) as ?namespace) (str(?def) as ?def)\n"
        "WHERE {\n"
        "  gene: sio:SIO_010078 ?protein .\n"
        "  ?protein ?relation ?term .\n"
        "  FILTER(REGEX(STR(?term), \"/obo/(GO|PO|TO)_[0-9]+$\"))\n"
        "  ?term rdfs:label ?name .\n"
        "  BIND(REPLACE(STR(?term), '^.*(#|/)', \"\") AS ?localname)\n"
        "  BIND(REPLACE(?localname, \"_\", \":\") as ?id)\n"
        "  OPTIONAL { ?term oboInOwl:hasOBONamespace ?namespace }\n"
        "  OPTIONAL { ?term meaning: ?def }\n"
        "}"
    )
    return execute_select(query)


def get_onto_terms_associated_with_gene(gene_id: str) -> list[dict]:
    """Merge Gramene's GO/PO/TO annotations for a gene with AgroLD's own
    local SPARQL annotations, de-duplicated by term id.

    Mirrors OntologyDAO.getOntoTermsAssociatedWithGene.
    """
    results = list(get_onto_terms_associated_with_gene_gramene(gene_id))
    seen_ids = {term.get("id") for term in results if term.get("id") is not None}

    for term in _get_onto_terms_associated_with_gene_sparql(gene_id):
        if term.get("id") not in seen_ids:
            results.append(term)
            seen_ids.add(term.get("id"))

    return results
