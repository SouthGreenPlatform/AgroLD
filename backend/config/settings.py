import os
from pathlib import Path

from corsheaders.defaults import default_headers
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = os.environ.get("DJANGO_DEBUG", "false").lower() == "true"

# Outside of debug mode, an unset or placeholder DJANGO_SECRET_KEY must fail
# the app at startup rather than silently run with a key anyone can read in
# this repo's own history (the .env.example placeholder included) or guess.
_INSECURE_SECRET_KEYS = {"", "insecure-dev-key-change-me", "change-me-in-production"}
_secret_key = os.environ.get("DJANGO_SECRET_KEY", "")
if _secret_key in _INSECURE_SECRET_KEYS:
    if not DEBUG:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY must be set to a real, unique secret when "
            "DJANGO_DEBUG is not true: no insecure fallback or placeholder "
            "value is accepted outside of debug mode. For local "
            "development, set DJANGO_DEBUG=true instead. Otherwise, "
            "generate a real secret with: python -c \"from "
            "django.core.management.utils import get_random_secret_key as "
            'k; print(k())"'
        )
    _secret_key = "insecure-dev-key-change-me"
SECRET_KEY = _secret_key

# Same idea for ALLOWED_HOSTS: '*' is fine for local development, but an
# unset value must not silently become '*' once the app is actually
# running in production (DEBUG=false). Explicitly setting it to '*' is
# still allowed -- that is a deliberate operator choice, not a silent
# default.
_allowed_hosts_raw = os.environ.get("DJANGO_ALLOWED_HOSTS", "")
if not _allowed_hosts_raw:
    if not DEBUG:
        raise ImproperlyConfigured(
            "DJANGO_ALLOWED_HOSTS must be set (comma-separated) when "
            "DJANGO_DEBUG is not true: no '*' fallback is used outside of "
            "debug mode. For local development, set DJANGO_DEBUG=true "
            "instead. Otherwise, set it to the real host(s), e.g. "
            "DJANGO_ALLOWED_HOSTS=agrold.southgreen.fr"
        )
    _allowed_hosts_raw = "*"
ALLOWED_HOSTS = [h.strip() for h in _allowed_hosts_raw.split(",") if h.strip()]

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "corsheaders",
    "core",
    "genes",
    "proteins",
    "qtls",
    "pathways",
    "ontologies",
    "graphs",
    "llm",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# No relational database is used: AgroLD is served entirely from the
# Virtuoso RDF triplestore via SPARQL. Django's ORM/admin/auth are unused.
DATABASES = {}

USE_TZ = True
LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- AgroLD domain configuration -----------------------------------------
# Mirrors agrold.config.PropertiesBean from the legacy JSP app, but sourced
# from environment variables instead of Tomcat -D system properties.
SPARQL_ENDPOINT = os.environ.get(
    "SPARQL_ENDPOINT", "https://sparql.southgreen.fr/sparql/")
FACETED_SEARCH_URL = os.environ.get(
    "FACETED_SEARCH_URL", "https://sparql.southgreen.fr/fct/")
RF_LINK = os.environ.get("RF_LINK", "http://rf.southgreen.fr/")
AGROLD_INSTANCE = os.environ.get("AGROLD_INSTANCE", "")
API_VERSION = os.environ.get("API_VERSION", "3.0.0")
SPARQL_QUERY_TIMEOUT = int(os.environ.get("SPARQL_QUERY_TIMEOUT", "20"))

EUROPEPMC_SERVICE_URL = os.environ.get(
    "EUROPEPMC_SERVICE_URL", "https://www.ebi.ac.uk/europepmc/webservices/rest/search"
)
GRAMENE_GENES_URL = os.environ.get(
    "GRAMENE_GENES_URL", "http://data.gramene.org/v58/genes")

