from rest_framework.decorators import api_view, throttle_classes
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .services import LlmNotConfiguredError, generate_reply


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
        return Response({"error": f"LLM request failed: {exc}"}, status=502)

    return Response({"reply": reply})
