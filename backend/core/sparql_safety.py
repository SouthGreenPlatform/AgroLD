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
_TOKEN_RE = re.compile(r"^[\w:.\-]+$")

# Characters forbidden inside a SPARQL/RFC 3987 IRIREF (<...>): control
# chars, whitespace and the IRIREF-reserved set. Rejecting these is enough
# to stop a value from closing the `<` early, independent of IRI validity
# otherwise (full IRI parsing is intentionally not attempted here).
_IRI_FORBIDDEN_RE = re.compile(r'[\x00-\x20<>"{}|\\^`]')


class SparqlInputError(ValueError):
    """A client-supplied value is unsafe to embed in a SPARQL query."""


def validate_token(value: str, *, field: str = "value") -> str:
    """Validate an identifier embedded unquoted (CURIE local part, IRI
    suffix, or regex pattern) against a strict allow-list.

    Raises SparqlInputError if `value` contains anything outside
    `[\\w:.\\-]`, which also makes the result safe to drop straight into a
    REGEX pattern (no SPARQL or regex metacharacters are allowed through).
    """
    if not value or not _TOKEN_RE.match(value):
        raise SparqlInputError(f"Invalid {field}: {value!r}")
    return value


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
