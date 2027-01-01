"""
SPARQL execution helpers for the AgroLD Virtuoso triplestore.

This replaces agrold.webservices.dao.Utils from the legacy JSP/JAX-RS
backend. The original hand-rolled HTTP GET + manual TSV->JSON conversion is
replaced with SPARQLWrapper requesting Virtuoso's native SPARQL-JSON results
format, then flattening bindings into plain dicts of {var: value} — the
shape the DRF views hand back to the frontend.
"""
from __future__ import annotations

import logging
import re
from typing import Iterable

from django.conf import settings
from SPARQLWrapper import JSON as SPARQL_JSON
from SPARQLWrapper import SPARQLWrapper

from core.sparql_safety import SparqlInputError, escape_literal, validate_token

logger = logging.getLogger(__name__)


class SparqlQueryError(Exception):
    """Raised when a query against the Virtuoso endpoint fails.

    expose_detail controls whether core/exceptions.py is allowed to return
    this error's message to the client as-is. True only for the open
    /api/sparql/ passthrough proxy (execute_select_raw): there the query is
    the client's own, and Virtuoso's real error message is the whole point
    (SPARQL Editor debugging). False (default, used by execute_select) for
    every DAO-built query, whose generated SPARQL text and raw Virtuoso
    error are internal implementation detail the client didn't ask for and
    can't act on -- logged here instead, never returned over HTTP.
    """

    def __init__(self, message: str, *, expose_detail: bool = False) -> None:
        super().__init__(message)
        self.expose_detail = expose_detail


# SPARQL 1.1 Update operation keywords. A query containing any of these as
# a standalone word is rejected by is_read_only_query — matched loosely
# (word-boundary, case-insensitive, ignoring string/IRI context) because a
# false positive here only costs a legitimate query a 400, while a false
# negative would let a write through the open /api/sparql/ proxy.
_UPDATE_KEYWORDS_RE = re.compile(
    r"\b(INSERT|DELETE|LOAD|CLEAR|CREATE|DROP|COPY|MOVE|ADD)\b", re.IGNORECASE
)


def is_read_only_query(query: str) -> bool:
    """Reject anything that isn't a read-only SPARQL query (SELECT/ASK/
    CONSTRUCT/DESCRIBE) — used to guard the open /api/sparql/ proxy, which
    takes a client-supplied query with no other validation."""
    return not _UPDATE_KEYWORDS_RE.search(query)


# Bounds (seconds) for a client-supplied timeout override (e.g. from the
# SPARQL Editor's "Execution timeout" field via the /api/sparql/ proxy).
# Prevents an arbitrarily large value from tying up a worker indefinitely.
MIN_QUERY_TIMEOUT = 1
MAX_QUERY_TIMEOUT = 60


def clamp_timeout_ms(value: str | None, default_seconds: int) -> int:
    """Parse a client-supplied timeout (milliseconds) into clamped seconds."""
    if not value:
        return default_seconds
    try:
        seconds = int(value) / 1000
    except (TypeError, ValueError):
        return default_seconds
    return max(MIN_QUERY_TIMEOUT, min(MAX_QUERY_TIMEOUT, round(seconds)))


# How much longer the client socket timeout is given than Virtuoso's own
# execution timeout. Confirmed live (production endpoint, "list of graphs"
# pattern): when Virtuoso hits its own timeout, it doesn't just drop the
# connection -- it gracefully aborts execution and sends back a (possibly
# empty) partial result, which takes a little longer than the timeout
# value itself (observed ~2s of extra network/serialization time). With
# both timeouts set to the exact same value, as before, our client's own
# socket timeout fires first essentially every time, turning Virtuoso's
# graceful partial response into a hard "read operation timed out"
# exception -- surfaced to the end user as a 502, even though Virtuoso
# itself handled the request fine.
_CLIENT_TIMEOUT_BUFFER_SECONDS = 10


def _client(endpoint: str | None = None, timeout: int | None = None) -> SPARQLWrapper:
    timeout_seconds = timeout or settings.SPARQL_QUERY_TIMEOUT
    wrapper = SPARQLWrapper(endpoint or settings.SPARQL_ENDPOINT)
    wrapper.setReturnFormat(SPARQL_JSON)
    # Client-side socket timeout: Django won't hang past this even if
    # Virtuoso never responds. Kept longer than Virtuoso's own timeout
    # below, see _CLIENT_TIMEOUT_BUFFER_SECONDS.
    wrapper.setTimeout(timeout_seconds + _CLIENT_TIMEOUT_BUFFER_SECONDS)
    # Virtuoso's own SPARQL-protocol extension parameter (milliseconds):
    # tells Virtuoso itself to abort query *execution* past this budget,
    # rather than just burning server CPU after our client gives up.
    # Mirrors Utils.executeSparqlQuery's hardcoded `&timeout=20000` in the
    # legacy Java app.
    wrapper.addParameter("timeout", str(timeout_seconds * 1000))
    return wrapper


