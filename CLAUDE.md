# AgroLD — technical guide

AgroLD is an RDF knowledge-graph platform (plant genomics: genes,
proteins, QTLs, pathways, ontology terms) queried via SPARQL against a
Virtuoso triplestore. Production instance:
https://agrold.southgreen.fr/. This Django/DRF backend is a Python
rewrite of the historical Java/JSP backend (`agrold.webservices.*`); the
DAOs deliberately keep the same SPARQL shape as the original, often with
comments flagging deviations and corrections.

## Tech stack

**Backend** (`backend/`, the only application code present):
- Python 3.11, Django 5.2 LTS + Django REST Framework 3.18 (see
  `backend/requirements.txt` for all version bounds). Upgraded from
  Django 4.2/DRF 3.14 on 2027-01-01 — see *Technical debt* point 10 for
  the security advisories this fixed. Kept on Django's 5.2 LTS track
  (supported until ~2028-04) rather than jumping to 6.x: production's
  `python:3.11-slim` base image caps Django at the 5.x line (6.0+
  requires Python 3.12+), confirmed via `pip index versions django
  --python-version 3.11`.
- `drf-spectacular` for the OpenAPI schema (`/api/openapi.json`),
  `django-cors-headers`, `SPARQLWrapper` for SPARQL access, `requests`
  for external integrations, `gunicorn` in prod, `python-dotenv` to load
  `.env`.
- No relational database: `DATABASES = {}` in `config/settings.py`.
  Django's ORM, admin and auth are unused — Django only serves as an
  HTTP/routing layer on top of SPARQL. Consequence for tests:
  `django.test.TestCase` fails (`ImproperlyConfigured:
  settings.DATABASES is improperly configured`, verified) because it
  tries to open a test transaction; any test suite must use
  `django.test.SimpleTestCase` instead (or mock
  `core.sparql_client.execute_select`).
- No tests (`find . -iname '*test*'` returns nothing), no lockfile
  (`requirements.txt` only, no committed venv).

**Frontend** (`frontend/`) — **imported into this repo on 2026-12-17**
(flat import, no history, from
https://github.com/SouthGreenPlatform/agrold-new-frontend@`SparQL-LLM`,
until then the active working branch of a separate repo). The old repo
still exists on GitHub, not archived, left as historical reference
pending a decision:
- Vue 3.5 + Vite 6 + TypeScript + Vue Router 4 + Pinia, ESLint/oxlint +
  Prettier, npm (`package-lock.json` present).
- Contains `src/views/ChatPage.vue`, `src/components/advanced-search/`,
  `src/views/SparqlEditor.vue`.

## Architecture & data flow

Each Django app (`genes`, `proteins`, `qtls`, `pathways`, `ontologies`,
`graphs`) follows the same three-layer pattern:

```
urls.py  →  views.py (@api_view DRF, reads query params)  →  dao.py (builds SPARQL, executes, flattens)
```

- `core/sparql_client.py` is the single entry point to Virtuoso:
  `execute_select`/`execute_select_raw` run a query via
  `SPARQLWrapper`, with a double timeout (client socket timeout +
  Virtuoso's native `timeout` parameter in ms, so Virtuoso itself
  abandons execution). `flatten_bindings` flattens SPARQL-Results JSON
  into `list[dict]`. Shared helpers: `add_limit_offset` (SPARQL
  pagination), `types_union` (multi-`rdf:type` filter),
  `keyword_search` (Virtuoso full-text search via `bif:contains`).
- SPARQL queries are built by **string concatenation/f-strings** in
  each `dao.py`: no parameterized queries, no escaping of user values
  before insertion into the SPARQL text (see *Technical debt* below —
  the single most important thing to know before touching a DAO).
- Pagination: a convention inherited from the Java app, `page` (page
  number, default 0) and `pageSize` (default 10) — handled by
  `core/pagination.py`, not DRF's standard paginator
  (`DEFAULT_PAGINATION_CLASS = None`).
- Open SPARQL proxy: `GET /api/sparql/?query=<SPARQL>&timeout=<ms>`
  (`graphs/views.py:sparql_proxy`) executes a client-supplied SPARQL
  query **as-is** against Virtuoso, with no authentication and no
  restriction to `SELECT`. Deliberate (parity with the original Java
  API, which was already fully open), but worth keeping in mind.
- `POST /api/llm/` is the only feature with no legacy equivalent:
  `llm/services.py` picks a provider (`anthropic`/`openai`/`none` via
  `LLM_PROVIDER`), detects an AgroLD entity in the message (a literal
  URI, or a keyword search via `keyword_search`), fetches its Concise
  Bounded Description (`graphs.dao.get_iri_description`) to enrich the
  system prompt, then calls the provider's REST API directly with
  `requests` (no official SDK). This endpoint has neither auth nor DRF
  throttling (`DEFAULT_THROTTLE_CLASSES` absent): anyone can consume
  `LLM_API_KEY` without limit. The `history[].role` field comes from
  the client with no validation — on the `_generate_openai` side, a
  caller can therefore inject a `role: "system"` message into the
  conversation sent to the provider.
- No authentication anywhere (`DEFAULT_AUTHENTICATION_CLASSES = []`,
  `AllowAny` everywhere) and CORS open by default
  (`CORS_ALLOW_ALL_ORIGINS=true`): the API only serves public,
  read-only data, the same surface as the original app.
- **The frontend doesn't go entirely through this backend.** Its
  `.env.example` defines `VITE_API_BASE_URL` (this Django API, default
  `http://localhost:8000`) but also `VITE_SPARQL_ENDPOINT_URL`: the
  SPARQL Editor and the Advanced Search modals' mini-descriptions query
  Virtuoso **directly** from the browser, bypassing `/api/sparql/` and
  `/api/describe/`. `VITE_FACETED_URL`/`VITE_REL_FINDER_URL` point to
  the same external tools as `FACETED_SEARCH_URL`/`RF_LINK` on the
  Django side — these two backend variables only exist to republish
  them under `/api/` so the frontend can read them once; Django itself
  never calls them.
- Errors: `core/exceptions.py` converts any `SparqlQueryError` into a
  `502` response, everything else goes through DRF's default handler.

## Key commands

No committed venv; install dependencies before running anything:

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # then adjust SPARQL_ENDPOINT etc.
python manage.py runserver
```

`.env.example` ships with `DJANGO_DEBUG=false` on purpose (see point 8):
set it to `true` in your own `.env` for local development, or
`manage.py` refuses to start at all outside of debug mode unless
`DJANGO_SECRET_KEY`/`DJANGO_ALLOWED_HOSTS` are both set to real values.

All the commands below were run for this analysis (throwaway venv,
`backend/.env` copied from `.env.example`):
- `python manage.py check` → `System check identified no issues`.
- `python manage.py runserver` starts, and `GET /api/` correctly
  returns the index JSON described in `core/views.py` — **and does
  actually reach the production Virtuoso endpoint** as soon as any
  route queries SPARQL (`SPARQL_ENDPOINT` defaults to
  `sparql.southgreen.fr`, not a local mock): without a `.env` pointing
  at a test instance, running the server locally already queries
  production.
- **No `migrate`**: `DATABASES = {}`, there are no migrations to apply.
- **Tests**: none exist; `python manage.py test` will find nothing.
  See *Tech stack* for the `SimpleTestCase` constraint to respect when
  writing the first tests.
- **Prod build**: `backend/Dockerfile` (Python 3.11-slim →
  `collectstatic` → `gunicorn config.wsgi:application --bind
  0.0.0.0:8000 --workers 3`). No `docker-compose.yml` in the repo.
- **Frontend** (`frontend/`, imported into this repo on 2026-12-17, see
  *Tech stack*):
  ```bash
  cd frontend
  npm install
  cp .env.example .env   # VITE_API_BASE_URL=http://localhost:8000 to point at the local backend
  npm run dev             # Vite, port 5173 by default
  npm run build            # prod — verified, succeeds (only pre-existing
                            #   CSS warnings, vendor IE hacks)
  npm run lint             # oxlint + eslint
  npm run type-check       # vue-tsc --build -- the real type-check; `vue-tsc
                            #   --noEmit` is a no-op under this repo's root
                            #   tsconfig.json (project references, "files":
                            #   []) and silently checks nothing (see point 28).
                            #   9 known pre-existing errors on main, unrelated
                            #   to Advanced Search.
  ```

## Configuration & environment variables

Reference file: `backend/.env.example` (copy to `backend/.env`, read
via `python-dotenv` in `config/settings.py`).

| Variable | Role |
|---|---|
| `DJANGO_SECRET_KEY` | Django secret key. Outside of debug mode (see point 8), an unset or placeholder value (`insecure-dev-key-change-me`/`change-me-in-production`) makes the app refuse to start — no silent insecure fallback. |
| `DJANGO_DEBUG` | `true`/`false`. |
| `DJANGO_ALLOWED_HOSTS` | Comma-separated list. Outside of debug mode, an unset value makes the app refuse to start — no silent `*` fallback (see point 8). |
| `SPARQL_ENDPOINT` | Virtuoso endpoint queried by `core/sparql_client.py`. Defaults to `https://sparql.southgreen.fr/sparql/`. |
| `FACETED_SEARCH_URL` | Faceted search URL, exposed as-is by `/api/` (`core/views.py`). |
| `RF_LINK` | Relation Finder URL, same idea. |
| `AGROLD_INSTANCE` | Instance label, shown on `/api/`. |
| `API_VERSION` | Displayed version (API root + OpenAPI schema). |
| `SPARQL_QUERY_TIMEOUT` | Default timeout (seconds) for SPARQL queries. |
| `EUROPEPMC_SERVICE_URL`, `GRAMENE_GENES_URL` | External integrations (`core/external_services.py`). |
| `CORS_ALLOWED_ORIGINS`, `CORS_ALLOW_ALL_ORIGINS` | CORS; allow-all by default (public read-only API, see above). |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | SPARQL chat provider (`anthropic`/`openai`/`none`), API key, model. |

## Technical debt / points of attention

1. **✅ Fixed (2026-12-17) — Systemic SPARQL injection.** All client
   values interpolated into a SPARQL query now go through
   `backend/core/sparql_safety.py` before assembly: `validate_token`
   (strict allow-list, for identifiers inserted outside quotes — IRI
   suffixes, `PREFIX`, `REGEX` patterns), `validate_iri` (rejects
   characters that would close a `<...>` early, for full client-supplied
   IRIs such as `geneUri`) and `escape_literal` (escapes `\`/`"`/`'`,
   for free text inserted into a `"..."` literal, e.g. keyword search).
   A rejected value raises `SparqlInputError`, converted into a **400
   JSON** response by `core/exceptions.py` (not a 500). Applied to every
   identified interpolation point: each `dao.py` (`genes`, `proteins`,
   `qtls`, `pathways`, `ontologies`, `graphs`) and the shared helper
   `core/sparql_client.py:keyword_search`. The id lookups that filtered
   with an unanchored `REGEX` (`genes.get_gene_labels`,
   `proteins.get_protein_labels`, `genes.get_publications_of_gene_by_id`,
   `genes.get_genes_by_pathway_id`) are now anchored (`^...$`) as part
   of this, which also fixes the old "substring wrongly matches" point
   (former point 5). Verified with tests (`core/tests.py`) and with real
   queries against the dev server (injection attempt on `geneUri` →
   400, non-numeric `chromosomeStart` → 400).
   **Follow-up from a Copilot review (2026-12-17), two further fixes**:
   (a) `validate_token` used `re.match` — `$` in that pattern also
   matches just before a trailing `\n`, so `"id\n"` passed validation
   and the raw `\n` ended up in the generated SPARQL; switched to
   `fullmatch`. (b) `validate_token` allows `.`, which remains a regex
   wildcard once the token is inserted into a `REGEX(...)` — an
   `onto_id`/`term_id` containing a dot could therefore match more
   broadly than intended (a validated `"P0.127"` also matched
   `"P0C127"`). New helper `token_as_regex()` that escapes the dot;
   composed with `escape_literal()` everywhere an id is inserted into a
   suffix `REGEX` pattern (`proteins.get_proteins_id_associated_with_onto_id`,
   `qtls.get_qtl_id_associated_with_onto_id`,
   `ontologies.get_onto_term_by_id`/`get_ancestor_by_id`/
   `get_descendants_by_id`). The 4 exact-match id lookups
   (`genes.get_genes_by_pathway_id`, `genes.get_gene_labels`,
   `genes.get_publications_of_gene_by_id`, `proteins.get_protein_labels`)
   no longer use `REGEX` at all: replaced with a string equality
   (`FILTER(STR(?id) = "...")`), which removes the problem at the root
   for those cases rather than working around it.
   **Remaining limitation**: `chromosome_num`/`graph_local_name` go
   through `validate_token`, i.e. an allow-list — not a formal proof of
   no bypass in a SPARQL context these helpers didn't anticipate; any
   new interpolation added to a `dao.py` must explicitly pick the right
   helper (`validate_token`/`validate_iri`/`escape_literal`, plus
   `token_as_regex` if the value ends up in a `REGEX` pattern) before
   going into an f-string.
2. **✅ Fixed (2026-12-17) — Open SPARQL proxy.** `graphs/views.py:
   sparql_proxy` now goes through
   `core/sparql_client.py:is_read_only_query` before sending the query
   to Virtuoso: any query containing `INSERT`/`DELETE`/`LOAD`/`CLEAR`/
   `CREATE`/`DROP`/`COPY`/`MOVE`/`ADD` (whole word, case-insensitive)
   is rejected with a 400. **Defense in depth, not an absolute
   guarantee** (a keyword hidden in a SPARQL comment or an unusual
   construct could in theory slip through) — it does not replace a
   write restriction on the Virtuoso side itself, which still needs to
   be checked.
3. **✅ Fixed — `POST /api/llm/` had no auth, throttling, or
   `history[].role` validation**, detailed in *Architecture & data
   flow*.
   - **2026-12-21**: `history[].role` injection fixed —
     `llm/services.py:_sanitize_history()` coerces any role other than
     `"user"`/`"assistant"` (in particular a client-supplied `"system"`)
     down to `"user"` before the history reaches either provider, so a
     caller can no longer inject an extra system-role message into the
     conversation sent upstream.
   - **2026-12-29**: unlimited `LLM_API_KEY` consumption fixed —
     `llm/views.py:LlmRateThrottle` (a scoped `AnonRateThrottle`, rate
     configured via `LLM_RATE_LIMIT`/`DEFAULT_THROTTLE_RATES["llm"]`,
     default `20/hour`) throttles `POST /api/llm/` per IP; no
     `DEFAULT_THROTTLE_CLASSES` was added globally, since every other
     endpoint is deliberately open public read-only data. Verified live:
     with `LLM_RATE_LIMIT=2/hour`, a 3rd request from the same IP within
     the window gets a `429` (`"Request was throttled. Expected
     available in N seconds."`), independent of `LLM_PROVIDER`/whether
     the request would otherwise have succeeded. Covered by
     `llm/tests.py` (`SimpleTestCase`, `generate_reply` mocked so the
     tests never make a real call to whatever provider
     `LLM_PROVIDER`/`LLM_API_KEY` point at). **Known limitation**: the
     throttle's cache backend is Django's default (in-process
     `LocMemCache`, no `CACHES` setting configured) — fine for the
     single-process dev server, but under `gunicorn --workers 3` (see
     *Key commands*) each worker holds its own independent counter, so
     the effective ceiling in prod is up to ~3× the configured rate
     rather than a single global count; a shared cache (e.g. Redis)
     would be needed for an exact cross-worker limit, not currently set
     up.
   - Authentication on this endpoint is still out of scope, matching
     the rest of this public API's "no auth anywhere" design (see
     *Architecture & data flow*); throttling bounds the cost of that
     for this specific endpoint rather than changing the model.
