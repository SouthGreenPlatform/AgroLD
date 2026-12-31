<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps<{
  fetchPage: (page: number) => Promise<Record<string, unknown>[]>;
  entityType: string;
  pageSize: number;
}>();

const rows = ref<Record<string, unknown>[]>([]);
const columns = ref<string[]>([]);
const page = ref(0);
const loading = ref(true);
const error = ref('');

// Guards against a page's response arriving after a newer page was
// requested (fast double-click on Next) or after the component unmounted.
let requestId = 0;
let alive = true;

function openInSparqlEditor(uri: string): void {
  // Matches lib.js's processHtmlResult() (in Sparql) link exactly: same
  // query shape, same localStorage key, same full navigation (no router --
  // this island is a separate Vue app, and a router push would leave the
  // Bootstrap modal backdrop behind).
  const sparqlQuery =
    `PREFIX uri:<${uri}>\nSELECT ?property ?hasValue ?isValueOf\nWHERE {\n  { uri: ?property ?hasValue }\n  UNION\n  { ?isValueOf ?property uri:}\n}`;
  localStorage.setItem('sparql-query-from-chat', sparqlQuery);
  window.location.href = '/sparql-editor';
}

function highlightKeywordReference(value: unknown): string {
  // Same escape-then-unescape-two-known-tags approach as lib.js's
  // buildResultTable(): bif:search_excerpt wraps matches in literal
  // <b>...</b>, everything else in the value is untrusted and must stay
  // escaped.
  return cellText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/&lt;b&gt;/gi, '<b>')
    .replace(/&lt;\/b&gt;/gi, '</b>');
}

function rowUri(row: Record<string, unknown>): string {
  const value = row['URI'] ?? row['IRI'];
  return typeof value === 'string' ? value : '';
}

async function load(targetPage: number): Promise<void> {
  loading.value = true;
  error.value = '';
  const thisRequest = ++requestId;
  try {
    const result = await props.fetchPage(targetPage);
    if (!alive || thisRequest !== requestId) return;
    // Union of keys across rows: flatten_bindings omits an unbound
    // variable's key entirely, so a sparse first row must not decide the
    // column set (see CLAUDE.md point 18's identical finding).
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const row of result) {
      for (const key of Object.keys(row)) {
        if (!seen.has(key)) {
          seen.add(key);
          keys.push(key);
        }
      }
    }
    columns.value = keys;
    rows.value = result;
    page.value = targetPage;
  } catch (e) {
    if (!alive || thisRequest !== requestId) return;
    error.value = e instanceof Error ? e.message : String(e);
    rows.value = [];
  } finally {
    if (alive && thisRequest === requestId) loading.value = false;
  }
}

function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

onMounted(() => load(0));
onBeforeUnmount(() => {
  alive = false;
});

defineExpose({ reload: () => load(0) });
</script>

<template>
  <div class="paginated-result-tab">
    <p v-if="loading" class="hold-message">Loading…</p>
    <p v-else-if="error" class="error-message">Request failed: {{ error }}</p>
    <p v-else-if="rows.length === 0">No results found.</p>
    <template v-else>
      <div class="nav-buttons nav-buttons-top">
        <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
          <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
        </button>
        <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
          Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
        </button>
      </div>
      <table class="resultsTable complete table table-striped">
        <thead>
          <tr>
            <th v-for="col in columns" :key="col">{{ col }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i">
            <td v-for="(col, colIdx) in columns" :key="col">
              <template v-if="(col === 'URI' || col === 'IRI') && row[col]">
                <a class="uri" :href="cellText(row[col])" target="_blank" rel="noopener">{{ cellText(row[col]) }}</a>
                <a href="#" class="sparql-link" @click.prevent="openInSparqlEditor(rowUri(row))"> (in Sparql) </a>
              </template>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <span v-else-if="col === 'keyword_reference' && row[col]" v-html="highlightKeywordReference(row[col])"></span>
              <template v-else>{{ cellText(row[col]) }}</template>
              <template v-if="colIdx === 1 && rowUri(row)">
                <a
                  :id="encodeURIComponent(rowUri(row))"
                  :name="entityType"
                  class="mdpre"
                  :href="`#advancedSearch.jsp?type=${entityType}&uri=${encodeURIComponent(rowUri(row))}`"
                  style="text-decoration: none; color:#00B5AD; font-weight:bold"
                > (display) </a>
                <a
                  :id="encodeURIComponent(rowUri(row))"
                  :name="entityType"
                  class="mdpre"
                  :href="`#advancedSearch.jsp?type=${entityType}&uri=${encodeURIComponent(rowUri(row))}`"
                  style="text-decoration: none; color:#00B5AD; font-weight:bold"
                > (Visualize) </a>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="nav-buttons nav-buttons-bottom">
        <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
          <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
        </button>
        <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
          Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sparql-link {
  text-decoration: none;
  color: #00B5AD;
  font-weight: bold;
}
</style>