def flatten_bindings(sparql_json_results: dict) -> list[dict]:
    """Turn a SPARQL-JSON results document into a list of flat {var: value} dicts."""
    bindings = sparql_json_results.get("results", {}).get("bindings", [])
    return [{key: cell.get("value") for key, cell in row.items()} for row in bindings]


def execute_select(query: str, endpoint: str | None = None, timeout: int | None = None) -> list[dict]:
    """Run a SPARQL SELECT query and return flattened result rows."""
    wrapper = _client(endpoint, timeout)
    wrapper.setQuery(query)
    try:
        results = wrapper.query().convert()
    except Exception as exc:  # network errors, timeouts, malformed queries, ...
        logger.error("SPARQL query failed (query=%r): %s", query, exc)
        raise SparqlQueryError(str(exc)) from exc
    return flatten_bindings(results)


def execute_select_raw(query: str, endpoint: str | None = None, timeout: int | None = None) -> dict:
    """Run a SPARQL SELECT query and return the raw SPARQL-JSON results document.

    Used by the /api/sparql/ passthrough proxy, which mirrors the original
    Java API's open query endpoint.
    """
    if not is_read_only_query(query):
        raise SparqlInputError("Only read-only SPARQL queries (SELECT/ASK/CONSTRUCT/DESCRIBE) are allowed")
    wrapper = _client(endpoint, timeout)
    wrapper.setQuery(query)
    try:
        return wrapper.query().convert()
    except Exception as exc:
        # expose_detail=True: this query is the client's own (the open
        # proxy), so Virtuoso's real error is useful debugging info for
        # them, not an internal-implementation leak -- see SparqlQueryError.
        raise SparqlQueryError(str(exc), expose_detail=True) from exc


def add_limit_offset(query: str, page: int, page_size: int) -> str:
    """Append LIMIT/OFFSET clauses. Mirrors Utils.addLimitAndOffset: page is a
    page *number*, not a raw offset — offset = page_size * page."""
    if page_size and page_size > 0:
        query += f"\nLIMIT {page_size}"
        if page >= 0:
            query += f"\nOFFSET {page_size * page}"
    return query


def types_union(subject: str, type_uris: Iterable[str]) -> str:
    """Build a `{subject a <type>} UNION {subject a <type2>} ...` block.

    Mirrors Utils.getTypesOptionsAsSparql — a workaround for AgroLD entities
    being typed under more than one URI across data sources.
    """
    clauses = [f"{{{subject} a <{uri}>}}\n" for uri in type_uris]
    return "union\n".join(clauses)


# sio:SIO_000558 ("is orthologous to") and sio:SIO_000630 ("is paralogous
# to"), from the SIO ontology's public OWL release -- both symmetric
# properties, confirmed live to be asserted in both directions already.
_ORTHOLOGY_RELATION_CLAUSES = {
    "ortholog": '{ %s sio:SIO_000558 ?other . BIND("ortholog" AS ?Relation) }',
    "paralog": '{ %s sio:SIO_000630 ?other . BIND("paralog" AS ?Relation) }',
}


def orthology_relation_block(subject: str, relation: str | None) -> str:
    """Build the orthology/paralogy UNION branch(es) for `subject` (an
    already-prefixed SPARQL term, e.g. "gene:" or "?gene"), restricted to
    the requested relation ("ortholog" or "paralog"); any other value
    (including None) returns both relations UNIONed together. Shared by
    genes.dao and proteins.dao's Orthology-tab queries.
    """
    clause = _ORTHOLOGY_RELATION_CLAUSES.get(relation)
    if clause:
        return clause % subject
    return " UNION ".join(c % subject for c in _ORTHOLOGY_RELATION_CLAUSES.values())


# keyword_search's ?graph binding is the named graph a matched triple lives
# in, e.g. http://purl.agrold.org/graph/species/3702 -- AgroLD stores each
# species' data in its own graph, named after its NCBI Taxonomy id. Not every
# graph follows this convention (ontology/pathway graphs don't), so this is
# matched rather than assumed.
_SPECIES_GRAPH_RE = re.compile(r"^https?://purl\.agrold\.org/graph/species/(\d+)$")


