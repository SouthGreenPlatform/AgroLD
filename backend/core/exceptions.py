from rest_framework.response import Response
from rest_framework.views import exception_handler

from core.sparql_client import SparqlQueryError
from core.sparql_safety import SparqlInputError


def agrold_exception_handler(exc, context):
    if isinstance(exc, SparqlInputError):
        # About the client's own input value (e.g. a malformed id) -- safe
        # to echo back, it names nothing about this app's internals.
        return Response({"error": "Invalid parameter", "detail": str(exc)}, status=400)
    if isinstance(exc, SparqlQueryError):
        # Only the open /api/sparql/ proxy sets expose_detail=True (the
        # query there is the client's own). Every DAO-built query keeps
        # its generated SPARQL text and raw Virtuoso error out of the
        # response -- core/sparql_client.py already logged them server-side.
        detail = str(exc) if exc.expose_detail else "An internal error occurred while querying the SPARQL endpoint."
        return Response({"error": "SPARQL query failed", "detail": detail}, status=502)
    return exception_handler(exc, context)
