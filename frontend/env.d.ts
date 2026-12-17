/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string
  readonly VITE_SPARQL_ENDPOINT_URL: string
  readonly VITE_FACETED_URL: string
  readonly VITE_REL_FINDER_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