# --- LLM chat configuration (new /api/llm/ endpoint) ----------------------
# "anthropic", "openai", or "none"
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "none")
LLM_API_KEY = os.environ.get("LLM_API_KEY", "")
LLM_MODEL = os.environ.get("LLM_MODEL", "claude-sonnet-5")
# Only read for LLM_PROVIDER=openai: lets an OpenAI-compatible provider
# (Azure OpenAI, a self-hosted gateway, ILAAS, ...) be used instead of the
# real api.openai.com, by pointing this at that provider's own base URL.
LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "https://api.openai.com/v1")
# How long to wait (seconds) for the provider's chat completion request.
# 60s is plenty for the real OpenAI/Anthropic APIs, but some
# OpenAI-compatible providers (public-sector/institute-run endpoints in
# particular) are noticeably slower -- confirmed 60s wasn't enough for one
# such provider ("Albert", the French government's LLM API) to finish a
# SPARQL-query-generation reply.
LLM_TIMEOUT = int(os.environ.get("LLM_TIMEOUT", "60"))
# Per-IP rate limit for POST /api/llm/ (llm/views.py:LlmRateThrottle) -- the
# one endpoint on this otherwise-unthrottled, unauthenticated API that
# spends a paid, finite LLM_API_KEY on every call. DRF's rate-string format:
# "<count>/<second|minute|hour|day>".
LLM_RATE_LIMIT = os.environ.get("LLM_RATE_LIMIT", "20/hour")

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_PARSER_CLASSES": [
        "rest_framework.parsers.JSONParser",
    ],
    # No database/user model is configured (see DATABASES above) — the API
    # is entirely unauthenticated, mirroring the legacy app (whose Basic-auth
    # filter was registered but never wired to any endpoint).
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.AllowAny",
    ],
    # Avoid importing django.contrib.auth.models.AnonymousUser, which would
    # require the (unused, un-migrated) auth app to be installed.
    "UNAUTHENTICATED_USER": None,
    "DEFAULT_PAGINATION_CLASS": None,
    "EXCEPTION_HANDLER": "core.exceptions.agrold_exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    # No DEFAULT_THROTTLE_CLASSES on purpose: every other endpoint here is
    # deliberately open, public, read-only data (see CLAUDE.md). Only
    # llm/views.py:chat opts into throttling itself, via LlmRateThrottle.
    "DEFAULT_THROTTLE_RATES": {
        "llm": LLM_RATE_LIMIT,
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "AgroLD API",
    "DESCRIPTION": "REST API over the AgroLD plant genomics/agronomy knowledge graph.",
    "VERSION": API_VERSION,
    "SERVE_INCLUDE_SCHEMA": False,
}

CORS_ALLOWED_ORIGINS = [
    o.strip()
    for o in os.environ.get(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:3000,http://localhost:3001,http://localhost:5173,"
    ).split(",")
    if o.strip()
]
# The Vue dev server's port varies by environment (3000 by default, but
# whatever's free), and a frontend can also be reached through a tunnel
# (ngrok, etc.) whose hostname isn't known in advance. This API serves only
# public, read-only AgroLD data — the same fully open, unauthenticated
# surface as the original app (see core/exceptions.py) — so defaulting to
# allow-all here is a defensible tradeoff for not having to keep chasing
# origins by hand. Set CORS_ALLOW_ALL_ORIGINS=false and list explicit
# origins in CORS_ALLOWED_ORIGINS instead if that's not acceptable for your
# deployment.
CORS_ALLOW_ALL_ORIGINS = os.environ.get(
    "CORS_ALLOW_ALL_ORIGINS", "true").lower() == "true"

# The frontend's fetchApiJSON() (public/scripts/lib.js) always sends
# ngrok-skip-browser-warning, needed only when API_BASE_URL points at an
# ngrok tunnel -- but django-cors-headers' default allow-list doesn't
# include it, so every request preflight-fails (CORS
# HeaderDisallowedByPreflightResponse) even against a plain local/prod
# backend, regardless of CORS_ALLOW_ALL_ORIGINS above.
CORS_ALLOW_HEADERS = list(default_headers) + ["ngrok-skip-browser-warning"]
