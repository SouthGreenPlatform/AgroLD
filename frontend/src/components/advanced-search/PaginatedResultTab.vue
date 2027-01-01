<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { useEntityModalStore } from '@/stores/entityModal';

interface SelectFilterConfig {
  kind: 'select';
  label: string;
  options: { value: string; label: string }[];
}

interface NumberFilterConfig {
  kind: 'number';
  label: string;
  min?: number;
  max?: number;
  step?: number;
}

export type FilterConfig = SelectFilterConfig | NumberFilterConfig;

const props = defineProps<{
  // A second, optional argument carries the current filter value
  // ('' when there is no filter) -- declaring it here keeps every
  // existing single-argument fetchPage (the unfiltered tabs from point
  // 20) assignable as-is: a function can always be called with more
  // arguments than it declares.
  fetchPage: (page: number, filterValue: string) => Promise<Record<string, unknown>[]>;
  entityType: string;
  pageSize: number;
  filter?: FilterConfig;
}>();

const rows = ref<Record<string, unknown>[]>([]);
const columns = ref<string[]>([]);
const page = ref(0);
const loading = ref(true);
const error = ref('');
const filterValue = ref('');

// Guards against a page's response arriving after a newer page was
// requested (fast double-click on Next) or after the component unmounted.
let requestId = 0;
let alive = true;

function openInSparqlEditor(uri: string): void {
  // Matches the legacy lib.js (in Sparql) link this replaced (CLAUDE.md
  // point 15/27 -- lib.js's own version, processHtmlResult(), is gone):
  // same query shape, same localStorage key, same full navigation (no
  // router -- this island is a separate Vue app, and a router push would
  // leave the Bootstrap modal backdrop behind).
  const sparqlQuery =
    `PREFIX uri:<${uri}>\nSELECT ?property ?hasValue ?isValueOf\nWHERE {\n  { uri: ?property ?hasValue }\n  UNION\n  { ?isValueOf ?property uri:}\n}`;
  localStorage.setItem('sparql-query-from-chat', sparqlQuery);
  window.location.href = '/sparql-editor';
}

function rowUri(row: Record<string, unknown>): string {
  const value = row['URI'] ?? row['IRI'];
  return typeof value === 'string' ? value : '';
}

const entityModal = useEntityModalStore();

// (display) opens the entity's own default tab; (Visualize) jumps
// straight to "View as graph" instead -- a deliberate behavior change
// from the legacy version, where both links were identical (user's own
// choice: a previous review round had recommended keeping them
// identical to limit this already-large PR's scope, but the risk of
// jumping into a sparse/empty graph for some entities was judged worth
// it for the clearer, more useful link).
function openEntity(uri: string, tabId?: string): void {
  entityModal.open(props.entityType, uri, tabId);
}

async function load(targetPage: number): Promise<void> {
  loading.value = true;
  error.value = '';
  page.value = targetPage;
  const thisRequest = ++requestId;
  try {
    const result = await props.fetchPage(targetPage, filterValue.value);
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

interface KeywordReferencePart {
  text: string;
  bold: boolean;
}

// The keyword search's `keyword_reference` column (backend/core/
// sparql_client.py:keyword_search, via Virtuoso's bif:search_excerpt)
// wraps each matched term in literal `<b>...</b>` markers. Split on those
// markers and render real <b> elements for the bold parts -- every part
// still goes through Vue's text interpolation (auto-escaped), so this never
// touches v-html and can't reintroduce the stored-XSS lib.js's buildResultTable
// once had to fix (see CLAUDE.md point 12).
function keywordReferenceParts(value: unknown): KeywordReferencePart[] {
  const raw = cellText(value);
  const parts: KeywordReferencePart[] = [];
  const re = /<b>(.*?)<\/b>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    if (match.index > lastIndex) parts.push({ text: raw.slice(lastIndex, match.index), bold: false });
    parts.push({ text: match[1], bold: true });
    lastIndex = re.lastIndex;
  }
  if (lastIndex < raw.length) parts.push({ text: raw.slice(lastIndex), bold: false });
  return parts;
}

function onFilterInput(value: string): void {
  filterValue.value = value;
  load(0);
}

onMounted(() => load(0));
onBeforeUnmount(() => {
  alive = false;
});
</script>

<template>
  <div class="paginated-result-tab">
    <div v-if="filter" class="filter-control">
      <label class="filter-label">{{ filter.label }}: </label>
      <select
        v-if="filter.kind === 'select'"
        class="form-control"
        style="width:auto;display:inline-block;"
        :value="filterValue"
        @change="onFilterInput(($event.target as HTMLSelectElement).value)"
      >
        <option v-for="opt in filter.options" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
      </select>
      <input
        v-else
        type="number"
        class="form-control"
        style="width:100px;display:inline-block;"
        :min="filter.min"
        :max="filter.max"
        :step="filter.step"
        :value="filterValue"
        @change="onFilterInput(($event.target as HTMLInputElement).value)"
      />
    </div>
    <!-- Shown whenever a page is loaded, even an empty or failed one, so a
         page with zero rows (or a transient error) still leaves a way back
         to the previous page instead of stranding the user. -->
    <div v-if="!loading" class="nav-buttons nav-buttons-top">
      <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
        <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
      </button>
      <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
        Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
      </button>
    </div>
    <p v-if="loading" class="hold-message">Loading…</p>
    <p v-else-if="error" class="error-message">
      Request failed: {{ error }}
      <button class="btn btn-secondary o-secondary" @click="load(page)">Retry</button>
    </p>
    <p v-else-if="rows.length === 0">No results found.</p>
    <table v-else class="resultsTable complete table table-striped">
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
            <template v-else-if="col === 'keyword_reference'">
              <template v-for="(part, pi) in keywordReferenceParts(row[col])" :key="pi">
                <b v-if="part.bold">{{ part.text }}</b>
                <template v-else>{{ part.text }}</template>
              </template>
            </template>
            <template v-else>{{ cellText(row[col]) }}</template>
            <template v-if="colIdx === 1 && rowUri(row)">
              <a
                href="#"
                style="text-decoration: none; color:#00B5AD; font-weight:bold"
                @click.prevent="openEntity(rowUri(row))"
              > (display) </a>
              <a
                href="#"
                style="text-decoration: none; color:#00B5AD; font-weight:bold"
                @click.prevent="openEntity(rowUri(row), 'graph')"
              > (Visualize) </a>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
    <div v-if="!loading && rows.length > 0" class="nav-buttons nav-buttons-bottom">
      <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
        <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
      </button>
      <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
        Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
      </button>
    </div>
  </div>
</template>

<style scoped>
.filter-control {
  margin-bottom: 10px;
}

.filter-label {
  margin-right: 8px;
}

.sparql-link {
  text-decoration: none;
  color: #00B5AD;
  font-weight: bold;
}
</style>