4. **✅ Fixed (2026-12-17) — Unbounded request sizes.**
   - `core/pagination.py:get_pagination` now clamps `page_size` between
     `MIN_PAGE_SIZE=1` and `MAX_PAGE_SIZE=500` (before: `pageSize=0` or
     negative made `add_limit_offset` skip `LIMIT`/`OFFSET` entirely,
     so it returned everything with no pagination).
   - `ontologies/views.py` bounds `level` between 1 and `MAX_LEVEL=10`
     via `_parse_level`, and catches `int()`'s error to return a 400
     JSON (`{"error": "Invalid parameter", ...}`) instead of Django's
     default 500 HTML page observed with `?level=abc`.
5. *(merged into point 1: REGEX anchoring was fixed together with
   identifier validation.)*
6. **Most business-logic DAOs still untested — updated 2027-01-01.**
   45 tests now exist, `SimpleTestCase`, no network calls (`execute_select`/
   `requests.get` mocked wherever a test needs one): `core/tests.py` (35
   — the security helpers `sparql_safety`/`is_read_only_query`, the
   `DJANGO_SECRET_KEY`/`DJANGO_ALLOWED_HOSTS` startup check, the
   SPARQL/LLM error-detail-leak fix, the empty-keyword 400, and the
   Gramene GO/PO/TO merge fix), `llm/tests.py` (8 — the `/api/llm/`
   throttle and `history[].role` sanitization), `ontologies/tests.py`
   (2, added alongside the Gramene fix above — the only DAO-level test
   in the repo, and only for the one function that fix rewrote,
   `_get_onto_terms_associated_with_gene_sparql`).
   **`genes`, `proteins`, `qtls`, `pathways`, `graphs`: still zero test
   files.** Every query those DAOs build (often already tweaked for
   performance issues — see the comments in `qtls/dao.py` and
   `proteins/dao.py`) remains untested, so any change there is made
   with no safety net, and by default against the production Virtuoso
   endpoint (see *Key commands*) rather than a mock. No dedicated
   effort has been made on this point as such — `ontologies/tests.py`
   only exists as a side effect of another fix touching that file; the
   same is likely to keep happening one DAO at a time rather than as a
   planned pass over all of them.
7. **✅ Fixed (2026-12-17, partially) — no versioned API contract.**
   The frontend now lives in this repo (`frontend/`, see *Tech stack*),
   which removes the risk of drift between two repos that can't see
   each other. But the underlying problem remains: `drf-spectacular`
   does generate an OpenAPI schema (`/api/openapi.json`), but nothing
   indicates the frontend consumes it rather than hardcoding URLs, so a
   change in response shape on the DAO side (e.g. renaming a key in a
   returned dict) can still silently break the frontend without either
   side flagging it — a single PR touching both would only catch it by
   manual review, not CI. The old `agrold-new-frontend` repo still
   exists on GitHub, not archived; no decision made on its fate.
