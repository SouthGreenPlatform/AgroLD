"""
Guards against SPARQL injection when embedding client-supplied values into
SPARQL query text built by string interpolation (see dao.py modules).

SPARQLWrapper has no parameterized-query API, so every dao.py builds its
SPARQL by f-string/concat. These helpers are the single place that decides
whether a given value is safe to embed, and raise SparqlInputError (mapped
to HTTP 400 by core.exceptions.agrold_exception_handler) when it isn't.
"""
from __future__ import annotations

import re

# Identifiers (gene/protein/QTL/ontology ids, graph local names, ...) used
# either inside a SPARQL string literal or as a bare suffix/CURIE local part
# (not wrapped in quotes or angle brackets). Every id format actually seen
# in AgroLD data (e.g. "Os01g0100200", "GO:0003824", "P0C127",
# "qtl.annotations") fits this charset; anything outside it is rejected
# rather than escaped, since it has no legitimate reason to appear here.
#
# `.` is deliberately allowed (some ids contain it) but is NOT SPARQL/regex
# safe on its own: it's still a regex wildcard. A caller that embeds a
# validate_token() result inside a REGEX(...) pattern — rather than
# comparing it with plain string equality — must escape it first with
# token_as_regex() below.
_TOKEN_RE = re.compile(r"^[\w:.\-]+$")

# Characters forbidden inside a SPARQL/RFC 3987 IRIREF (<...>): control
# chars, whitespace and the IRIREF-reserved set. Rejecting these is enough
# to stop a value from closing the `<` early, independent of IRI validity
# otherwise (full IRI parsing is intentionally not attempted here).
_IRI_FORBIDDEN_RE = re.compile(r'[\x00-\x20<>"{}|\\^`]')


class SparqlInputError(ValueError):
    """A client-supplied value is unsafe to embed in a SPARQL query."""


def validate_token(value: str, *, field: str = "value") -> str:
    """Validate an identifier embedded unquoted (CURIE local part or IRI
    suffix) against a strict allow-list.

    Raises SparqlInputError if `value` contains anything outside
    `[\\w:.\\-]`. Uses fullmatch, not match: with a `match()`-style
    anchored pattern, Python's trailing `$` matches just before a final
    "\\n", so e.g. "GO:0003824\\n" would otherwise pass and that raw
    newline would land in the generated SPARQL.
    """
    if not value or not _TOKEN_RE.fullmatch(value):
        raise SparqlInputError(f"Invalid {field}: {value!r}")
    return value


def token_as_regex(value: str) -> str:
    """Escape a value that has already passed validate_token for use
    inside a SPARQL REGEX(...) pattern.

    validate_token's charset allows '.', which is a regex metachar (any
    character) rather than a literal dot — without this, a validated id
    like "P0.127" would, as a REGEX pattern, also match "P0C127". Only
    call this on an already-validated token; it does not itself validate.
    """
    return value.replace(".", "\\.")


def validate_iri(value: str, *, field: str = "uri") -> str:
    """Validate a full IRI before embedding it inside `<...>`.

    Raises SparqlInputError if `value` contains a character that could
    close the IRIREF early or inject query structure.
    """
    if not value or _IRI_FORBIDDEN_RE.search(value):
        raise SparqlInputError(f"Invalid {field}: {value!r}")
    return value


def escape_literal(value: str) -> str:
    """Escape a value for embedding inside a SPARQL string literal.

    Safe for both "..." and '...' literals: backslash and both quote
    characters are escaped (SPARQL ECHAR), and raw control characters
    (illegal in a single-line string literal) are stripped.
    """
    value = value.replace("\\", "\\\\").replace('"', '\\"').replace("'", "\\'")
    return re.sub(r"[\x00-\x1f]", "", value)


def parse_taxon_ids(raw: str | None) -> list[str]:
    """Parse an optional comma-separated "taxonIds" query param (the
    species/group scope from the frontend's species selector) into a
    validated list of NCBI taxon ids.

    Each id goes through validate_token, since core.sparql_client.
    keyword_search embeds it unquoted in a species graph IRI
    (<http://purl.agrold.org/graph/species/{taxon_id}>) -- a blank or
    whitespace-only entry is dropped rather than rejected, so a trailing
    comma or stray space doesn't 400 the whole request.
    """
    if not raw:
        return []
    return [validate_token(t.strip(), field="taxonId") for t in raw.split(",") if t.strip()]
