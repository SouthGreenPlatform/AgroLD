// Backend configuration. Values are sourced from Vite env vars so the same
// build can point at different Django/Virtuoso deployments (see .env.example
// and docker-compose.yml, which set these for the containerized stack).

// Base URL of the Django REST API (agrold-django), e.g. "http://localhost:8000".
// An explicit empty string is valid and means "same origin" (used in
// docker-compose, where nginx proxies /api/ to the django service) — so this
// falls back to the dev default only when the var is entirely unset.
export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000";

// Kept for legacy call sites during the migration; now points at the Django API.
export const WEB_APP_URL: string = API_BASE_URL;

// Virtuoso SPARQL endpoint, queried directly by the SPARQL Editor and by the
// quick "description" lookups in the advanced-search detail modals.
export const SPAR_QL_ENDPOINT_URL: string =
  import.meta.env.VITE_SPARQL_ENDPOINT_URL || "https://sparql.southgreen.fr/sparql/";

// Faceted search UI, external to this app.
export const FACETED_URL: string = import.meta.env.VITE_FACETED_URL || "https://sparql.southgreen.fr/fct/";

export const REL_FINDER_URL: string = import.meta.env.VITE_REL_FINDER_URL || "http://rf.southgreen.fr/";

export const DEFAULT_API_FORMAT: string = ".json";