8. **✅ Fixed (2027-01-01) — `DJANGO_SECRET_KEY`/`DJANGO_ALLOWED_HOSTS`
   insecure fallbacks.** `config/settings.py` used to silently fall back
   to `"insecure-dev-key-change-me"` (or `.env.example`'s own
   `"change-me-in-production"` placeholder) and `ALLOWED_HOSTS = ["*"]`
   if either var was absent, in prod as much as in dev. Now, outside of
   debug mode (`DJANGO_DEBUG` not `true`), the app refuses to start
   (`ImproperlyConfigured`, with an actionable message) if
   `DJANGO_SECRET_KEY` is unset or is one of those two known placeholder
   values, or if `DJANGO_ALLOWED_HOSTS` is unset. In debug mode, both
   fallbacks are kept as before, for local-dev convenience. Explicitly
   setting `DJANGO_ALLOWED_HOSTS=*` is still allowed outside debug mode —
   that's a deliberate operator choice, not a silent default.
   `.env.example` keeps `DJANGO_DEBUG=false` (so a raw copy still fails
   loudly, on purpose) and its own comment now explains both knobs.
   `backend/Dockerfile`'s `collectstatic` step, which runs with no
   `DJANGO_*` vars set at build time and started failing under this
   check, now passes build-only throwaway values inline on that one
   `RUN` line (not via `ENV`/`ARG`, which would bake a key into the
   image). Covered by 5 new tests in `core/tests.py`
   (`SettingsSecretKeyAndAllowedHostsTests`), each spawning its own
   subprocess (`django.conf.settings` is a lazy singleton, so
   re-importing it in-process wouldn't re-run `settings.py`) with every
   one of the three vars passed explicitly — `load_dotenv()` only fills
   in a var *absent* from the subprocess's env, so omitting one instead
   would let whatever the developer's own real `backend/.env` holds
   silently answer for it. Verified live with `manage.py check`/
   `collectstatic --dry-run` across all 4 combinations (debug/not,
   real/placeholder-or-missing secret and hosts) before the tests were
   written. **Known side effect, not a bug**: any existing local
   `backend/.env` copied from an older `.env.example` (`DJANGO_DEBUG`
   absent or `false`, placeholder secret key) now makes `manage.py
   check`/`runserver` refuse to start — set `DJANGO_DEBUG=true` in that
   file, or give it a real `DJANGO_SECRET_KEY`/`DJANGO_ALLOWED_HOSTS`, to
   keep using it locally. The same applies to any production deployment
   whose env has a missing/placeholder secret key or no
   `DJANGO_ALLOWED_HOSTS` today: it will refuse to boot on its next
   deploy until that's fixed — worth checking before deploying this.
9. **✅ Fixed (2027-01-01) — Error details returned to the client.**
   `core/exceptions.py` used to return `str(exc)` as-is in
   `{"error": "SPARQL query failed", "detail": ...}` for every
   `SparqlQueryError`, exposing the full generated SPARQL query text and
   the raw Virtuoso error message — internal implementation detail for
   every DAO-built query, not something the client asked for or could
   act on. `llm/views.py` did the same with LLM provider errors
   (`f"LLM request failed: {exc}"`), which can include request/response
   internals (headers, endpoint URLs) that aren't the client's to see.
   **Fix**: `SparqlQueryError` (`core/sparql_client.py`) now carries an
   `expose_detail` flag, `False` by default. `execute_select` (every
   DAO) keeps it `False`: the handler returns a generic message instead,
   and the real error (with the query text) is logged server-side via
   `logging.getLogger(__name__).error(...)` where it's raised.
   `execute_select_raw` — used only by the open `/api/sparql/` proxy
   (`graphs/views.py:sparql_proxy`) — sets `expose_detail=True`: there
   the query is the client's own, and Virtuoso's real error is useful
   debugging info for them (the SPARQL Editor's whole point), not an
   internal leak. `SparqlInputError` (400, about the client's own bad
   input value) is unchanged — that's already safe to echo back.
   `llm/views.py`'s provider-failure branch now logs the real exception
   and returns a flat `"LLM request failed"` with no detail.
   `llm/views.py`'s other error branch, `LlmNotConfiguredError`, is left
   as `str(exc)` — its message is a fixed, operator-facing string with no
   exception internals ("No LLM provider configured. Set
   LLM_PROVIDER=anthropic|openai and LLM_API_KEY."), not a leak.
   Verified live against the dev server: the open proxy with a
   malformed query still returns Virtuoso's real `SP030` syntax error in
   full; a DAO endpoint's existing `SparqlInputError` path (bad
   `chromosomeStart`) is unaffected; a DAO 502 (point 29's empty-keyword
   reproducer) now returns the generic message, with the real `XM028`
   error and the generated SPARQL only in the server log. Covered by 7
   new tests: 6 in `core/tests.py` (`SparqlQueryErrorExposureTests`),
   including two that
   mock `core.sparql_client._client` to confirm `execute_select`/
   `execute_select_raw` each set the flag correctly on the exception they
   raise, and 1 in `llm/tests.py` asserting the exact generic response
   body for a mocked provider failure.
10. **✅ Fixed (2027-01-01) — Outdated dependencies (Django, DRF,
    gunicorn).** Originally confirmed with `pip-audit -r
    backend/requirements.txt` on 2026-12-14 (20 known vulnerabilities at
    the time; re-run just before this fix found 26, since more
    advisories were disclosed in the meantime — same three packages,
    none new). All three bounds in `requirements.txt` blocked any fix:
    - **Django** 4.2.30 (bound: `<5.0`) — advisories up to
      `CVE-2026-114582`/`CVE-2026-113593`, fixed starting `5.2.19`.
    - **djangorestframework** 3.14.0 (bound: `<3.15`) — advisories up to
      `CVE-2026-114136`/`114137`/`114138`, fixed starting `3.18.2`.
    - **gunicorn** 21.2.0 (bound: `<22.0`) — `PYSEC-2026-1433`/`1434`,
      fixed in `22.0.0`.
    - `drf-spectacular`, `SPARQLWrapper`, `requests`, `python-dotenv`:
      nothing flagged by `pip-audit` either time against `requirements.txt`
      itself. A `pip-audit` with no `-r` flag, against the full installed
      environment rather than just `requirements.txt`, separately flagged
      `setuptools` 80.9.0 (`PYSEC-2026-3447`, fixed in 83.0.0) — a build
      tool pulled in by creating the venv itself, not a runtime dependency
      of this app and not pinned in `requirements.txt`, so out of scope
      for this fix, but worth naming rather than silently filtering out
      of the result.
    **Target version decided before any change**: Django 5.2 LTS, not
    6.x — production's `backend/Dockerfile` base image is
    `python:3.11-slim`, and `pip index versions django --python-version
    3.11` confirms Django 6.0+ isn't offered for Python 3.11 at all
    (5.2.20 is the newest that is). Jumping to 6.x would have required a
    separate Python-version upgrade first; out of scope here, left as a
    possible later PR of its own so a regression in one wouldn't be
    confused with the other. `djangorestframework`/`drf-spectacular`/
    `gunicorn` have no such Python-version ceiling.
    **Verified before merging, not assumed**: `config/settings.py` has
    no ORM, no `django.contrib.auth`, and none of the settings removed
    across 5.x (`USE_L10N`, `STATICFILES_STORAGE`,
    `DEFAULT_FILE_STORAGE`) — confirmed via `grep`, none present.
    **Correcting an initial, weaker verification pass**: the first round
    ran the real `gunicorn` command only against the already-upgraded
    Django, and compared it to a baseline taken from `manage.py
    runserver`, not from gunicorn 21.2.0 itself — so it never actually
    isolated what the gunicorn-only commit changed. CORS and the other
    checks were also compared by eye rather than diffed, and one
    response (the SPARQL-proxy 502) was truncated before its status line
    even appeared. Redone properly: three live `gunicorn
    config.wsgi:application --bind ... --workers 3` runs (`Dockerfile`'s
    own `CMD`), one per commit (original versions, gunicorn-only,
    gunicorn+Django+DRF+drf-spectacular), each on a throwaway Python
    3.11 venv matching production, with `DJANGO_DEBUG=false` and real
    `DJANGO_SECRET_KEY`/`DJANGO_ALLOWED_HOSTS` (production-like, not the
    dev-mode settings the first pass used) — status, full body and every
    header except `Date` diffed pairwise across all three, for a wider
    probe set: `/api/`, the OpenAPI schema, `by-keyword` on all 4
    SPARQL-backed entities, the Terms-associated endpoint, an
    empty-keyword 400, a malformed-query 502, a CORS preflight carrying
    `ngrok-skip-browser-warning`, a plain `GET /api/` with
    `ngrok-skip-browser-warning`/`X-Forwarded-For`/`X-Forwarded-Proto`
    headers actually set (not just in a preflight's
    *Access-Control-Request-Headers*), and `POST /api/llm/` with `{}`
    (the one POST in the set — every earlier probe was a GET or
    OPTIONS). Every probe matched byte-for-byte across all three
    versions except one: a 400 from the empty `POST /api/llm/` carries
    an `Allow` header whose method order differs (`OPTIONS, POST` vs.
    `POST, OPTIONS`) — DRF's own internal ordering, not something any
    client parses, not a behavior change. `manage.py check`, the full
    test suite, and `collectstatic` (the exact build-only env vars
    `Dockerfile` uses) all pass on this Python 3.11 venv too. A fresh
    `pip-audit` against the exact installed set (`pip freeze`) on Python
    3.11, post-upgrade, reports no known vulnerabilities (`setuptools`
    aside, see above).
    **Not verified, flagged rather than assumed clean**: gunicorn 22's
    CVE-2024-1135 fix also made it silently drop any header whose name
    contains an underscore (confirmed via gunicorn's own changelog,
    `docs/source/news.rst`) — a behavior change for whatever sits in
    front of gunicorn in production (nginx, an ingress), which this repo
    doesn't configure and wasn't available to test here. This app's own
    code uses no underscored header names (confirmed via `grep`), so
    nothing *it* sends is at risk — but a reverse proxy forwarding one
    upstream would now have it dropped instead of delivered. Worth a
    quick check of the actual production proxy config before/after
    deploying this. The Docker image itself (`docker build`) also
    wasn't tested — the local Docker daemon wasn't running — the
    throwaway Python 3.11 venv is the closest substitute available
    here, matching the image's own Python version exactly.
    **Final pins**: `Django>=5.2.19,<6.0`,
    `djangorestframework>=3.18.2,<3.19`, `drf-spectacular>=0.30,<0.31`
    (bumped even though it had no advisory of its own — 0.27 predates
    DRF 3.18 and was tested together with it, not left behind),
    `gunicorn>=22.0,<23.0` — each a minimum set to the exact patched
    release, not a loose `>=`, since there's no lockfile to otherwise
    pin the resolved version. `django-cors-headers` was left at its
    existing `<5.0` bound (already resolving to 4.9.0, clean).
    **Still no update policy or `pip-audit`/Dependabot** wired into CI
    to catch the next round automatically — unchanged by this fix.
11. **⚠️ Mitigated in code (2026-12-17) — GHCR secret committed in
    clear text. Closed from this repo's side (2027-01-01).**
    `frontend/argocd/vue-deployment.yaml` contained a Kubernetes
    `Secret` (`.dockerconfigjson`) in base64, which decoded to a real
    GitHub Personal Access Token (third-party account, owned by
    "Bill"). Base64 is not encryption: the credential was readable by
    anyone with access to the repo. Identical in the separate
    `agrold-new-frontend`@`SparQL-LLM` repo (the import's source, so not
    introduced by the merge, only duplicated by it). Flagged by a
    Copilot review on PR #2.
    **Done**: the literal `Secret` block was removed from the manifest
    in this PR, replaced with out-of-Git provisioning instructions
    (`kubectl create secret docker-registry` or a secrets manager).
    **Revocation**: Bill (the token's owner) committed on 2026-12-17 to
    revoking it. Its actual effective status was never verifiable from
    this repo or its tools — GitHub secret scanning is disabled on this
    repo (confirmed via the API, so no alert tracks it), no PR/issue
    here records a revocation, and actually testing the token against
    GHCR to check would mean using someone else's real credential to
    authenticate, which isn't something to do from here even to verify
    a fix. The user re-notified Bill directly on 2027-01-01 and closes
    this point on that basis — whether the token is in fact revoked is
    Bill's own account state, outside this repository, and isn't
    tracked further here.
    **Still out of this repo's scope, unchanged**: the same file in
    `agrold-new-frontend`@`SparQL-LLM`; the secret remains readable in
    both repos' Git history until it's rewritten (`git filter-repo` or
    equivalent) — revoking the token makes it harmless in the meantime,
    without erasing the past exposure.
12. **✅ Fixed (2026-12-17) — 17 pre-existing frontend bugs flagged by
    a Copilot review on PR #2**, inherited as-is from
    `agrold-new-frontend`, not introduced by the import. Handled in two
    PRs by severity, both merged into `main`:
    - **PR #3 (high severity, 5 points + 1 found along the way)**: XSS
      via `processHtmlResult`/`displayPublications`/`dispalyHeader`/
      `simpleDataDisplay`/`buildResultTable` in `public/scripts/lib.js`
      (SPARQL/API values injected as executable HTML) — fixed with an
      `escapeHtml()` helper applied to every value before insertion;
      keyword interpolation into an `onclick` attribute that broke
      pagination on a quote/backslash (`public/scripts/search.js`) —
      replaced with `.on("click", ...)` closures; a possible infinite
      loop via a `MutationObserver` that rewrote the very attribute it
      observed (`src/App.vue`) — guarded with a comparison before
      writing; missing composable imports
      (`useRoute`/`nextTick`/`onUnmounted`) crashing `/sparql-editor`
      (`src/views/SparqlEditor.vue`) — added; global substring
      parameter replacement that corrupted other numeric parameters
      (`src/views/SparqlEditor.vue`) — rewritten to locate each
      parameter by its actual position in the text before substitution,
      rather than by array order.
    - **PR #4 (medium severity, 12 points)**, stacked on #3; its base
      wasn't automatically retargeted to `main` after #3 was merged, so
      its commits landed on #3's branch and had to be recovered via a
      follow-up PR (**PR #5**) — worth watching for next time a stacked
      PR needs to follow its merged base: incomplete URI link in the
      modal (`lib.js`) — builds a full `<a>`, plain text if the scheme
      isn't http(s); unrecognized `IRI` column for pathways (`lib.js`,
      cf. `backend/pathways/dao.py:29`) — recognizes `IRI` in addition
      to `URI`; links to dead legacy JSP routes (`lib.js`) — "(in
      Sparql)" reuses the `localStorage` handoff already used by the
      chat toward `/sparql-editor`, "(Visualize)" reuses "(display)"'s
      `.mdpre` mechanism; result pagination lost in the flat table
      rendering (`lib.js`/`search.js`) — `addNavButtonsADVS` now
      targets the real element (`#as-result`) instead of a dead YASR
      selector; wrong protein accession in a query pattern
      (`src/assets/scripts/querypatterns.ts`) — query aligned with its
      label; a race between async script loading and YASR
      initialization (`src/assets/scripts/utils.ts`,
      `AdvancedSearch.vue`) — `addPlugin()` returns a real Promise
      resolved on `onload`, no more arbitrary `setTimeout`; a modal
      close handler registered before mount, and `ModalContext`/
      `SearchContext` never declared anywhere despite being used
      throughout `advanced-search/*.js` (`AdvancedSearchModal.vue`,
      `AdvancedSearchForm.vue`) — a minimal bridge chosen deliberately
      over a Pinia rewrite (an option discussed with the user):
      `window.ModalContext`/`window.SearchContext` explicitly declared,
      `invoke`/`WaitingModal`/`graphicalInitialisation` exposed on
      `window` (a `<script setup>` exposes nothing on it by default,
      unlike a classic `<script>`), close handler moved into
      `onMounted`/`onUnmounted`; Swagger not reinitializing on route
      remount (`ApiDoc.vue`) — moved from `window.onload` to
      `onMounted`/`onUnmounted`; chat never sending the conversation
      history even though the backend accepts it (`ChatPage.vue`) —
      `history` built and sent; result-format selector ignored by the
      proxy (`SparqlEditor.vue`) — restricted to JSON for the default
      AgroLD endpoint; catalog link to a non-existent route
      (`SparqlEditor.vue`) — removed.
    Fixes verified via `npm run build` after each change (no automated
    test suite on this frontend, see the absence of a frontend test
    suite); the `ModalContext`/`SearchContext` bridge (PR #4's deepest
    change) could only be verified by manual review of the flow, no
    Claude-in-Chrome session being available for a real click on
    Advanced Search at fix time — to confirm with manual testing if
    unexpected behavior appears on `/advanced-search`.
13. **✅ Fixed (2026-12-18) — Advanced Search genuinely broken locally,
    found by actually running the app (not by code review).** Three
    bugs blocked any search at all:
    - `addPlugin()` (`utils.ts`) ran its `extend` script *after* the
      main script loaded instead of before — a regression introduced
      by point 12 above (commit `78fe1eb`) for the one caller that
      needs the opposite order (`AdvancedSearch.vue` defines
      `SPAR_QL_ENDPOINT_URL` and friends via `extend` so `lib.js` can
      read them at its own top level) — `lib.js` crashed on its very
      first line (`ReferenceError: SPAR_QL_ENDPOINT_URL is not
      defined`).
    - CORS: `lib.js` always sends the `ngrok-skip-browser-warning`
      header (useful only behind an ngrok tunnel), absent from
      `django-cors-headers`' default allow-list — every `/api/...`
      call failed preflight (`HeaderDisallowedByPreflightResponse`),
      even locally with no ngrok involved. Added to
      `CORS_ALLOW_HEADERS` in `backend/config/settings.py`.
    - `window.jQuery` conflict between Bootstrap and knetmaps:
      `knetmaps-lib.min.js` bundles its own jQuery (+ jQuery UI + a
      cytoscape jQuery plugin) and, as a classic script, replaces
      `window.jQuery`/`$` on load — which wipes out Bootstrap's
      `data-API` delegates (already wired, in `index.html`, against the
      original jQuery). Concrete consequence: Advanced Search's "Filter
      by" dropdown (Gene/Protein/QTL/...) stopped opening at all, and
      `$(...).modal is not a function` crashed on every "(display)"/
      "(Visualize)" click.
      **Fix adopted**: load `knetmaps-lib-nojquery.min.js` instead (the
      variant knetmaps ships for pages that already load jQuery
      themselves) — fixes the menu and the modal, verified with real
      clicks (including a round trip through the app's own nav,
      Advanced Search → Home → Advanced Search, to rule out a double
      registration on remount).
      **Path rejected**: reloading `bootstrap.min.js` a second time
      after knetmaps — makes things worse: two Bootstrap copies, each
      with its own `document` listener, one click opening the menu and
      the other immediately closing it again (only caught by testing
      with real clicks, not via the JS bypass used in the first attempt
      — see *remaining limitation* below).
      **Remaining limitation, unresolved**: `knetmaps.js` needs
      `$.fn.cytoscape`, provided only by the jQuery bundled in
      `knetmaps-lib.min.js` (not the `-nojquery` variant) — the result
      modal's "View as graph" tab now renders an empty graph and throws
      `TypeError: $(...).cytoscape is not a function`. A targeted
      `window.jQuery` swap (via `noConflict()`) around just the render
      call was tried and then dropped: that call happens deep inside
      knetmaps.js's own async cytoscape callbacks, not at a single,
      controlled entry point in application code. The modal's other
      tabs (Proteins, Pathways, Publications, Terms associated,
      Expression, See also) are unaffected.
      **✅ Fixed (2026-12-28), differently than the lead below
      suggested** — KnetMinerLegacy's fork
      (https://github.com/KnetMinerLegacy/knetmaps.js, checked before
      starting) is still jQuery/cytoscape-globals based with no ESM
      build and no visible fix for the bundled-jQuery conflict, so it
      was ruled out rather than adopted. The actual fix: knetmaps_adaptator.js's
      `Node`/`Edge`/`NodeData`/`EdgeData` builders already produce
      cytoscape.js-native element JSON (`{group, data}`), so
      `updateNetwork()` now calls `cytoscape(...)` (npm, ESM) directly
      instead of handing that JSON to `KNETMAPS.KnetMaps().draw()`.
      `knetmaps-lib(-nojquery).min.js` and `knetmaps.js` are no longer
      loaded at all (nothing else in the bridge used the `KNETMAPS`
      namespace or its jQuery plugins, confirmed by grep), which removes
      the jQuery conflict at its root — the `-nojquery` tradeoff above
      no longer applies. New shared renderer:
      `src/assets/scripts/conceptGraph.ts`, exposed to the legacy script
      as `window.renderConceptGraph` (same bridge pattern as
      `window.ModalContext`/`SearchContext`). Concept-type styling
      (`_conceptStyles`) ported 1:1 to cytoscape's `data(...)`-mapped
      style syntax. One non-obvious pitfall hit while wiring this up:
      calling `cy.add(elements)` on a `cytoscape()` instance created
      with no `elements` option silently added 0 nodes/0 edges for the
      real (138-node, 137-edge) data, no error — passing the same
      elements (copied into plain `{group, data}` objects, not the
      legacy script's own `Node`/`Edge` instances) directly in the
      `cytoscape({elements: ...})` constructor call worked. Root cause
      not fully isolated; the fix applies both changes together.
      Scope deliberately limited to the graph render itself: the
      toolbar, legend and stats KnetMaps.js used to draw around the
      graph are not reimplemented (not used elsewhere in the app), and
      the rest of the modal (form, result table, other 6 tabs) is
      unchanged. Verified with real clicks on `/advanced-search`: a
      gene's "View as graph" tab renders actual nodes/edges with
      correct per-concept-type colors/shapes (e.g. light-blue triangles
      for Gene, red ellipses for Protein), the relation-filter
      checkboxes (`renderGraphRelationFilter`, prepended into the same
      div) correctly re-render the graph live when toggled, and tapping
      a node shows its concept type/value in an info panel — no
      `$(...).cytoscape is not a function` error.
    **Lesson learned**: a fix verified only by reading code or via a JS
    bypass (calling a function directly rather than simulating a real
    user click) can mask a real regression — point 12 above had
    explicitly flagged not being able to test `/advanced-search` with
    real clicks; that is exactly what hid the `addPlugin()` regression
    until a real-conditions test (local servers + connected browser)
    revealed it.
14. **✅ Fixed (2026-12-18) — long Advanced Search result lists were
    clipped, unreachable.** Reported by the user: searching
    Protein/TCP2 and scrolling down got stuck partway through the
    list. `.router-view` (`App.vue`) wraps every routed page in a
    fixed-height (`100vh`), `overflow: hidden` box — a layout built for
    `ChatPage`, which sizes and scrolls itself independently. Every
    other route inherited that `overflow: hidden` too, so any page
    whose content is taller than the viewport had its overflow simply
    cut off, with no scrollbar and no way to reach it.
    Two fixes were needed, not one: (a) `overflow-y: auto` instead of
    `hidden`, so the content can scroll at all; (b) `display: block` to
    override Bootstrap's `.row` class (also present on this element),
    which sets `display: flex` — and Chromium drops a flex/grid scroll
    container's *trailing* padding from its scrollable area, so the
    `padding-bottom` reserved to clear the fixed-position footer
    (`z-index 999999`) was silently ignored once scrolled to the end,
    leaving the last row(s) hidden under the footer even at max
    scroll. Confirmed via computed styles before concluding this:
    raising `padding-bottom` alone (8rem → 10rem) didn't change the
    container's `scrollHeight` at all until `display: block` was also
    added. `padding-bottom` was also bumped from 8rem to 10rem (the
    footer measures ~145px, more than 8rem/128px was reserving).
    Verified with real scrolling on `/advanced-search` down to the last
    row, and spot-checked `/` and `/chat` for layout regressions
    (`ChatPage` sizes and scrolls itself independently, so it's
    unaffected by this change).
15. **✅ Fixed (2026-12-18, step 1 started 2026-12-31, last step completed
    2027-01-01) — Advanced Search is legacy JSP/jQuery code wearing a Vue
    wrapper, not a native Vue component.**
    `AdvancedSearch.vue` used to dynamically load a chain of legacy
    global-scope scripts (`lib.js` —
    `knetmaps-lib(-nojquery).min.js` and `knetmaps.js` were dropped on
    2026-12-28, see point 13: the graph tab now renders through
    cytoscape.js/ESM instead, not through this legacy-script bridge;
    `knetmaps_adaptator.js` itself was dropped on 2026-12-31, see point
    19: the "View as graph" tab it drove is now a native Vue component;
    `jquery.dataTables.min.js` was dropped the same day, see point 23:
    its only caller, Gene's "Terms associated" tab, is now a native Vue
    component too; `search.js` was dropped 2027-01-01, see point 27: its
    keyword-search results table, and with it the last legacy
    implementation of the "(in Sparql)" handoff, is now a native Vue
    component too) via `addPlugin()` and bridged state through a
    `window.ModalContext` global (see point 12; `window.SearchContext`,
    the form's own equivalent global, was retired in point 28) rather
    than Vue's own reactivity. As of point 28, every modal tab's
    *content* (Proteins, Orthology, Regulators, Publications, Terms
    associated, View as graph, Expression, See also), the keyword
    search's own results table, and the keyword search form itself
    (the `<input>`/dropdown/button UI) were already all native Vue — but
    the bridge layer around them was still legacy: each entity script's
    own scaffolding (`getDescription`, `addEvents`, the `html` template
    that built the modal's tab strip), the Bootstrap modal itself, and
    the `window.ModalContext`/`invoke()` wiring that opened a tab and
    mounted its island in the first place. Points 13 and 14 above, plus
    the `addPlugin()` ordering regression and the Bootstrap/knetmaps
    jQuery conflict, were all bugs in this bridge layer specifically —
    every time this page was touched there was a real chance of
    reopening one of these same classes of problem (legacy script load
    order/races, two jQuery/Bootstrap instances fighting over the global
    `$`, CSS assumptions the legacy scripts didn't know about) rather
    than introducing a clean, independent one. This last piece has now
    been replaced: the 5 legacy entity scripts, both mount bridges,
    `lib.js`, and every `window.ModalContext`/`invoke`/`mount*` global
    are gone, and the modal is a genuine Vue component (`AdvancedSearchModal.vue`,
    now `lang="ts"`) driven by a new Pinia store (`useEntityModalStore`,
    `src/stores/entityModal.ts`) and a typed per-entity-type config
    (`src/assets/scripts/entityModalConfig.ts`, every describe SPARQL
    query and endpoint path copied verbatim from the script it replaces).
    Advanced Search has no legacy jQuery/global-script code left at all.
16. **✅ Added (2026-12-28) — SparqlEditor "Graph" tab, reusing point
    13's cytoscape.js integration.** `conceptGraph.ts` now exports a
    shared `mountGraph()` helper used by both `renderConceptGraph`
    (Advanced Search, AgroLD concept-type styling) and a new
    `renderTripleGraph` (SparqlEditor, generic styling: circles for
    URIs, yellow rectangles for literals). A new pure module
    `sparqlGraphElements.ts` detects a SPARQL-JSON result shaped as
    exactly `s`/`p`/`o` (any order — what a plain `SELECT ?s ?p ?o
    WHERE {...}` or a `CONSTRUCT` both return) and turns its bindings
    into cytoscape elements, capped at `DEFAULT_MAX_GRAPH_NODES = 500`
    distinct nodes: a triple whose subject/object would push past the
    cap is skipped, but later triples referencing already-included
    nodes are still added, to maximize shown edges rather than just
    slicing the first N rows. Confirmed via a live `curl` against
    `/api/sparql/` that a `CONSTRUCT` returns through Virtuoso in the
    exact same `{head:{vars},results:{bindings}}` shape as a `SELECT`
    — no backend change needed. The tab follows `SparqlEditor.vue`'s
    existing `.pane`/`.pane.active` CSS-only tab-visibility pattern
    (see `src/assets/main.css:545-550`); the new render call is
    deferred behind `nextTick()`, triggered only once `activeTab`
    actually becomes `'graph'`, to avoid mounting cytoscape into a
    `display:none` (0×0) container — the same trap already documented
    for `#cy` in point 13. Verified with real clicks on
    `/sparql-editor`: a plain `SELECT ?s ?p ?o WHERE {?s ?p ?o} LIMIT
    10` renders a real graph with tap-to-info-panel on nodes/edges; a
    `LIMIT 3000` query correctly shows "Showing 524 of 3000 triples
    (graph capped at 500 nodes for readability)"; a query forcing
    literal objects (`FILTER(isLiteral(?o))`) renders them as distinct
    yellow rectangles with their own tap-to-info panel.
    **✅ Fixed (2026-12-29) — the strict s/p/o-only detection above
    meant the Graph tab never appeared for any of the app's own example
    queries** (`querypatterns.ts`): none of them project output columns
    literally named `s`/`p`/`o`. Reported by the user after noticing the
    legacy JSP app's own graph plugin (`d3sparql.js`'s
    `forcegraph`/`graph`, now retired) always drew *something*, because
    it linked the first two columns of any `SELECT` positionally,
    regardless of name — it never built real subject/predicate/object
    triples either (e.g. its own default query, `SELECT * WHERE {
    GRAPH ?graph { ?subject ?property ?object } }`, actually linked
    `graph`↔`subject`, silently dropping `object`). `sparqlGraphElements.ts`
    now recognizes two shapes instead of one:
    - **Triple mode** (unchanged core logic): `s`/`p`/`o`, or the
      common aliases `subject`/`predicate`/`property`/`object` (any
      one alias per role, case-insensitive), with extra columns simply
      ignored — this is what makes AgroLD's own `SELECT * WHERE { GRAPH
      ?graph { ?subject ?property ?object } }` convention resolve
      correctly now too.
    - **Star fallback**, for the common case of a result that reports
      several facts about one resource per row rather than a literal
      triple (most of `querypatterns.ts`'s own examples, e.g. `SELECT
      ?graph ?species ?tripleCount` or `SELECT DISTINCT ?Id ?Name
      ?Species (?other AS ?URI)`): one column anchors each row (the
      first column holding URI-typed values, else the first column),
      and every other bound cell in that row becomes a node connected
      to the anchor, labelled by its own variable name. A literal
      target is scoped to its row+column (not just its value) so two
      unrelated rows sharing the same literal, e.g. the same
      `tripleCount`, don't wrongly collapse onto one shared node — a
      URI-typed target doesn't need this, since it already identifies
      one real resource and correctly collapses across rows the same
      way triple mode does. A result with 0 or 1 column still shows the
      "not available" hint (no edge is possible), covering the 3 of 13
      current examples that are single-column
      (`?relation`/`?OntoTerm`/`?proteinId`).
    Verified with real clicks on `/sparql-editor` against several
    `querypatterns.ts` examples: the orthologs pattern (`?Id ?Name
    ?Species (?other AS ?URI)`, URI column last) renders a correct star
    graph, anchored on the gene URI, of 264 relations; "Describe
    uniprot:P0C127" (`?property ?hasValue ?isValueOf`, a `UNION` that
    leaves one of the two value columns unbound per row) renders 95
    relations with no crash, confirming an unbound cell is skipped
    per-cell rather than dropping the whole row; the chromosome-1 genes
    pattern (`?gene ?start ?end ?strand`, typed-integer literals)
    renders start/end/strand correctly as literal (yellow) nodes, not
    URI nodes, confirmed against a live `curl` that Virtuoso returns a
    numeric literal as `{"type":"literal","datatype":"...integer",...}`
    (not `"typed-literal"` — the literal-detection check is "anything
    that isn't `uri` or `bnode`", which already covers this); the
    single-column "list relation types" pattern correctly falls back to
    the hint instead of attempting a render; the plain `?s ?p ?o`
    default query still renders in triple mode exactly as before
    (regression check).
17. **Tracked (2026-12-29, not started) — no monitoring of visitor
    traffic, API usage, or LLM consumption.** There is currently no way
    to answer "who is using the app, how much, and at what cost":
    - No visit/pageview analytics on the frontend (no analytics script,
      no server-side access-log aggregation visible in the repo).
    - No per-endpoint usage metrics on the backend (request counts,
      latency, error rates) beyond whatever gunicorn/nginx access logs
      capture at the infra level, outside this repo's scope.
    - No tracking of `POST /api/llm/` consumption specifically (calls
      per IP/day, tokens or cost spent against `LLM_API_KEY`) beyond
      the per-IP rate ceiling added in point 3 (`LlmRateThrottle`),
      which bounds abuse but reports nothing: there's no dashboard or
      log of actual usage against that ceiling over time.
    No design decided yet (self-hosted dashboard vs. a hosted analytics
    service, what to log for `/api/llm/` specifically, data retention/
    privacy for an app with no auth and no user accounts). To revisit
    as its own scoped effort before implementing anything.
18. **✅ Added (2026-12-30) — Advanced Search "View as graph": entity
    detail panel + expand connected entities.** The tab's node-tap panel
    used to show only `Concept: X / Type: Y`; it's now a persistent side
    panel (`conceptGraph.ts`, replacing the old floating, non-interactive
    `.concept-graph-info` overlay) with a literal-properties table and an
    "Étendre les entités connectées" button, reusing the exact
    `/api/describe4visualization/` data the tab already fetched for the
    central entity (`knetmaps_adaptator.js`'s `Concept.attributes`, never
    surfaced before this). Expand reuses `fetchConceptDescription`/
    `processDescribe` as-is on the tapped entity's own URI; a new
    `expandConcept()`/`getIncrementalElements()` pair tracks how much of
    `_graphJSON.nodes`/`.edges` has already been rendered and hands only
    the new elements to a new `cy.add()`-based incremental render
    (`addToConceptGraph`-equivalent logic inside `conceptGraph.ts`, new
    nodes positioned near the expanded node and laid out with `cose`
    restricted to just them), so existing nodes keep their position/pan/
    zoom instead of the whole graph re-laying out from scratch. Capped at
    the same `DEFAULT_MAX_GRAPH_NODES = 500` used by the SparqlEditor
    Graph tab (point 16).
    **Two pre-existing bugs found and fixed along the way, both of which
    left the tab showing a single node with no neighbors and no literal
    properties for any real entity** (not a regression from this work --
    confirmed by reproducing against live data before changing anything):
    (a) `processDescribe` read `entityData[i].hasValue`/`.isValueOf`
    directly and compared the result `=== ""` to decide which one holds
    the real value; `core/sparql_client.py:flatten_bindings` omits an
    unbound SPARQL variable's key entirely instead of including it as
    `""` (confirmed via a live `curl`), so an omitted key read as
    `undefined`, which is never `=== ""` -- every literal property was
    silently dropped, and every linked-entity edge whose URI only came
    through `isValueOf` resolved to `oURI = undefined`. Fixed by
    defaulting both to `""` when the key is absent.
    (b) `extractConceptTypeName` took the IRI-localname of the whole
    `?type` value, but a linked entity's `?type` is a `group_concat` of
    *every* `rdf:type` it has (e.g. `"...Gene; ...Transcription_Factor"`)
    -- taking the local name of that concatenated string picked the last
    segment (`"Transcription_Factor"`, not an AgroLD concept type), so
    the recognized-type check that decides whether a linked entity
    becomes a node always failed. Fixed to split on `;` and return the
    first candidate that is a recognized concept type (falling back to
    the previous behavior when none is), which also fixes
    `availableRelationCounts` (point 13's relation-filter checkboxes) the
    same way.
    Verified with real clicks on `/advanced-search` (Protein Q93V43 /
    TCP2_ARATH): the central node's panel now lists ~20 literal
    properties (references, GO/keyword classifications, free-text
    function/expression descriptions, etc.); a previously-invisible Gene
    neighbor (AT4G18390, linked only via `isValueOf`) and a second
    Protein (via `seeAlso`) now render, matching the relation-filter
    checkboxes' own counts (`See also (3)`, `Encodes (1)`); expanding
    that Gene node pulls in several more regulator Gene nodes through
    `RO_...` edges without moving the already-rendered nodes; expanding
    an already-central or already-expanded node shows "Entités
    connectées déjà chargées." instead of re-fetching. The SparqlEditor
    Graph tab (point 16), which shares `conceptGraph.ts`'s `mountGraph`/
    panel plumbing but not the expand button, was re-checked for
    regressions (264-relation example query: renders and node-tap panel
    both still work).
    **Follow-up fix (same day), reported by the user from manual
    testing**: the canvas appeared squeezed to a sliver and hidden behind
    the new side panel. Root cause: making `#graphViewResult` itself a
    flex row (to lay out canvas + panel) collided with legacy code
    (`lib.js:renderGraphRelationFilter`) that `.prepend()`s a relation-
    filter checkbox bar into that same element right after this tab
    renders -- that bar became a third flex item competing for
    horizontal space, squeezing the canvas down to a few pixels next to
    the panel's fixed 300px. Confirmed via `getBoundingClientRect()`
    before and after the fix (canvas width 2.6px → 868.9px at an
    unchanged container width). Fixed by moving the flex-row styling off
    `#graphViewResult` onto a new nested wrapper (`.concept-graph-row`)
    that holds only the canvas and the panel, leaving `#graphViewResult`
    a plain block element so the filter bar stacks above the graph
    instead of squeezing it. A `ResizeObserver` + `cy.resize()` was also
    added on the canvas (cytoscape never re-reads its container's size on
    its own after construction), as defense in depth against a similar
    squeeze from any future sibling or a window resize.
19. **✅ Added (2026-12-31) — Advanced Search "View as graph" tab
    migrated to native Vue, step 1 of point 15's planned rewrite.** The
    tab is now a Vue "island" (`ViewAsGraphTab.vue`, mounted into the
    legacy modal's `#graphViewResult` placeholder by
    `viewAsGraphBridge.ts`'s `mountViewAsGraphTab()`/
    `unmountViewAsGraphTab()`, called from `AdvancedSearch.vue`'s
    `window.*` bridge and from `AdvancedSearchModal.vue`'s
    `initModalContent()`/`onModalHidden()` cleanup points) instead of
    jQuery DOM built by `lib.js:viewAsGraph()`. All 5 entity scripts'
    `callViewAsGraph()` now just call `mountViewAsGraphTab(this.uri,
    "graphViewResult")` — the per-entity-type `hiddenGraphRelations`
    state (only `gene.js`/`protein.js` had it) is gone, replaced by a
    URI-keyed exclude-list cache inside the bridge, and the relation-
    filter checkbox bar is now shown uniformly for all 5 types instead
    of only Gene/Protein (a deliberate, low-risk behavior widening).
    `useConceptGraph.ts` is a framework-agnostic TypeScript port of
    `knetmaps_adaptator.js`'s `KnetmapsAdaptator` class (no jQuery/
    `URI.js`/`window.*` dependency, same cytoscape-native `{group,
    data}` element shape), used by `ViewAsGraphTab.vue` through a duck-
    typed jQuery-Deferred-alike (`{done(cb)}`) so `conceptGraph.ts`'s
    `mountGraph`/`renderConceptGraph`/panel/expand-button code — already
    modern as of points 13/16/18 — needed **zero changes** and is
    reused as-is. Once this tab's new code was proven working,
    `lib.js:viewAsGraph()`/`renderGraphRelationFilter()` and the whole
    `knetmaps_adaptator.js` file (confirmed by grep to be otherwise
    unreferenced) were deleted outright, along with its `addPlugin()`
    load — the legacy jQuery/KnetMaps bridge described in point 15
    stays loaded for the other 6 modal tabs only.
    **Bug found and fixed along the way, present identically in the
    legacy `knetmaps_adaptator.js`, not a regression from the port**:
    `addConceptAndNode`'s style lookup (`CONCEPT_STYLES[ofType]`/
    `KNETMAPS_STYLES.conceptStyle[concept.ofType]` in the legacy code)
    had no fallback for a type absent from that table — true for any
    `Ontology` term (no `CONCEPT_STYLES` entry exists for it at all) and
    for any entity whose `describe4visualization` response carries no
    `rdf:type` row whatsoever. The legacy code crashed outright in this
    case (`Concept`'s constructor calling `.getName()` on `undefined`);
    confirmed live against a real GO term (`GO:0005634`, "nucleus",
    reached as the *central* entity of the tab — a case the legacy code
    never handled, only ever reachable as a *linked* entity before,
    where an unrecognized type is silently skipped rather than
    rendered) via a real click. Fixed with a neutral fallback style
    (`DEFAULT_CONCEPT_STYLE`) applied whenever a type isn't a
    recognized key, keeping the real extracted type name when one
    exists (so the side panel's "Type:" line stays accurate) and
    falling back to the literal label `"Unknown"` only when the entity
    has no type data at all — deliberately not `"Gene"`, which would
    avoid the crash but assert a false biological type.
    **Verified with real clicks per entity type**: Gene and Protein
    (render, node panel, expand, relation-filter toggle — unchanged
    from points 13/18's own verification, re-checked after this
    rewrite); QTL (render + panel; the specific QTL used, `qtaro.qtl/
    210`, has no graph relations at all, so expand/filter weren't
    exercisable on it); Ontology (render + panel on `GO:0005634`
    "nucleus", 245 `classifiedWith` relations, after the fix above —
    no crash, panel correctly shows `Type: Unknown` rather than a false
    `Gene`). **Pathway could not be exercised through the UI at all**:
    confirmed via direct SPARQL queries against the live store that
    there are zero `Metabolic_Pathway`/`Pathway_Identifier`/
    `SIO_010532`-typed entities and zero `vocab:is_agent_in` triples —
    a pre-existing data gap (the live store simply never had pathway
    data loaded), already independently noted in
    `src/assets/scripts/querypatterns.ts`'s own comments from an
    earlier session, and unrelated to this change; `pathway.js`'s
    `callViewAsGraph()` was updated identically to the other 4 scripts,
    but its correctness for a real Pathway entity remains unverified
    pending that data gap being addressed.
    **Remaining scope of point 15's rewrite, unchanged**: the keyword
    form, the paginated result table, and the other 6 modal tabs
    (Proteins, Pathways, Publications, Terms associated, Expression,
    See also) are still legacy jQuery/Bootstrap-v4 DOM built by
    `gene.js`/`protein.js`/`qtl.js`/`pathway.js`/`ontology.js` and
    bridged through `window.ModalContext`/`window.SearchContext` (point
    12) — this migration only retired the "View as graph" tab and its
    now-dead rendering dependency, not the bridge layer itself.
20. **✅ Added (2026-12-31) — Advanced Search's unfiltered paginated-table
    tabs migrated to native Vue, step 2 of point 15's planned rewrite.**
    About 14 of the remaining tabs share one shape: fetch a page →
    render a table → decorate it with `(display)`/`(Visualize)`/`(in
    Sparql)` links (the same contract `lib.js`'s `buildResultTable()` +
    `processHtmlResult()` + `addNavButtons()` trio implements). This
    step covers only the *unfiltered* ones: Gene→Proteins,
    Protein→Gene/Ontology, Pathway→Participating genes,
    Ontology→Parents/Children/Proteins associated/QTL associated,
    QTL→Protein associations/Ontology associations. Orthology/
    Regulators/PPI (relation/direction/score filter dropdowns),
    Publications (custom list rendering), Gene's "Terms associated"
    (`simpleDataDisplay`, unpaginated), Expression (static links) and
    See also (custom list) are left legacy, for a later step —
    deliberately scoped out by an advisor review before implementation
    started, rather than migrated tab-by-tab the way "View as graph"
    was. QTL's own two tabs return "No results found." for any real
    QTL (pre-existing: `proteins/dao.py:get_proteins_associated_with_qtl`
    and `ontologies/dao.py:get_onto_terms_associated_with_qtl` build a
    `qtl:<gramene.qtl/{id}>` IRI that doesn't match any real QTL, which
    actually resolves under `qtaro.qtl/{id}` — already flagged as
    unverified/out of scope in those files' own comments) — migrated
    anyway rather than left out, so the empty state is at least
    rendered correctly instead of being untested.
    New `PaginatedResultTab.vue` owns its own page/loading/error state
    (no more global `currentXPage` leaking from one entity to the
    next — a deliberate improvement, not just a port) and renders
    `(display)`/`(Visualize)` in column 1 and `(in Sparql)` right after
    the URI/IRI cell, matching `processHtmlResult()`'s exact DOM shape
    (`class="mdpre"`, same id/name/href) so the existing `.mdpre` click
    delegate (`AdvancedSearchModal.vue:onDisplayClick`) and the SPARQL
    Editor handoff need no change at all. Columns are the union of keys
    across all fetched rows, not just the first row's — `flatten_bindings`
    omits an unbound variable's key entirely, so a sparse first row must
    not decide the column set (the same class of bug as point 18's
    `processDescribe` fix). A stale response (fast double-click on
    Next, or a tab switched away mid-fetch) is ignored via a request-id
    guard, which the legacy code had no equivalent of (a slow page could
    overwrite a faster later one).
    **Bug found by an advisor review before merging, not by manual
    testing — fixed in a follow-up commit (`31d9a35`) before anything
    was pushed**: an empty page
    (a total that's an exact multiple of the page size) or a failed
    fetch rendered no nav buttons at all, stranding the user with no
    way back to the previous page — legacy `addNavButtons` always kept
    Previous visible. Fixed by always rendering the top nav once a page
    has loaded (even an empty or failed one), and by adding a Retry
    button to the error state. Verified deterministically (not easy to
    trigger from real data) by calling `window.mountPaginatedResultTab`
    directly with a fake `fetchPage` returning 30 rows, then an empty
    array, then a rejected promise: Next→Previous worked both ways
    including on the empty page, and Retry recovered from the
    simulated failure.
    New `paginatedResultTabBridge.ts`
    mirrors `viewAsGraphBridge.ts`'s mount/unmount pattern, but tracks
    apps in a `Map<hostId, App>` rather than a single instance: unlike
    the one "View as graph" tab, several of these islands can coexist
    in one modal (e.g. a migrated "Proteins" tab stays mounted in the
    DOM, just hidden, while a still-legacy "Orthology" tab is the
    visible one). `AdvancedSearchModal.vue` unmounts all of them in
    `initModalContent()`/`onModalHidden()`, alongside the existing
    `unmountViewAsGraphTab()` call.
    **Verified with real clicks**, chained entirely through the app's
    own real links rather than DOM injection (unlike point 19's Ontology
    test, this time the chain itself provided a path in): Gene
    `AT4G18390`→Proteins (1 row) → `(display)` on its one row opens
    Protein `Q93V43`'s own modal, whose "is encoded by" tab (also
    migrated) renders correctly and whose Ontology tab (14 rows) lists
    `GO:0005634` among them → `(display)` on that row opens the
    Ontology modal for `GO:0005634` ("nucleus") itself: its Parents and
    Children tabs correctly show an empty state (no crash), its "QTL
    associated" tab likewise (0 real rows for this term), and its
    "Proteins associated" tab (at least 500 rows — `MAX_PAGE_SIZE`
    capped the exploratory `curl`, the real total is unknown) exercises
    real pagination both directions (Next from page 0 to page 1, then
    Previous back to page 0, each page showing different rows) against
    the live production SPARQL endpoint; `(in Sparql)` from inside a
    migrated table opens `/sparql-editor` with the expected `?property
    ?hasValue ?isValueOf` query pre-filled; a still-legacy tab
    (Orthology) opened right after a migrated one renders normally,
    confirming no collision with `processHtmlResult()` (which only
    touches the one `table.resultsTable` missing the `complete` class
    — the migrated component renders with that class already present,
    so legacy tabs never see it as a target); closing the modal and
    opening a different entity (QTL `210` closed, then Gene
    `AT4G18390` opened) starts fresh at page 0, exercising
    `onModalHidden`'s `unmountAllPaginatedResultTabs()` call; QTL `210`
    (found via a keyword search, since QTL id search itself doesn't
    accept the `qtaro.qtl/` prefix) shows "No results found." on both
    its migrated tabs, matching the known IRI-mismatch bug above, not a
    new crash.
    **Correcting an initial, untested claim**: clicking an
    already-active migrated tab again does not remount it.
    `AdvancedSearchModal.vue`'s `initModalEvent()` clears a nav-link's
    `onclick` after its first use, so only the very first click on a
    given tab ever calls its `searchX`/mounts the island — a later
    click on the same tab just shows the already-mounted DOM again via
    CSS (this is true of every tab, legacy or migrated, not something
    this step changed). The island therefore keeps its page across
    tab switches within one modal session, which is harmless and
    arguably better than a legacy full reset.
    **Not verified**: Pathway→Participating genes, for the same
    pre-existing reason as point 19's Pathway gap (zero Pathway-typed
    entities in the live store).
    **Remaining scope, updated**: the keyword form and the SPARQL Editor
    handoff (`(in Sparql)`, already matched exactly by this step but not
    migrated off the `.mdpre`/legacy-link mechanism itself) are still
    legacy at this point. The filtered tabs (Orthology/Regulators/PPI)
    are migrated in point 21; Publications in point 22; Gene's "Terms
    associated" in point 23; Expression in point 25; See also in point
    26; the SPARQL Editor handoff's own remaining legacy code (the
    keyword search results table) in point 27.
21. **✅ Added (2026-12-31) — Advanced Search's filtered paginated-table
    tabs migrated to native Vue, step 3 of point 15's planned rewrite.**
    The 3 tabs left out of point 20 because they carry a filter control
    (Gene/Protein's Orthology — relation: All/Ortholog/Paralog; Gene's
    Regulators — direction: All/Regulators/Regulated genes; Protein's
    PPI — min score 0-1000): `PaginatedResultTab.vue` gets an optional
    `filter` prop (a `<select>` or a number `<input>`, rendered above
    the nav buttons) rather than a second component. `fetchPage` grows
    a second `filterValue` argument (backward-compatible: an existing
    single-argument `fetchPage` from point 20 is still assignable,
    since a function can always be called with more arguments than it
    declares). Changing the filter resets to page 0 and refetches;
    filter state lives in the component itself, reset on every fresh
    mount — the same page/loading/error ownership point 20 already
    established, just extended. Matches `lib.js`'s now-removed
    `renderOrthologyRelationFilter`/`renderRegulatorsDirectionFilter`/
    `renderPpiMinScoreFilter` exactly (same labels/options); their
    removal also took `addNavButtons` with it (no caller left once
    `displayInformation`'s last two wrappers, in `gene.js` and
    `protein.js`, were removed — confirmed with `grep -w`, which is
    what tells it apart from `addNavButtonsADVS`, a different, still-
    live function `search.js`'s keyword search uses).
    **One behavior change from the legacy version**: the filter values
    used to be strings on the global `gene`/`protein` objects and
    survived closing the modal, carrying over to the next entity. The
    component now resets them on every fresh mount, matching how page
    state has worked since point 20 — a deliberate simplification, not
    a gap.
    **Verified with real clicks, `form_input` for the `<select>`s and
    real typing for the PPI field**: Gene `AT4G18390`'s Orthology tab —
    clicked to page 1 (so Previous is visible), switched the relation
    filter to Ortholog via `form_input`, confirmed via the network
    panel that the request carries `page=0&relation=ortholog` (filter
    change resets the page) and that a further Next carries
    `page=1&relation=ortholog` (pagination and a filter combine
    correctly, which an earlier verification pass had missed). Protein
    `Q93V43`'s Orthology tab — a different endpoint
    (`proteins/orthologs-paralogs/`), opened and filtered the same way,
    confirmed via the network panel. Regulators: All→Regulators was
    checked with a dispatched `change` event and a screenshot (12 rows,
    all tagged "Regulator"); All→Regulated genes was checked later with
    `form_input` against the network panel, confirming `direction=
    regulates`. PPI: typing 1000 into the min-score field
    shows the empty state with the filter control still visible (not
    swallowed by the empty-state branch); clearing the field restores
    all 8 rows. Entity-change reuse: with Paralog selected on Gene
    `AT4G18390`'s Orthology tab, clicking `(display)` on a paralog row
    opens a different gene (`AT1G35560`); that gene's own Orthology tab
    shows its own orthologs with the filter back to All — no filter
    state leaks across an entity change, the same guarantee point 20
    already gave for page state.
    **Pre-existing, confirmed on `main`, not introduced by this step**:
    the Orthology tab's result table (5 columns, including a free-text
    Species column) overflows the modal's right edge by about 82px on
    `AT1G35560`'s paralog-to-all transition — measured identically
    (`table.getBoundingClientRect().right` minus the modal content's)
    on `main`'s still-legacy Orthology tab and on this branch, same
    82px both times, so the filter row this step adds is not the
    cause; worth a follow-up CSS fix (e.g. an `overflow-x: auto`
    wrapper) but not blocking.
22. **✅ Added (2026-12-31) — Advanced Search's Publications tab
    migrated to native Vue, step 4 of point 15's planned rewrite.**
    Gene and Protein's Publications tab (`lib.js`'s now-removed
    `displayPublications()`, a numbered citation list) gets its own
    `PublicationsTab.vue` rather than reusing `PaginatedResultTab.vue`
    (point 20/21): a publication isn't an AgroLD graph entity — no
    URI/IRI column, no `(display)`/`(Visualize)`/`(in Sparql)` links,
    just author/title/journal/year and a DOI link.
    **No pagination at all, for either entity type, and deliberately
    so**: `genes/publications/` (`genes/dao.py:get_publications_of_gene_by_id`)
    takes `page`/`pageSize` and applies `LIMIT`/`OFFSET` in its SPARQL,
    but the query has no `ORDER BY`, and the raw `?pub` rows are then
    deduped by extracted PMID, batch-enriched through a single
    EuropePMC request, and year-sorted *after* that — all per page, so
    treating `rows.length === pageSize` as "more pages exist" (as
    `PaginatedResultTab.vue` does) would be wrong here: a page could
    come back short even with more real rows waiting, pages could
    overlap, and a later page could show newer papers than an earlier
    one. `proteins/publications/` (`proteins/dao.py:
    get_publications_of_protein_by_id`) never took `page`/`pageSize` at
    all. Both callers now request Gene with `pageSize=500` (the
    backend's `MAX_PAGE_SIZE` clamp) and Protein with no size param,
    and `PublicationsTab.vue` renders the single resulting list with no
    Next/Previous. Confirmed against the live store that this is safe:
    the gene with the most publications through this endpoint's real
    join path (`sio:SIO_010078` + `dcterms:references`), `AT4G26080`,
    has 80, and a raw, undeduplicated `COUNT(?pub)` grouped by gene
    that looked like evidence of a much larger one (70, on a different
    gene, from a count query that skipped `DISTINCT`) collapsed to the
    same number as the endpoint's own output once re-run with
    `DISTINCT` — i.e. not a sign of hidden truncation, a bad first
    query. Several more real genes were timed cold with `curl`: 5.5-6.5s
    each (`pageSize=500` and `pageSize=30` alike), all returning their
    full row count, well under the EuropePMC client's 15s timeout
    (`core/external_services.py:REQUEST_TIMEOUT`) that would otherwise
    make a slow lookup silently look identical to "no publications".
    This also surfaces publications the legacy tab silently capped at
    30 for Gene (it never wired up Next/Previous either, despite the
    backend accepting the params) — `AT4G26080` alone had 50 hidden
    this way.
    **Row shape**: `{doi, authorString, title, journalTitle, pubYear}`
    (`core/external_services.py:get_publications_from_europepmc_by_pmids`,
    one batched EuropePMC request per load, not one lookup per
    publication). First-author + "et al." extraction ported as-is.
    Confirmed live on `AT4G26080`: 2 of its 80 rows have no DOI — the
    "Available at" link is omitted for those instead of rendering a
    broken `doi.org/` URL, a latent bug in the legacy string-
    concatenation code. Empty state keeps the legacy wording "No
    publication found." (distinct from the generic tabs' "No results
    found.", still accurate). A EuropePMC lookup failure returns `[]`
    from the backend, so it renders identically to "no publications"
    with no way to Retry — a known limitation, not fixed here.
    `mountPublicationsTab`/its unmount share `paginatedResultTabBridge.ts`'s
    existing `mountedApps` map (no second bridge file), so the modal's
    existing unmount-on-close call sites already cover it.
    `displayPublications()` removed from `lib.js` (no remaining
    caller); `onModalHidden()`'s loop that zeroed any numeric property
    on the active entity object removed too — `currentPublicationPage`
    (now also removed, component owns its own state) was confirmed via
    `grep` to be the last one on any of the 5 entity objects, and
    none assigns a numeric property at runtime either (only `this.uri`).
    **Verified with real clicks and a direct `window.mountPublicationsTab`
    call**: Gene `AT4G26080` (80 rows, one list, no Next/Previous, the 2
    DOI-less rows render without a broken link) and Protein `P49597`
    (encoded by that same gene; confirmed by diffing both endpoints'
    titles — identical 80-item sets) both verified via real clicks;
    Retry verified by calling `window.mountPublicationsTab` directly
    with a `fetchPublications` that fails once (a real 400 from
    `geneId=%22`, confirming `fetchApiJSON`'s error message is readable
    text, not `[object Object]`) then succeeds — the error state shows
    Retry, clicking it shows "No publication found."; closing the
    modal and reopening the same gene re-fetches the real list with no
    leftover state from the forced-error test. Terms associated
    (its `onclick` was simplified as part of removing
    `currentPublicationPage`) re-checked working.
    `npx vue-tsc --noEmit` and `npm run build` both pass cleanly
    (correction: `--noEmit` was later found to be a no-op here, see point 28).
23. **✅ Added (2026-12-31) — Advanced Search's Gene "Terms associated"
    tab migrated to native Vue, step 5 of point 15's planned rewrite,
    and removal of the jQuery DataTables plugin.** `lib.js`'s
    `simpleDataDisplay()` (a generic key/value table built on the
    jQuery DataTables plugin) had exactly one caller in the whole
    frontend — `gene.js`'s `searchOntologicalTerms` — confirmed via
    `grep -n "\.DataTable("` across `frontend/`: the only other hit is
    `yasr.bundled.min.js`'s own internal config object
    (`YASR.plugins.table.defaults.datatable[...]`), a self-contained
    bundle with no relation to the external plugin. New
    `TermsAssociatedTab.vue` replaces it with a plain `<table>`: own
    `loading`/`error` state (with Retry, same pattern as
    `PaginatedResultTab.vue`/`PublicationsTab.vue`), client-side search
    (substring match across all 5 displayed columns: `id`, `name`,
    `namespace`, `def`, `evidence_code` — `subset` is dropped, as the
    legacy code already did with `delete rows[i].subset`) and sortable
    column headers (click toggles ascending/descending, default sort
    by `id` ascending, matching legacy DataTables' own default).
    **Pagination deliberately dropped** (no "Show N entries" control),
    confirmed safe by sampling 8 real genes end to end (`AT4G18390`=11,
    `AT4G26080`=11, `AT1G35560`=6, `AT3G01090`=15, `AT4G14400`=14,
    `AT4G08920`=42, `AT1G04400`=26, `AT4G33430`=13 — max 42, the
    endpoint has no `page`/`pageSize` at all) — the user explicitly
    approved this design (keep search/sort, drop pagination) over the
    alternative of porting DataTables' own client-side pager.
    With `simpleDataDisplay()`'s only caller gone, the jQuery DataTables
    plugin itself was removed outright: the `addPlugin()` load of
    `public/scripts/jquery.dataTables.min.js` and the `<style>` block's
    `@import` of `src/assets/css/jquery.dataTables.min.css` in
    `AdvancedSearch.vue`, plus both files themselves. A third copy,
    `public/styles/jquery.dataTables.min.css`, was found unreferenced
    anywhere (confirmed via `grep`) and deleted too — not a duplicate
    of the one actually imported, just dead weight left over from an
    earlier change. The same delete-outright precedent as
    `knetmaps-lib.min.js`/`knetmaps.js` in point 19. Verified live on
    `/sparql-editor`: `grep -in yasr` on `SparqlEditor.vue` does find
    hits (`yasrbtn` CSS classes, a `<div id="yasr">` container, a
    `yasr.min.css` import) — the page's styling and a leftover
    container id still reference YASR's naming — but no actual YASR
    *library* call (no `new Yasr(...)`, no load of
    `yasr.bundled.min.js`); its own Table/JSON/Graph tabs are custom
    Vue-rendered, not driven by the YASR plugin itself, which
    `AdvancedSearch.vue` loads separately for an unrelated purpose. A
    plain `SELECT ?s ?p ?o WHERE {?s ?p ?o} LIMIT 10` still renders its
    Table tab correctly after the CSS import was removed, with no new
    console errors (only pre-existing Grammarly browser-extension
    noise, unrelated to this change).
    **A pre-existing "data gap" finding from the investigation leading
    into this tab, revisited and corrected**: the user shared a link to
    AgroLD's current schema
    (`AgroLD_ETL`@`master:model/agrold_schema.owl`) mid-task, prompting
    a re-check of why `_get_onto_terms_associated_with_gene_sparql`'s
    AgroLD-local SPARQL merge path (the `participates_in`/
    `located_in`/`has_function`/`expressed_in`/`expressed_at` union,
    alongside the Gramene-sourced path that in practice supplies every
    row seen in testing) never contributes any rows. The schema shows
    the DAO's query uses **neither** of two possible correct forms:
    not the real OBO identifiers (e.g. `participates_in` is actually
    `http://purl.obolibrary.org/obo/BFO_0000056`, not the DAO's literal
    `.../obo/participates_in`), nor the schema's own
    `http://purl.agrold.org/vocabulary/...` namespace. Checking the
    live store directly against every namespace variant (the DAO's two,
    the schema's snake_case and camelCase aliases, and the real coded
    `BFO_`/`RO_` IRIs) settles this as **two different findings, not
    one**:
    - `participates_in`, `located_in` and `has_function` (any variant
      tried, including the real `BFO_0000056`/`BFO_0000082`/
      `BFO_0000085` IRIs) return **zero triples store-wide** — a
      genuine data gap, not a namespace bug: the ETL has not loaded
      this kind of direct gene/protein annotation at all, so no DAO fix
      would surface anything today.
    - `expressed_in` and `expressed_at` are **not** a data gap —
      they're confirmed backend bugs, the same pattern for both.
      `http://purl.obolibrary.org/obo/RO_0002206` (the real OBO IRI for
      "expressed in") has 8425 real triples, and
      `http://purl.agrold.org/vocabulary/expressedAt` (camelCase) has
      2196 — in the live store, grouping both by subject type (`COUNT
      DISTINCT ?s`, not `COUNT(*)` — the 8425/2196 triple counts are
      higher than the 8414/2194 distinct-subject counts simply because
      some subjects carry more than one triple for the same predicate,
      not because of any untyped subject) confirms every typed subject
      found is a **Protein** (e.g. `purl.uniprot.org/uniprot/O82191`),
      never a Gene. The DAO query for both predicates uses the wrong
      IRI (`http://www.southgreen.fr/agrold/vocabulary/expressed_in`/
      `expressed_at`, wrong domain, and for `expressed_in` also the
      wrong form — a spelled-out name instead of the real `RO_0002206`
      code) **and** binds the gene's own URI directly as subject with
      no bridge through its encoded protein(s) — so correcting the IRI
      alone would still not surface this data for a gene query.
      Checked against `AT4G08920`'s own encoded protein (`Q43125`):
      it has 0 `expressedAt` triples but **1** `expressed_in`
      (`RO_0002206`) triple — i.e. this specific protein does carry
      real `expressed_in` data that the DAO's gene-only query structure
      still can't reach (no bridge through the encoded protein), which
      is a sharper demonstration of the same bug rather than a
      counter-example. The subject-type mismatch (Protein vs. Gene) and
      the wrong IRIs are independently confirmed against the live store
      as a whole, not specific to this one gene/protein pair.
      **Out of scope for this frontend PR** — flagged as a backend DAO
      bug to report/fix separately
      (`ontologies/dao.py:_get_onto_terms_associated_with_gene_sparql`).
    **Verified with real clicks and a few direct
    `window.mountTermsAssociatedTab` calls**: `AT4G08920` (42 rows,
    confirmed via `document.querySelectorAll(...tbody tr).length`)
    renders with default ascending `id` sort (▲), searching "light"
    correctly filters to rows matching that substring in `name`/`def`,
    clicking `id` again reverses to descending (▼), and clicking a
    different header (`name`) sorts by it instead (▲) — all distinct
    from the default-sort column. `AT1G35560` (6 rows) renders
    correctly at a much smaller count. A search with no match shows
    "No matching terms." without touching the table. Retry verified
    the same way as point 22's Publications test: a direct
    `window.mountTermsAssociatedTab` call with a `fetchTerms` that
    fails once (a real 400 from `geneId=%22`) then succeeds on Retry,
    restoring the real 6-row list. A direct call with an empty array
    shows "No associated Terms have been found."; one with a row
    missing `evidence_code` renders that cell as blank, not the string
    `"undefined"` (the same class of bug point 18/20 already guarded
    against for an absent key). Closing and reopening the same gene's
    modal remounts fresh with no leftover search text or reversed sort
    from the previous session. A fresh `/advanced-search` page load's
    console showed no new errors (only the 2 known pre-existing
    harmless "Access to storage is not allowed from this context"
    exceptions); `/sparql-editor`'s console, checked separately after
    the DataTables CSS removal, showed only unrelated Grammarly
    browser-extension noise, not even those 2 exceptions.
    **Two known backend limitations, not fixed here, both confirmed
    live rather than assumed** (prompted by the user flagging that
    Gramene's service might itself be deprecated — checked and it
    isn't: `http://data.gramene.org/v58/genes?q=AT4G08920&...` returns
    HTTP 200 with a real, exact-matching entry whose `annotations`
    carry both `GO` and `PO` data):
    - `get_onto_terms_associated_with_gene_gramene`
      (`core/external_services.py`) loops `for onto in ("GO", "PO",
      "TO"): if onto in annotations: return annotations[onto]...` —
      it **returns on the first non-empty ontology found**, silently
      dropping the other two even when a gene has annotations in more
      than one. Confirmed live: Gramene's own response for `AT4G08920`
      has both `GO` and `PO` entries, but
      `/api/ontologies/terms/associated-with-gene/?geneId=AT4G08920`
      returns 42 rows, **all three GO namespaces
      (`biological_process`/`cellular_component`/`molecular_function`),
      zero PO rows** — i.e. every row seen in this migration's testing
      undercounts whenever a gene also has PO/TO annotations, not just
      when Gramene is unreachable.
    - A genuine Gramene lookup failure (service down, timeout, or no
      matching entry) still renders identically to a real "no terms"
      result in the UI — no way to tell the two apart or retry
      differently, the same class of limitation already noted for
      Publications' EuropePMC dependency in point 22.
    `npx vue-tsc --noEmit` and `npm run build` both pass cleanly
    (correction: `--noEmit` was later found to be a no-op here, see point 28).
    **✅ Both backend limitations above fixed (2027-01-01), together with
    point 24's tracked item, after the user suggested replacing the
    Gramene call outright with local SPARQL** (AgroLD's own store has
    since loaded at least GO annotations, which it hadn't at the time of
    the original investigation) — see point 24 for what was checked and
    what was actually implemented; that investigation found the "only
    the first non-empty ontology" limitation above applies identically
    to the still-broken `expressed_in`/`expressed_at` bridging gap noted
    earlier in this point, both fixed in the same change.
24. **✅ Fixed (2027-01-01), superseded from its original "Gramene v58→v70
    migration" framing — Gramene's GO/PO/TO lookup now merges with a
    local SPARQL lookup, fixing point 23's "only the first non-empty
    ontology" bug and its `expressed_in`/`expressed_at` gene-to-protein
    bridging gap at the same time.** This point originally tracked
    Gramene's REST API having moved on to a new version (`v70`) not
    backward-compatible with the query shape
    `get_onto_terms_associated_with_gene_gramene` sends. **Correcting
    that original finding**: re-tested live while scoping this fix,
    `v70`'s `annotations.GO/PO.entries` shape is in fact identical to
    `v58`'s (same `id`/`name`/`namespace`/`def`/`subset`/`evidence_code`
    fields) — the original claim that this shape was replaced by a
    sparser `xrefs` array (id + evidence code only, no text) was wrong;
    `xrefs` exists on both versions too, alongside `annotations`, not
    instead of it. Only the query param (`q=` → `idList=`) would need to
    change for a `v70` migration — not attempted here, since the user's
    own suggestion below made the external dependency itself unnecessary
    for GO, which matters more than which Gramene version is called.
    **What was actually checked and done instead**: the user pointed out
    AgroLD's own SPARQL store now has GO annotations loaded that it
    didn't when `_get_onto_terms_associated_with_gene_sparql` was
    written (point 23). Confirmed live before changing anything:
    - The real local path is `gene -sio:SIO_010078-> protein
      -(any relation)-> term`, the same encodes-bridge
      `genes/dao.py`'s own publications lookup already uses — a gene
      never carries these relations directly (0 triples, confirmed for
      `AT4G08920` itself). The relation linking protein to term varies
      by how that species' data was loaded: `vocab:classifiedWith` for
      Arabidopsis (5.5M triples store-wide), `rdfs:seeAlso` for wheat
      (per `querypatterns.ts`'s own existing comment) — matching any
      predicate and filtering on the term's own IRI, the same
      predicate-agnostic style `get_onto_terms_associated_with_protein`
      already uses, is what actually finds them regardless of which one
      a given species used.
    - **GO**: well covered locally — for `AT4G08920`/`Q43125`, local
      SPARQL alone returns 54 distinct GO terms, *more* than Gramene's
      42 for the same gene.
    - **PO and TO**: confirmed **absent from the local store entirely**
      (0 triples, any predicate tried) — migrating to local-only would
      have silently dropped the 33 PO entries Gramene has for this same
      gene. `evidence_code` is also absent locally (confirmed by an
      existing code comment: the older `vocab:evidence_code` predicate
      this mirrors already has zero triples store-wide).
    - Coverage isn't uniform either: a sampled rice gene
      (`LOC_Os01g62510`) has no `sio:SIO_010078` link to any protein at
      all, so the local lookup alone would return nothing for it, same
      as it already does for the wheat transcripts `querypatterns.ts`
      reaches (no gene bridges to them via `SIO_010078`).
    Given this — local GO is richer for some genes, Gramene alone still
    covers PO/TO and genes with no local protein bridge, coverage isn't
    symmetric — the user chose to **merge both sources** rather than
    replace one with the other (**option 2** of three offered: local-only,
    merge, or just correct the v70 documentation and keep Gramene as is).
    **Implementation**: `core/external_services.py:
    get_onto_terms_associated_with_gene_gramene` now merges all
    non-empty `GO`/`PO`/`TO` entries instead of returning on the first
    one found — fixes point 23's bug directly. `ontologies/dao.py:
    _get_onto_terms_associated_with_gene_sparql` (the function
    `get_onto_terms_associated_with_gene` already merges Gramene's
    result with, de-duplicated by term id) is rewritten to the
    `SIO_010078`/predicate-agnostic query above instead of its old,
    always-empty `participates_in`/`located_in`/`has_function`/
    `expressed_in`/`expressed_at` union — fixes point 23's bridging gap
    for the predicates that did carry data. `namespace`/`def` are
    `OPTIONAL` (a term is still reported by id/name if either is
    missing); `evidence_code` isn't selected, since it isn't stored
    locally at all — same as a genuinely absent key elsewhere, the tab
    already renders it blank (point 18). Verified live:
    `GET /api/ontologies/terms/associated-with-gene/?geneId=AT4G08920`
    now returns 113 rows (up from 42), no duplicate ids, spanning both
    GO and PO namespaces (`plant_anatomy`/
    `plant_structure_development_stage` among them, confirming the
    Gramene-merge fix); the same endpoint for `LOC_Os01g62510` still
    returns `200 []`, not an error, confirming a gene with no local
    bridge and no Gramene match degrades the same way as before. Covered
    by 4 new tests: 2 in `core/tests.py`
    (`GrameneOntoTermsMergeTests`, mocking `requests.get`) and 2 in a new
    `ontologies/tests.py` (`OntoTermsAssociatedWithGeneSparqlTests`,
    mocking `execute_select`) — the first tests for that app. Full
    backend suite: 45/45 pass.
25. **✅ Added (2027-01-01) — Advanced Search's Gene "Expression" tab
    migrated to native Vue, step 6 of point 15's planned rewrite.**
    Gene-only (confirmed via `grep`: no other entity script has an
    Expression tab or a `viewExpression`-equivalent function) — three
    static external links (Expression Atlas, IC4R Rice Expression
    Database, IC4R Information Commons for Rice), no backend fetch at
    all. New `ExpressionTab.vue` replaces `gene.js`'s
    `$("#expressionResult").html(...)` string concatenation with Vue's
    `:href` binding (`encodeURIComponent`-wrapped), which also removes
    the unescaped-string-concatenation pattern as a side effect of the
    rewrite, though the risk was always low (the value comes from the
    clicked entity's own URI, not raw user input). The simplest
    migration in this series so far: no loading/error/Retry state
    needed, since there is nothing to fetch.
    **Checked before writing any code, since a stale dead link would be
    silently carried forward by a naive 1:1 port**: real HTTP probes
    (`curl`, then a real browser for EBI since a bot-looking `curl`
    request got a misleading 403) on `AT4G08920` (Arabidopsis) and one
    real rice gene (`LOC_Os12g44110`, found via a live SPARQL query,
    `FILTER(CONTAINS(STR(?gene), 'LOC_Os'))`) found:
    - **Expression Atlas** (`ebi.ac.uk/gxa/genes/...`): URL scheme
      confirmed still correct (cross-checked against cached real
      example URLs via a web search, e.g. `AT2G28950`), but a real
      browser got a generic 500 error page on `AT4G08920`,
      `AT2G28950` (a cached known-good example) and even the
      service's own `/gxa/home` landing page — the home page erroring
      too is the strongest signal this is a live, general EBI-side
      outage right now, not something specific to one gene or a
      permanent URL-scheme change. (The rice gene itself only got a
      plain `curl` 403, not independently confirmed in a real browser.)
    - **IC4R Rice Expression Database** (`expression.ic4r.org`):
      confirmed dead at the DNS level — `NXDOMAIN`, the subdomain no
      longer exists at all.
    - **IC4R Information Commons for Rice** (`ic4r.org`): the domain
      itself still resolves (Cloudflare-fronted). One request with a
      browser user agent got a Cloudflare 522 (origin server
      unreachable); two earlier plain `curl` requests without one
      simply timed out with no response — consistent with the origin
      being down, not confirmed identically on every attempt.
    Put to the user rather than decided silently: a dead link found
    mid-migration is a product decision, not a code one. Offered as a
    multiple-choice question (keep all 3 as a faithful 1:1 port; drop
    only the 2 confirmed-dead IC4R ones; drop all 3) — **the user
    picked "keep all 3 unchanged."**
    **Verified with real clicks through the actual modal flow (not just
    a direct mount call, which alone couldn't distinguish the new code
    from a cached old script) and a direct `window.mountExpressionTab`
    call for a second gene**: `AT4G08920`'s Expression tab renders its
    3 links with `href`s identical to the legacy version's output
    (`https://www.ebi.ac.uk/gxa/genes/AT4G08920`,
    `http://expression.ic4r.org/global-search?gene=AT4G08920`,
    `http://ic4r.org/genes/IC4R-AT4G08920`); closing that modal,
    searching a different gene (`AT1G35560`) and opening its own
    Expression tab confirms
    `!!document.querySelector('#expressionResult .expression-tab')` is
    `true` (the new component, not stale markup) with 3 `AT1G35560`
    links. A direct `window.mountExpressionTab('tempExpressionTest',
    'LOC_Os12g44110')` call into a throwaway container (the app's own
    Gene keyword search didn't return a result for this one rice gene
    ID when tried — a separate observation, not investigated or fixed
    here) confirms all 3 `href`s update for a rice gene name too. No
    new console errors (only the 2 known pre-existing harmless "Access
    to storage is not allowed from this context" exceptions).
    `npx vue-tsc --noEmit` and `npm run build` both pass cleanly
    (correction: `--noEmit` was later found to be a no-op here, see point 28).
    **Remaining scope of point 15's rewrite**: See also (custom list
    rendering, `gene.js`'s `searchMoreInformations`, confirmed via
    `grep` to be Gene-only like Expression) is migrated next, in point
    26 — alongside the keyword form and the SPARQL Editor handoff
    (`(in Sparql)`) — see point 15's own updated text.
26. **Added (2027-01-01) — Advanced Search's Gene "See also" tab
    migrated to native Vue, point 15's last modal-tab migration.**
    `gene.js`'s `searchMoreInformations` built each link by string
    concatenation into `<a href="...">` (the data observed is always a
    well-formed URI, checked with a `FILTER(!STRSTARTS(STR(?link),
    "http"))` query that returned zero rows, but nothing enforces that)
    and never passed `page`/`pageSize`, so it always fetched page 0 at
    the backend's default page size (10, per `core/pagination.py`) and
    dropped the rest. A live count found genes with over 5000 distinct
    see-also links. New `SeeAlsoTab.vue` adds real Next/Previous
    pagination (its own simple list, not `PaginatedResultTab.vue`,
    since a see-also row is a single external link rather than a
    generic AgroLD entity) and uses Vue's text/`:href` binding instead
    of string concatenation.
    Pagination was checked before relying on it, since the DAO query
    has no `ORDER BY` (the same shape flagged for Publications in point
    22): looping `pageSize=500` for a gene with 5313 links returned
    5313 unique rows with no gaps or duplicates, and fetching 10 pages
    at `pageSize=30` returned 300 unique rows. Both passed, so the
    backend query was left as is.
    Verified with real clicks: `AT4G08920` (6 links) and `AT1G35560` (4
    links) each render correctly with no pagination controls, found
    through the app's own Gene search and `(display)`. The 5313-link
    gene was also found through the app's own search and opened via
    `(display)`; its See also tab's real Next button was clicked and
    showed a different, later page. The Previous-button round trip back
    to page 0's exact original list was checked through a direct
    `window.mountSeeAlsoTab` call against the real API, not through a
    second click in that same modal session. Empty-page, error and
    Retry states were checked with a fake `fetchPage` (30 rows, then
    empty with Previous still visible, then a rejection showing Retry,
    then recovery). No new console errors. `npx vue-tsc --noEmit` and
    `npm run build` both pass (correction: `--noEmit` was later found
    to be a no-op here, see point 28).
    **Scope note**: every modal tab's content is now a native Vue
    island. The keyword search form, each entity script's own
    scaffolding, the Bootstrap modal, and the `ModalContext`/`invoke()`
    bridge are still legacy — see point 15's own text. (The SPARQL
    Editor handoff's own last piece of legacy code, the keyword search
    results table, is migrated next, in point 27.)
27. **✅ Added (2027-01-01) — Advanced Search's keyword search results
    table migrated to native Vue, retiring the last legacy
    implementation of the "(in Sparql)" handoff.** Asked to continue
    point 15's separately-listed "SPARQL Editor handoff" item, a grep
    for its only remaining legacy code (`lib.js`'s `processHtmlResult()`)
    found a single caller: `search.js`, the keyword search form's own
    results table (the "Id | URI | graph | keyword_reference" table
    shown on `/advanced-search` before any modal opens) — every modal
    tab already used the native `PaginatedResultTab.vue` version of this
    same handoff from earlier steps. So "migrate the handoff" meant
    migrating this one table, not the keyword form's own `<input>`/
    dropdown/button UI, which point 15 lists as a separate remaining
    item and stays legacy.
    An advisor review before implementation caught a mounting-lifecycle
    bug the naive approach would have hit: mounting the new table
    through the existing `paginatedResultTabBridge.ts` (the shared
    `mountedApps` map every modal-tab island uses) would have it
    destroyed by `AdvancedSearchModal.vue`'s `unmountAllPaginatedResultTabs()`,
    called unconditionally on every modal open *and* close — the
    keyword results table would vanish the instant any entity modal was
    opened or closed. Fixed by making the new component a genuine
    declarative child in `AdvancedSearch.vue`'s own template instead
    (`<KeywordSearchResults v-if="searchType" :key="searchSeq" ... />`,
    `searchSeq` incrementing on every search to reset to page 0),
    entirely outside that bridge's lifecycle.
    New `KeywordSearchResults.vue` wraps the existing
    `PaginatedResultTab.vue` (`fetchPage` needing only `page`, not the
    `filterValue` the prop type also allows — the same assignability
    already used elsewhere). It reads the species scope directly from
    `useSpeciesStore()` instead of through the `window.getSpeciesTaxonScope`
    bridge `search.js` needed (removed along with it, since nothing else
    used it). `AdvancedSearchForm.vue`'s submit handler now `emit`s a
    `search` event instead of calling the legacy global `search()`.
    `PaginatedResultTab.vue` gained a `keyword_reference` column
    renderer: the backend wraps matched terms in literal `<b>...</b>`
    markers (Virtuoso's `bif:search_excerpt`, via
    `core/sparql_client.py:keyword_search`) for highlighting. Rather
    than `v-html` (which the legacy `buildResultTable()` also avoided,
    with a narrower, easier-to-get-wrong, hand-written escape/un-escape
    dance — see point 12), the new `keywordReferenceParts()` splits the
    raw string on the `<b>...</b>` markers and renders each part through
    ordinary Vue text interpolation, auto-escaped either way — a bold
    part can never execute as markup even if a future data source
    stopped being well-formed.
    `search.js` was deleted outright (confirmed via grep: its only
    caller of the global `search()` was itself and the form's click
    handler, both gone). From `lib.js`: `buildResultTable()`,
    `processHtmlResult()`, `addNavButtonsADVS()` (confirmed zero
    remaining callers) and the already-dead `displayHoldMessage()`/
    `removeHoldMessage()`/`displayResult()` (YASR-based, already
    unreachable before this change) were removed; `escapeHtml()` stays,
    still used by `dispalyHeader()`.
    **Found along the way, not fixed (pre-existing, present identically
    in the legacy table)**: the Next button only renders when
    `rows.length === pageSize`, so a short page followed by a non-empty
    later page hides Next and strands the user. Confirmed live, not
    hypothetical, on two different entity types: `genes/by-keyword/
    ?keyword=gene&pageSize=30` returns 21 rows on page 0 and 27 on page
    1; `proteins/by-keyword/?keyword=kinase&pageSize=30` returns 22 rows
    on page 0 and 23 on page 1 — both times a strictly-less-than-30 page
    0 is followed by a non-empty, unreachable page 1.
    Traced to `core/sparql_client.py:keyword_search`: `LIMIT`/`OFFSET`
    (via `add_limit_offset`) are inserted right after the *inner*
    subquery's `ORDER BY`, i.e. at the per-matched-triple level (one row
    per `?s1`/`?o1` match), before the *outer* query's `SELECT DISTINCT
    ?Id` with `GROUP_CONCAT(DISTINCT ?o1 ...)` collapses every match for
    the same entity down to one row. An entity matched by more than one
    triple (e.g. the keyword appearing in more than one of its indexed
    text properties) consumes more than one of the inner query's
    `LIMIT` slots for a single output row, so a page can come back with
    fewer than `pageSize` distinct entities even though later pages
    still hold real, unseen ones — "request one extra row to detect a
    next page" would not reliably fix this, since the shortfall isn't
    bounded by one. Not fixed in this step (out of scope: a backend
    query-shape issue, shared by every `PaginatedResultTab.vue` consumer
    of keyword search, not introduced here) — a sound frontend-only
    mitigation would be to keep Next available until a page actually
    comes back empty, rather than trying to detect the exact boundary;
    the real fix on the backend side would move `LIMIT`/`OFFSET` onto
    the final distinct/grouped row set instead of the inner match-level
    one.
    Verified with real clicks, going through the app's own nav menu
    (Home → Search → Advanced Search) rather than a URL load, to
    exercise a real mount/remount rather than a fresh page load every
    time: QTL keyword "drought" (30 rows on page 0, confirmed via
    `document.querySelectorAll` count) — Next shows page 1 (551, 508,
    550, ...), Previous returns to the exact page-0 list (298, 382,
    282, ...), Next again reproduces page 1; typing a new keyword
    ("quality") without reloading resets to page 0 with no Previous
    button, and renders its own highlighted keyword ("Eating
    **quality**.") correctly — confirming the `:key="searchSeq"` remount
    actually fires on a fresh search, not just on first mount. `(display)`
    on a QTL row opens its modal (itself showing the known, pre-existing
    `qtaro.qtl/` vs `qtl/` IRI-mismatch "No results found.", unrelated to
    this change — see point 20); closing it leaves the results table
    exactly as it was (the mounting-lifecycle fix above, confirmed live,
    not just by code reading). `(in Sparql)` clicked from the keyword
    table itself (QTL `551`) and separately from a modal tab (Gene
    `AT4G08920` → Proteins, itself a native Vue tab since point 20 —
    same shared `PaginatedResultTab.vue` (in Sparql) link, reused
    unchanged by this step → protein `Q43125`) both correctly open
    `/sparql-editor` with the expected `PREFIX uri:<...>` query
    pre-filled and "Query loaded from chat" shown (that status wording,
    inherited unchanged from the chat page's own handoff, applies here
    too — not new, not fixed in this step). The Enter key correctly
    triggers a search (used for every search above, not just confirmed
    once; also re-verified after leaving the page via the app's own nav
    and returning, see below). A non-Ontology search's request carries
    `taxonIds=...` (confirmed via the network panel for a QTL search —
    the species scope was "Cereals" in this browser session, from an
    earlier step's test left in `localStorage`, not the "all species"
    default; the ids sent matched that group's own list, not an empty
    filter); an Ontology search's request carries no `taxonIds` at all
    regardless of the scope (confirmed the same way) — both match the
    legacy behavior exactly.
    **Reset from a non-zero page, and a genuine leave-and-return,
    re-verified after an advisor review found the first pass of this
    checklist incomplete**: QTL "drought" → Next (confirmed page 1) →
    typed "quality" without reloading → the request carried `page=0`
    (confirmed via the network panel, not just the rendered rows) with
    no Previous button shown. Separately, already on Advanced Search
    with results displayed, clicked the AgroLD logo to reach Home, then
    Search → Advanced Search again through the app's own nav menu (a
    real unmount of the previous instance, not the first pass's
    from-Home-only mount) — the form reset empty; searching Protein
    "kinase" produced exactly one GET (confirmed via the network panel,
    ruling out a leftover mounted instance also fetching), correctly
    spaced bold keyword highlighting ("Mitogen activated protein
    **kinase** **kinase** **kinase**..."), and `(display)` on a row
    opened its modal normally.
    **Not verified through the UI**: Ontology keyword search — "nucleus"
    and "growth" both returned empty results in manual testing (no
    working Ontology keyword was found); only its empty-result rendering
    and its correct omission of `taxonIds` were confirmed, not a real
    non-empty Ontology result set. Pathway keyword search was not tried
    at all, for the same pre-existing zero-Pathway-data reason already
    noted in points 19/20.
    No new console errors beyond the 2 known pre-existing harmless
    "Access to storage is not allowed from this context" exceptions.
    `npx vue-tsc --noEmit` and `npm run build` both pass cleanly
    (correction: `--noEmit` was later found to be a no-op here, see point 28).
    **Remaining scope of point 15's rewrite, superseded by point 28**:
    at this point only the keyword search form's own
    `<input>`/dropdown/button UI (still jQuery-bridged through
    `window.SearchContext`) and the entity-script/modal scaffolding
    remained legacy — the form itself was migrated next, in point 28.
28. **✅ Added (2027-01-01) — Advanced Search's keyword search form
    migrated to native Vue, retiring `window.SearchContext`.**
    `AdvancedSearchForm.vue` was already a `.vue` SFC, but its entire
    behavior lived inside a `$(document).ready(...)` jQuery block:
    wiring the "Filter by" dropdown's 5 items, the Enter-key shortcut,
    the Search button's validation/submit, and declaring
    `window.SearchContext = {type, uri, keyword, ACTIVE}` for
    `AdvancedSearchModal.vue` to read. Rewritten with local `ref`s
    (`selectedType`/`selectedLabel`/`placeholder`/`keyword`/`message`/
    `dropdownOpen`) and no jQuery at all; `type`/`keyword` stay local
    until the Search button (or Enter) emits `search`, matching the
    existing `emit`-based contract `AdvancedSearch.vue` already
    consumed (point 27).
    **`window.SearchContext` fully retired, not just emptied** — a grep
    across `src/`/`public/scripts/` before starting found only 2 live
    reads of it outside the form itself, both in
    `AdvancedSearchModal.vue`: `SearchContext.uri = ...` (a write with
    no reader anywhere — dead code, deleted) and
    `ModalContext.ACTIVE = window[SearchContext.type]`, used only on
    the very first modal open (`MODAL_OPEN == 0`) as a fallback for
    `ModalContext.ACTIVE = window[n]` (`n` being the clicked `.mdpre`
    link's own `name` attribute). Confirmed via grep that `.mdpre` is
    emitted only by `PaginatedResultTab.vue` now (point 20), which
    always sets `:name="entityType"` correctly on every such link — so
    `n` is reliable on every call, not just after the first. The
    `MODAL_OPEN == 0` branch was therefore dead weight:
    `initModalContent(n)` now always uses `window[n]`, with no
    behavior change (verified live: opening a QTL entity first, a Gene
    entity first, and a Gene modal's own "Proteins" tab leading into a
    second, nested Protein modal all resolved to the correct entity
    script).
    **Vue-managed dropdown, not Bootstrap's**: `data-toggle="dropdown"`
    was dropped — the menu's visibility is now driven entirely by a
    `dropdownOpen` ref, closed on selection, on an outside click
    (`document.addEventListener('click', ...)`, added in `onMounted`
    and removed in `onBeforeUnmount`) and on Escape. Live DOM inspection
    on `main` first confirmed arrow-key navigation was never functional
    in this dropdown to begin with (focus stayed on the toggle button),
    so the rewrite doesn't need to add it to match existing behavior.
    **Bug found and fixed during browser verification, not by code
    review**: an initial `v-show="dropdownOpen"` never actually showed
    the menu. Bootstrap's own `.dropdown-menu` CSS rule sets
    `display: none` unconditionally (relying on a sibling `.show`
    *parent* class, no longer toggled since Bootstrap's JS/data-API is
    bypassed here, to override it via a CSS combinator) — `v-show`
    merely clears Vue's own inline override and falls back to that
    base rule, which stays `none` either way. Fixed with an explicit
    `:style="{ display: dropdownOpen ? 'block' : 'none' }"`, which wins
    over the class rule regardless. Caught live (`aria-expanded`
    flipped to `true` on click, but the menu's computed `display`
    stayed `none`) rather than assumed from reading the CSS.
    **Dead "History" button removed**: `#historyAdvanced`/
    `#historyAdvancedList`/`#historyAdvancedListPush` had no code
    anywhere populating or reading the panel (confirmed by grep) — a
    never-implemented feature, not a regression. Put to the user rather
    than silently kept or dropped; they chose to remove it.
    **`vue-tsc --noEmit` discovered to be a no-op, correcting every
    prior "type-check passes" claim in points 16–27**: the root
    `tsconfig.json` uses TypeScript's project-references style
    (`"files": []`, only `references`), under which `vue-tsc --noEmit`
    silently checks nothing. The real command — matching `package.json`'s
    own `"type-check": "vue-tsc --build"` script — is `vue-tsc --build`.
    Run against clean `main` before this step's changes: **36 real
    pre-existing errors**, 27 of them inside `AdvancedSearchForm.vue`
    itself (almost all `Cannot find name '$'`/`Property 'SearchContext'
    does not exist on type 'Window'`, from the removed jQuery block).
    After this rewrite, `vue-tsc --build --force` shows exactly the
    same **9** errors as the unrelated baseline (`Footer.vue`/
    `Documentation.vue`/`ApiDoc.vue`/`AdvancedSearchModal.vue` missing
    declaration files, `conceptGraph.ts`'s cytoscape `Stylesheet` type,
    `SparqlEditor.vue`'s one ref-type mismatch, and `AdvancedSearch.vue`'s
    3 `Cannot find name 'YASR'` errors — the latter also confirms the
    YASR block flagged as "probably dead" in point 27 is not
    type-checked/declared anywhere either, a second signal it's unused)
    — confirming this rewrite fixed every
    `AdvancedSearchForm.vue`-specific error and introduced none. Every
    prior "`npx vue-tsc --noEmit` passes cleanly" claim in points 16–27
    verified nothing; `vue-tsc --build` is the command to use from here
    on.
    **Verified with real clicks.** On a page loaded directly at
    `/advanced-search` (a narrowed browser window, not the responsive
    breakpoint itself — the resize tool couldn't reliably size the
    viewport below ~778px in this environment): searching with no type
    selected shows "Select a type please" with no request sent
    (confirmed via the network panel); selecting QTL, searching
    "drought", sends exactly one GET
    (`qtls/by-keyword/?keyword=drought&...`) and renders the same rows
    as before this change; switching the filter dropdown to "Gene"
    *without* submitting leaves the QTL results on screen unchanged,
    and clicking `(display)` on a QTL row still opens a `QTL > 298`
    modal (not Gene) — proving the type/keyword stay local until submit
    and don't leak into already-rendered rows; from inside that flow,
    searching Gene `AT4G08920`, opening its modal, and clicking
    `(display)` on its Proteins tab's one row correctly opens a nested
    `PROTEIN > Q43125` modal (exercising the `MODAL_OPEN >= 2` branch
    post-cleanup); the dropdown closes on an outside click and on
    Escape.
    On a separate tab, through the app's own nav (Home → Search →
    Advanced Search, not a URL load), with a gene search already
    mounted from a prior run: leaving via the AgroLD logo, reopening
    Advanced Search from the nav menu, selecting Gene, and submitting
    `AT4G08920` with **Enter** (not the button) sent exactly one new
    GET, confirming no stale mounted instance double-fetched; clicking
    `(Visualize)` on that result correctly opened its `GENE >
    AT4G08920` modal (the same `window[n]` resolution exercised from a
    different `.mdpre` link than `(display)`); selecting each of the 5
    types in turn (Gene, Protein, QTL, Pathway, Ontology) was checked
    via the DOM directly (`#afft`'s text, `#keyword`'s placeholder, and
    the menu's computed `display`), confirming each updates the label
    and placeholder and closes the menu. No new console errors beyond
    the 2 known pre-existing harmless "Access to storage is not
    allowed from this context" exceptions.
    **Existing behavior confirmed, not changed**: an empty keyword is
    still sent (no extra validation was added beyond "a type must be
    selected", matching the pre-existing form). Checked what the
    backend actually does with it, via a direct `curl` against
    `GET .../qtls/by-keyword/?keyword=&...`: **HTTP 502**, with
    `detail` showing Virtuoso's own error — `XM028: Free-text
    expression, line 1: phrase consists of noise words exclusively` —
    from `core/sparql_client.py:keyword_search`'s generated
    `?o1 bif:contains '("")'`. Rendered by the existing error UI
    (`PaginatedResultTab.vue`'s error state, with Retry), not a crash.
    Pre-existing on `main`, out of scope here — tracked as its own
    follow-up in point 29.
    `npm run build` passes cleanly.
29. **✅ Fixed (2027-01-01) — an empty keyword search returned HTTP 502
    instead of a 400.** Found while verifying point 28's keyword search
    form preserves its pre-existing "no extra validation beyond a type
    being selected" behavior: a type selected with no keyword text still
    submits (by design, unchanged), and the backend's `GET
    /api/<entity>/by-keyword/?keyword=&...` used to fail with a **502**
    from Virtuoso's own error: `XM028: Free-text expression, line 1:
    phrase consists of noise words exclusively`, from the generated
    `?o1 bif:contains '("")'` — an empty string isn't a valid
    `bif:contains` search term for Virtuoso. **Correcting the original
    wording**: only 4 of the 5 `by-keyword/` endpoints actually share
    `core/sparql_client.py:keyword_search` (genes, proteins, qtls,
    pathways — confirmed via `grep`); `ontologies/terms/by-keyword/` has
    its own, unrelated implementation
    (`ontologies/dao.py:get_ontology_terms_by_keyword`, a `REGEX`
    match, not `bif:contains`) and was never affected — confirmed live,
    it already returned `200 []` for an empty keyword, both before and
    after this fix. **Fix**: `keyword_search` now raises
    `SparqlInputError("keyword must not be empty")` — same as any other
    rejected client input (point 1) — whenever the keyword has no
    non-whitespace token, before building any SPARQL; `core/exceptions.py`
    turns that into a 400 automatically, with no code changes there.
    The frontend's existing error state (Retry, no crash) already
    covered this either way — no frontend change was needed; its error
    message only shows the HTTP status and endpoint, not the body's
    `detail`, so it now reads "Request failed (400): ..." instead of
    "(502): ...". `llm/services.py:_resolve_entity_uri` also calls
    `keyword_search` (to ground chat replies), but its call is already
    wrapped in a broad `except Exception`, and is only reached with a
    non-empty candidate token to begin with — confirmed by reading the
    code that this new exception type needs no extra handling there.
    Verified live: `GET .../qtls/by-keyword/?keyword=` and
    `?keyword=%20%20` (whitespace-only) both now return `400
    {"error": "Invalid parameter", "detail": "keyword must not be
    empty"}` on all 4 affected endpoints; a real keyword (`drought`) is
    unaffected; a pure noise word (`a`/`is`/`and`/`the`) does **not**
    trigger `XM028` as the error's own wording might suggest — Virtuoso
    only rejects the literal empty-phrase case, and just returns an
    empty result for those, confirmed live, so no stop-word list is
    needed here. Covered by 3 new
    tests in `core/tests.py` (`KeywordSearchEmptyKeywordTests`).
30. **Added (2027-01-01) — Advanced Search's entity-script/modal
    scaffolding migrated to native Vue, the last part of point 15's
    rewrite.** Removed: the 5 legacy entity scripts
    (`public/scripts/advanced-search/*.js`), `lib.js`, both mount
    bridges (`viewAsGraphBridge.ts`, `paginatedResultTabBridge.ts`), and
    `AdvancedSearch.vue`'s `addPlugin()` chain (URI.js, the dead YASR
    config, `lib.js`, the 5 scripts) plus its dead
    `window.renderConceptGraph` assignment. Added: a Pinia store,
    `useEntityModalStore` (`src/stores/entityModal.ts`), replacing
    `window.ModalContext` and the `.mdpre` jQuery delegate; a typed
    per-entity-type table, `src/assets/scripts/entityModalConfig.ts`
    (describe SPARQL and endpoint paths copied verbatim from the
    scripts it replaces, including the known wrong `agrold:description`/
    `agrold:hasTrait` predicates on Gene/Protein/QTL, left as-is); a
    rewritten `AdvancedSearchModal.vue` (`lang="ts"`), Vue-owned rather
    than Bootstrap-JS-driven, with tabs mounted once on first visit and
    kept alive via `v-show`. `PaginatedResultTab.vue`'s `(display)`/
    `(Visualize)` links call the store's `open()` directly; per the
    user's choice, `(Visualize)` opens straight on "View as graph"
    instead of the entity's default tab. `vue-tsc --build --force`:
    5 pre-existing, unrelated errors (down from 9, as `AdvancedSearchModal.vue`
    moving to `lang="ts"` and the YASR block's removal were predicted to
    do). `npm run build` passes. Tested live for Gene, Protein, QTL and
    Ontology (nested opens, tab state kept across switches within a
    session and reset on a fresh open, the graph tab's relation-exclude
    cache persisting across re-opens); Pathway untested, same
    zero-Pathway-data gap as points 19/20/23.