def resolve_species_names(graph_iris: Iterable[str]) -> dict[str, str]:
    """Resolve AgroLD per-species named-graph IRIs to their species' common
    name, via the NCBITaxon ontology's rdfs:label (e.g. graph
    .../species/3702 -> "Arabidopsis thaliana", confirmed against the
    NCBITaxon_<id> OWL class Virtuoso already holds). Graphs that aren't a
    species graph, or whose taxon id has no NCBITaxon entry, are left out of
    the returned mapping; callers fall back to the raw graph IRI for those.
    """
    ids = sorted({match.group(1) for g in graph_iris if g and (match := _SPECIES_GRAPH_RE.match(g))})
    if not ids:
        return {}
    values = " ".join(f'"{i}"' for i in ids)
    query = (
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "SELECT ?id ?label WHERE {\n"
        f"  VALUES ?id {{ {values} }}\n"
        '  BIND(IRI(CONCAT("http://purl.obolibrary.org/obo/NCBITaxon_", ?id)) AS ?taxon)\n'
        "  ?taxon rdfs:label ?label .\n"
        "}"
    )
    rows = execute_select(query)
    return {f"http://purl.agrold.org/graph/species/{row['id']}": row["label"] for row in rows}


def _taxon_graph_filter(taxon_ids: Iterable[str] | None) -> str:
    """FILTER clause restricting keyword_search's ?g binding to the named
    graphs of the given NCBI taxon ids (the frontend's species/group
    selector), or "" when no scope is set (no filter, searches every
    graph as before). Re-validates each id with validate_token even
    though callers already do (core.sparql_safety.parse_taxon_ids): this
    is the actual interpolation point, so it must not trust its caller.
    """
    ids = [validate_token(t, field="taxonId") for t in (taxon_ids or [])]
    if not ids:
        return ""
    graphs = ", ".join(f"<http://purl.agrold.org/graph/species/{i}>" for i in ids)
    return f"    FILTER(?g IN ({graphs}))\n"


def keyword_search(
    keyword: str,
    type_uris: Iterable[str],
    page: int,
    page_size: int,
    taxon_ids: Iterable[str] | None = None,
) -> list[dict]:
    """Full-text keyword search across entities restricted to the given rdf:types.

    Mirrors Utils.getEntitiesByKeyWord: uses Virtuoso's free-text index
    (bif:contains) with a boolean AND over whitespace-separated tokens,
    ranked by Virtuoso's IRI rank. `taxon_ids`, when given, restricts
    results to those species' named graphs (AgroLD's species/group scope
    selector) -- see _taxon_graph_filter.
    """
    tokens = [escape_literal(t.upper()) for t in keyword.split()]
    if not tokens:
        # An empty/whitespace-only keyword turns into `?o1 bif:contains '("")'`,
        # which Virtuoso rejects outright (XM028: "phrase consists of noise
        # words exclusively") -- a 502 with no useful detail for the client,
        # not a search result. Reject it the same way sparql_safety.py
        # rejects any other unsafe/unusable client-supplied value.
        raise SparqlInputError("keyword must not be empty")
    keywords_query = "'(\"" + '" AND "'.join(tokens) + "\")'"
    keywords_list = "('" + "', '".join(tokens) + "')"

    query = (
        "PREFIX rdf:<http://www.w3.org/1999/02/22-rdf-syntax-ns#>\n"
        "PREFIX rdfs:<http://www.w3.org/2000/01/rdf-schema#>\n"
        "select distinct ?Id ,?s1 as ?URI, ?g as ?graph, "
        f"(bif:search_excerpt (bif:vector {keywords_list}, group_concat(distinct ?o1;separator=\" ; \"))) as ?keyword_reference \n"
        "where {{{ \n"
        "select ?Id, ?s1, ?t, (?sc * 3e-1) as ?sc, ?o1, (sql:rnk_scale (<LONG::IRI_RANK> (?s1))) as ?rank, ?g \n"
        "where  \n"
        "  { \n"
        "    quad map virtrdf:DefaultQuadMap \n"
        "    { \n"
        "      graph ?g \n"
        "      { \n"
        "         ?s1 ?s1textp ?o1 .\n"
        f"        ?o1 bif:contains  {keywords_query}  option (score ?sc)  .\n"
        "      }\n"
        "     }\n"
        f"{types_union('?s1', type_uris)}"
        f"{_taxon_graph_filter(taxon_ids)}"
        "	BIND(REPLACE(str(?s1), '^.*(#|/)', \"\") AS ?Id)\n"
        "  }\n"
        " order by desc (?sc * 3e-1 + sql:rnk_scale (<LONG::IRI_RANK> (?s1)))  "
    )
    query = add_limit_offset(query, page, page_size) + "}}}"
    rows = execute_select(query)
    # Show the species name instead of the raw graph IRI where resolvable
    # (frontend request: the "graph" column was unreadable to end users).
    species_names = resolve_species_names(row.get("graph") for row in rows)
    for row in rows:
        label = species_names.get(row.get("graph"))
        if label:
            row["graph"] = label
    return rows
