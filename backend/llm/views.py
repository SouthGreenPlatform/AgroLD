import logging

from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .services import LlmNotConfiguredError, generate_reply

logger = logging.getLogger(__name__)


class LlmRateThrottle(AnonRateThrottle):
    """Per-IP rate limit for POST /api/llm/, the one endpoint on this
    otherwise-unthrottled API that spends a paid, finite LLM_API_KEY on
    every call. Rate configured via DEFAULT_THROTTLE_RATES["llm"]."""

    scope = "llm"


@api_view(["POST"])
@throttle_classes([LlmRateThrottle])
def chat(request):
    message = request.data.get("message", "")
    history = request.data.get("history", [])
    if not message:
        return Response({"error": "Missing required 'message' field"}, status=400)

    try:
        reply = generate_reply(message, history)
    except LlmNotConfiguredError as exc:
        return Response({"error": str(exc)}, status=503)
    except Exception as exc:  # upstream provider failure
        # The raw provider error can include request/response internals
        # (headers, endpoint URLs, occasionally part of the payload) that
        # aren't the client's to see -- logged server-side instead, same
        # principle as SparqlQueryError in core/exceptions.py.
        logger.error("LLM request failed: %s", exc)
        return Response({"error": "LLM request failed"}, status=502)

    return Response({"reply": reply})
