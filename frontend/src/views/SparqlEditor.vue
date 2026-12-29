<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { API_BASE_URL, SPAR_QL_ENDPOINT_URL } from '../assets/scripts/config';
import { prefixes, queryPatterns } from '@/assets/scripts/querypatterns';
import ArianThread from '@/components/shared/ArianThread.vue';
import { useSpeciesStore } from '@/stores/species';
import { renderTripleGraph } from '@/assets/scripts/conceptGraph';
import { graphElementsFromBindings, isGraphAvailable, DEFAULT_MAX_GRAPH_NODES, type SparqlBindingRow } from '@/assets/scripts/sparqlGraphElements';

const SPECIES_PARAM_LABEL = 'Species (NCBI taxon id)';
const speciesStore = useSpeciesStore();
// Loaded synchronously here, not in onMounted: the route-pattern watcher
// below runs immediately at setup time, before onMounted, and needs the
// saved scope already in place to prefill a pattern reached by a direct
// link (e.g. ?patternId=2) rather than via a Home.vue visit first.
speciesStore.load();

// Harmless against a normal backend; required when API_BASE_URL points at
// an ngrok tunnel (free tier), which otherwise serves an HTML interstitial
// warning page instead of the real JSON response.
const NGROK_SKIP_HEADER = { 'ngrok-skip-browser-warning': 'true' };

const defaultQuery = `SELECT ?s ?p ?o WHERE {
  ?s ?p ?o
}
LIMIT 10`;

const endpoint = ref(SPAR_QL_ENDPOINT_URL || 'https://dbpedia.org/sparql');
const format = ref('application/sparql-results+json');
const DEFAULT_TIMEOUT_MS = '20000';
const timeout = ref(DEFAULT_TIMEOUT_MS);
const nlq = ref('');
const query = ref(defaultQuery);
const fileNameToSaveAs = ref('query.sparql');
const activeTab = ref('json');
const jsonOutput = ref('// The SPARQL results will be displayed here in JSON format');
const tableOutput = ref('');
const summaryOutput = ref("The LLM resume will be displayed here after execution.");
const status = ref('Ready');
const statusState = ref('');
const lastJSON = ref<unknown>(null);
const fallbackUrl = ref('');
const summaryLoading = ref(false);
const showCommands = ref(false);
const queryTextareaRef = ref<HTMLTextAreaElement | null>(null);
const gutterRef = ref<HTMLDivElement | null>(null);

const lineNumbers = computed(() => {
  const count = query.value.split(/\r\n|\r|\n/).length;
  return Array.from({ length: Math.max(15, count) }, (_, i) => i + 1);
});

function syncLineNumbersScroll() {
  if (queryTextareaRef.value && gutterRef.value) {
    gutterRef.value.scrollTop = queryTextareaRef.value.scrollTop;
  }
}

function resizeQueryTextarea() {
  const textarea = queryTextareaRef.value;
  if (!textarea) return;
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.max(textarea.scrollHeight, 320)}px`;
}

type SparqlRow = Record<string, { value?: string; type?: string }>;

const formats = [
  { value: 'auto', label: 'Auto' },
  { value: 'text/html', label: 'HTML' },
  { value: 'application/vnd.ms-excel', label: 'Spreadsheet' },
  { value: 'application/sparql-results+xml', label: 'XML' },
  { value: 'application/sparql-results+json', label: 'JSON' },
  { value: 'application/javascript', label: 'Javascript' },
  { value: 'text/turtle', label: 'Turtle' },
  { value: 'application/rdf+xml', label: 'RDF/XML' },
  { value: 'text/plain', label: 'N-Triples' },
  { value: 'text/csv', label: 'CSV' },
  { value: 'text/tab-separated-values', label: 'TSV' }
];

const router = useRouter();
const route = useRoute();

const patterns = queryPatterns;
const selectedPatternIdx = ref<number | null>(null);
const expandedPatternIndex = ref<number | null>(null);
const parameterValues = ref<string[]>([]);
const patternLabelRefs = ref<Array<HTMLElement | null>>([]);
const labelOverflow = ref<boolean[]>([]);
const selectedPattern = computed(() => selectedPatternIdx.value !== null ? patterns[selectedPatternIdx.value] : null);

function stripHtml(text: string) {
  return text.replace(/<[^>]*>/g, '');
}

function setPatternLabelRef(index: number) {
  return (el: HTMLElement | null) => {
    patternLabelRefs.value[index] = el;
  };
}

function isLabelLong(label: string) {
  return stripHtml(label).length > 70;
}

function updateLabelOverflow() {
  labelOverflow.value = patterns.map((_, index) => {
    const el = patternLabelRefs.value[index];
    if (!el) return false;
    return el.scrollHeight > el.clientHeight + 1;
  });
}

function handleResize() {
  nextTick(updateLabelOverflow);
}

function selectPattern(index: number) {
  selectedPatternIdx.value = index;
  const pattern = patterns[index];
  query.value = prefixes + pattern.query;
  parameterValues.value = [...pattern.params];
  // Pre-fill any "Species (NCBI taxon id)" parameter from the Home page's
  // species/group selector instead of the pattern's hard-coded example
  // value -- for a group, there's no single taxon to put in a one-species
  // parameter slot, so this picks the group's first member (documented
  // limitation, not a full multi-species rewrite of these patterns).
  const taxonId = speciesStore.selectedTaxonIds[0];
  if (taxonId) {
    pattern.paramLabels?.forEach((label, i) => {
      if (label === SPECIES_PARAM_LABEL) parameterValues.value[i] = taxonId;
    });
  }
  // Reported as a bug: a pattern whose query genuinely needs longer than
  // the editor's 20s default (e.g. a full per-graph scan) otherwise
  // truncates with no indication why, unless the user happens to raise
  // the Settings-panel timeout field by hand first.
  timeout.value = String(pattern.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  setStatus(`Pattern selected : ${pattern.label}`, '');
}

function togglePattern(index: number) {
  expandedPatternIndex.value = expandedPatternIndex.value === index ? null : index;
}

function applyRoutePattern() {
  const rawId = route.query.patternId;
  const parsed = Number(rawId);
  const index = Number.isInteger(parsed) && parsed >= 1 && parsed <= patterns.length ? parsed - 1 : null;
  if (index !== null) {
    selectPattern(index);
    nextTick(resizeQueryTextarea);
  }
}

function applyPatternReplacements() {
  if (selectedPatternIdx.value === null) return;
  const pattern = patterns[selectedPatternIdx.value];
  const originalQuery = pattern.query;

  // Locate each parameter's first occurrence independently -- params are
  // not necessarily listed in the order they appear in the query text
  // (e.g. the chromosome pattern lists "39947" before "1", but "chrom:1"
  // appears earlier in the query than "tax:39947") -- then replace left
  // to right by actual position with unique placeholders, before
  // swapping placeholders for the edited values in a second pass. A
  // single combined global-regex pass per parameter (the previous
  // approach) corrupted unrelated parameters whenever one original value
  // was a substring of another, e.g. changing the chromosome ("1") also
  // rewrote the start-position bound ("1000") because "1" matched inside
  // it.
  const occurrences = pattern.params
    .map((original, idx) => ({ idx, original: original || '', start: originalQuery.indexOf(original || '') }))
    .filter((o) => o.start !== -1)
    .sort((a, b) => a.start - b.start);

  const placeholders: Record<number, string> = {};
  let previousEnd = 0;
  let templated = '';
  occurrences.forEach(({ idx, original, start }) => {
    if (start < previousEnd) return; // overlaps an already-claimed range
    const placeholder = `\u0000PARAM_${idx}\u0000`;
    placeholders[idx] = placeholder;
    templated += originalQuery.slice(previousEnd, start) + placeholder;
    previousEnd = start + original.length;
  });
  templated += originalQuery.slice(previousEnd);

  let replacedQuery = templated;
  parameterValues.value.forEach((value, idx) => {
    if (placeholders[idx] === undefined) return;
    replacedQuery = replacedQuery.split(placeholders[idx]).join(value);
  });

  query.value = prefixes + replacedQuery;
  setStatus('Settings applied to the pattern', '');
}

function setStatus(message: string, state = '') {
  status.value = message;
  statusState.value = state;
}

function switchTab(name: string) {
  activeTab.value = name;
}

// The JSON/table panes below are rendered with v-html, and their content
// comes straight from a SPARQL endpoint response — which may echo back
// attacker-influenced literals/URIs (either from untrusted third-party
// endpoints, or from data contributed into the AgroLD graph itself). Escape
// before ever building HTML strings from it.
function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Same, but keeps literal quote characters intact — used ahead of the
// syntax-highlighting regex below, which matches on them.
function escapeHtmlKeepQuotes(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function syntaxHL(value: unknown) {
  const s = escapeHtmlKeepQuotes(JSON.stringify(value, null, 2));
  return s.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, (m) => {
    if (/^"/.test(m)) {
      if (/:$/.test(m)) return `<span class="key">${m}</span>`;
      return `<span class="str">${m}</span>`;
    }
    if (/true|false/.test(m)) return `<span class="bool">${m}</span>`;
    if (/null/.test(m)) return `<span class="null">${m}</span>`;
    return `<span class="num">${m}</span>`;
  });
}

function renderTable(data: unknown) {
  const container = data as { head?: { vars?: string[] }; results?: { bindings?: unknown[] } } | null;
  const vars = container?.head?.vars || [];
  const bindings = container?.results?.bindings || [];
  if (!vars.length) {
    tableOutput.value = '<p style="color:var(--color-text-secondary);font-family:var(--font-sans);font-size:13px;padding:8px">No variables detected.</p>';
    return;
  }

  let html = '<table style="width:100%;border-collapse:collapse;font-size:13px;font-family:var(--font-sans)">';
  html += '<thead><tr>' + vars.map((v: string) => `<th style="text-align:left;padding:7px 10px;border-bottom:1px solid var(--color-border-secondary);font-weight:500;color:var(--color-text-secondary);background:var(--color-background-secondary)">${v}</th>`).join('') + '</tr></thead>';
  html += '<tbody>';
  bindings.slice(0, 50).forEach((row: unknown) => {
    const rowData = row as SparqlRow;
    html += '<tr style="border-bottom:0.5px solid var(--color-border-tertiary)">';
    vars.forEach((v: string) => {
      const cell = rowData[v] || {};
      const rawVal = cell.value || '';
      const val = escapeHtml(rawVal);
      const isUri = cell.type === 'uri';
      const label = escapeHtml(String(rawVal).split('/').pop() || '');
      const display = isUri ? `<a href="${val}" target="_blank" rel="noopener" style="color:var(--color-text-info);text-decoration:none">${label}</a>` : val;
      html += `<td style="padding:6px 10px;color:var(--color-text-primary);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${display}</td>`;
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  if (bindings.length > 50) {
    html += `<p style="font-family:var(--font-sans);font-size:12px;color:var(--color-text-secondary);margin-top:8px">${bindings.length - 50} additional result${bindings.length - 50 === 1 ? '' : 's'} not shown.</p>`;
  }
  tableOutput.value = html;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return String(error);
}

const GRAPH_CONTAINER_SELECTOR = '#sparql-graph-result';
const graphStatus = ref('');

// True when a result can be shown as a graph: either a resolvable
// subject/predicate/object triple (s/p/o or a common alias such as
// AgroLD's own subject/property/object convention, extra columns
// ignored), or, failing that, any result with >= 2 columns -- drawn as a
// star graph anchored on its first URI column (see sparqlGraphElements.ts
// for both cases in detail).
const graphAvailable = computed(() => isGraphAvailable((lastJSON.value as { head?: { vars?: string[] } } | null)?.head?.vars));

function renderGraphTab() {
  if (!graphAvailable.value) {
    graphStatus.value = '';
    return;
  }
  const vars = (lastJSON.value as { head?: { vars?: string[] } } | null)?.head?.vars;
  const bindings = ((lastJSON.value as { results?: { bindings?: SparqlBindingRow[] } } | null)?.results?.bindings || []);
  const result = graphElementsFromBindings(vars, bindings);
  if (!result) {
    graphStatus.value = '';
    return;
  }
  const unit = result.mode === 'triple' ? 'triple' : 'relation';
  // The graph tab's pane is `display:none` until it is the active tab
  // (.pane.active), and cytoscape sizes its canvas to the container's
  // actual pixel box -- mounting it before that class applies would
  // build the right graph into a 0x0 box (see CLAUDE.md point 13's
  // #cy/height lesson). nextTick waits for Vue's DOM patch first.
  nextTick(() => {
    renderTripleGraph(GRAPH_CONTAINER_SELECTOR, result.elements);
    graphStatus.value = result.truncated
      ? `Showing ${result.shownEdges} of ${result.totalEdges} ${unit}s (graph capped at ${DEFAULT_MAX_GRAPH_NODES} nodes for readability).`
      : `${result.shownEdges} ${unit}${result.shownEdges === 1 ? '' : 's'}.`;
  });
}

watch(activeTab, (tab) => {
  if (tab === 'graph') renderGraphTab();
});
watch(lastJSON, () => {
  if (activeTab.value === 'graph') renderGraphTab();
});

async function generateSPARQL() {
  const question = nlq.value.trim();
  if (!question) {
    setStatus('Enter a question in natural language.', 'error');
    return;
  }

  const prompt = `Generate only the SPARQL request for the endpoint ${endpoint.value} based on the following question: ${question}`;
  localStorage.setItem('chat-draft', prompt);
  setStatus('Redirecting to chat page...', 'loading');
  router.push({ path: '/chat' });
}

function normalizeEndpoint(url: string) {
  return url.trim().replace(/\/+$/, '');
}

const usesDefaultEndpoint = computed(() => normalizeEndpoint(endpoint.value) === normalizeEndpoint(SPAR_QL_ENDPOINT_URL));

// The Django proxy (used for the default AgroLD endpoint, see
// executeSPARQL) always returns SPARQL-JSON -- it doesn't pass a format
// through to Virtuoso. Restrict the selector to JSON in that case instead
// of offering formats the request silently ignores.
const availableFormats = computed(() => usesDefaultEndpoint.value ? formats.filter((f) => f.value === 'auto' || f.value === 'application/sparql-results+json') : formats);

watch(usesDefaultEndpoint, (isDefault) => {
  if (isDefault && !availableFormats.value.some((f) => f.value === format.value)) {
    format.value = 'application/sparql-results+json';
  }
});

async function executeSPARQL() {
  const endpointValue = endpoint.value.trim();
  const sparql = query.value.trim();
  if (!endpointValue || !sparql) {
    setStatus('Endpoint and request required.', 'error');
    return;
  }

  setStatus('Executing query…', 'loading');
  fallbackUrl.value = '';
  lastJSON.value = null;

  // The configured AgroLD endpoint doesn't send Access-Control-Allow-Origin,
  // so a direct browser fetch would be silently blocked by CORS. Route that
  // one case through the Django API's SPARQL proxy instead (same-origin via
  // nginx, so no CORS involved) — it always returns native SPARQL-JSON.
  // Any other, user-supplied endpoint is fetched directly, same as before,
  // which works for endpoints that do enable CORS (e.g. Wikidata, DBpedia).
  const isDefaultEndpoint = usesDefaultEndpoint.value;

  try {
    let data: unknown;

    if (isDefaultEndpoint) {
      const response = await fetch(`${API_BASE_URL}/api/sparql/?query=${encodeURIComponent(sparql)}&timeout=${encodeURIComponent(timeout.value)}`, {
        headers: NGROK_SKIP_HEADER
      });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      data = await response.json();
    } else {
      const requestFormat = format.value === 'auto' ? 'application/sparql-results+json' : format.value;
      const url = `${endpointValue}?query=${encodeURIComponent(sparql)}&timeout=${encodeURIComponent(timeout.value)}&format=${encodeURIComponent(requestFormat)}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);

      if (!requestFormat.includes('json')) {
        const text = await response.text();
        jsonOutput.value = `<pre>${escapeHtmlKeepQuotes(text)}</pre>`;
        tableOutput.value = '<p style="color:var(--color-text-secondary);font-family:var(--font-sans);font-size:13px;padding:8px">Switch Results Format to JSON to see a table view.</p>';
        setStatus('Query executed', 'success');
        return;
      }
      data = await response.json();
    }

    lastJSON.value = data;
    jsonOutput.value = syntaxHL(data);
    renderTable(data);
    const count = (data as { results?: { bindings?: unknown[] } })?.results?.bindings?.length ?? 0;
    setStatus(`Query executed — ${count} result${count === 1 ? '' : 's'}`, 'success');
  } catch (err) {
    const message = getErrorMessage(err);
    jsonOutput.value = `// Execution error: ${escapeHtmlKeepQuotes(message)}`;
    if (!isDefaultEndpoint) {
      // Likely a CORS rejection against a third-party endpoint — offer the
      // old "open directly" escape hatch, which isn't subject to CORS.
      const requestFormat = format.value === 'auto' ? 'application/sparql-results+json' : format.value;
      fallbackUrl.value = `${endpointValue}?query=${encodeURIComponent(sparql)}&timeout=${encodeURIComponent(timeout.value)}&format=${encodeURIComponent(requestFormat)}`;
      setStatus(`Execution error: ${message} (endpoint may not allow cross-origin requests — try opening it directly)`, 'error');
    } else {
      setStatus(`Execution error: ${message}`, 'error');
    }
  }
}

function downloadResults() {
  if (!lastJSON.value) {
    setStatus('Execute a request first.', 'error');
    return;
  }
  const blob = new Blob([JSON.stringify(lastJSON.value, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'sparql-results.json';
  link.click();
  URL.revokeObjectURL(link.href);
  setStatus('Results downloaded', '');
}

async function summarizeResults() {
  if (!lastJSON.value) {
    setStatus('Execute a request first.', 'error');
    return;
  }
  summaryLoading.value = true;
  summaryOutput.value = 'Generating summary…';
  try {
    const response = await fetch(`${API_BASE_URL}/api/llm/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...NGROK_SKIP_HEADER },
      body: JSON.stringify({
        message: `Summarize these SPARQL query results in a few plain-language sentences:\n\n${JSON.stringify(lastJSON.value).slice(0, 8000)}`
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `${response.status} ${response.statusText}`);
    summaryOutput.value = data.reply || 'No summary returned.';
  } catch (err) {
    summaryOutput.value = `Error generating summary: ${getErrorMessage(err)}`;
  } finally {
    summaryLoading.value = false;
  }
}

async function explainQuery() {
  const sparql = query.value.trim();
  if (!sparql) {
    setStatus('No request to explain.', 'error');
    return;
  }

  const prompt = `Explain this SPARQL request clearly and shortly : ${sparql}`;
  localStorage.setItem('chat-draft', prompt);
  const chatUrl = new URL(window.location.href);
  chatUrl.pathname = '/chat';
  window.open(chatUrl.toString(), '_blank');
  setStatus('Opened chat page with explanation request', '');
}

async function copyJSON() {
  if (!lastJSON.value) {
    setStatus('Execute a request first.', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(JSON.stringify(lastJSON.value, null, 2));
    setStatus('JSON copied in the clipboard', '');
  } catch {
    setStatus('Manual copy requiered', 'error');
  }
}

function saveTextAsFile() {
  if (!fileNameToSaveAs.value) {
    setStatus('File name requiered.', 'error');
    return;
  }
  const blob = new Blob([query.value], { type: 'text/plain' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileNameToSaveAs.value;
  link.click();
  URL.revokeObjectURL(link.href);
  setStatus('Request registered', '');
}

function loadFileAsText(file: File | null) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    query.value = String(reader.result || '');
    setStatus('Request loaded', '');
  };
  reader.readAsText(file);
}

function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  loadFileAsText(input.files?.[0] || null);
}

function loadTextFromSelectedFile() {
  const input = document.getElementById('fileToLoad') as HTMLInputElement | null;
  if (!input?.files?.length) return;
  loadFileAsText(input.files[0]);
}

function toggleCommands() {
  showCommands.value = !showCommands.value;
}

function startIntro() {
  const intro = (window as Window & { introJs?: unknown }).introJs;
  if (typeof intro === 'function') {
    intro().setOption('showProgress', true).start();
    return;
  }
  setStatus('introJs no available', 'error');
}

onMounted(() => {
  const saved = localStorage.getItem('sparql-query');
  if (saved) query.value = saved;
  const fromChat = localStorage.getItem('sparql-query-from-chat');
  if (fromChat) {
    query.value = fromChat;
    localStorage.removeItem('sparql-query-from-chat');
    setStatus('Query loaded from chat', '');
  }
  nextTick(() => {
    updateLabelOverflow();
    resizeQueryTextarea();
  });
  window.addEventListener('resize', handleResize);
});

onUnmounted(() => {
  window.removeEventListener('resize', handleResize);
});

watch(query, (value) => {
  localStorage.setItem('sparql-query', value);
  resizeQueryTextarea();
});

watch(
  () => route.query.patternId,
  () => applyRoutePattern(),
  { immediate: true }
);
</script>

<template>
  <ArianThread>
    <template #baseText>
      Search
    </template>
    <template #nextText>
      SPARQL Query Editor
    </template>
  </ArianThread>

  <div class="foowrap sparql-editor-page">
    <div class="intro-banner">
      <span>
        Select a sample query and run it. The sample query could be used to modify the parameters accordingly.
        Alternatively, enter SPARQL code in the query box below.
      </span>
      <button class="yasrbtn primary" type="button" @click="startIntro">Watch how!</button>
    </div>

    <div class="container-fluid only-queries">
      <div id="main" class="query-panel">
        <div id="sparql">
          <div class="commands-header">
            <button class="yasrbtn" type="button" @click="toggleCommands">
              {{ showCommands ? 'Hide commandes' : 'Show commandes' }}
            </button>
          </div>

          <div id="cmd-container" v-show="showCommands" data-step="6"
            data-intro="Hand over to see what shortcuts are available">
            <b id="cmds">KEYBOARD COMMANDS</b>
            <ul id="cmds-list">
              <li><code>[Ctrl|Cmd]-Space</code>: Trigger Autocompletion</li>
              <li><code>[Ctrl|Cmd]-D</code> and <code>[Ctrl|Cmd]-D</code>: Delete current/selected line(s)</li>
              <li><code>[Ctrl|Cmd]-/</code>: Comment or uncomment current/selected line(s)</li>
              <li><code>[Ctrl|Cmd]-Alt-Down</code>: Copy line down</li>
              <li><code>[Ctrl|Cmd]-Alt-Up</code>: Copy line up</li>
              <li><code>[Ctrl|Cmd]-Shift-F</code>: Auto-format/indent selected lines</li>
              <li><code>[Ctrl|Cmd>-]</code>: Indent current/selected line(s) more</li>
              <li><code>[Ctrl|Cmd]-[</code>: Indent current/selected line(s) less</li>
              <li><code>[Ctrl|Cmd]-S</code>: Save current query in local storage</li>
              <li><code>[Ctrl|Cmd]-Enter</code>: Execute Query</li>
              <li><code>F11</code>: Set query editor full-screen (or leave full-screen)</li>
              <li><code>Esc</code>: Leave full-screen</li>
            </ul>
          </div>

          <div id="parameters"></div>

          <div class="field-block">
            <label for="nlq"><b style="font-size: 15px">Question (LLM)</b></label>
            <div class="llm-field">
              <input id="nlq" type="text" v-model="nlq" placeholder="Formulate your query as a question" />
              <button class="btn btn-primary" type="button" @click="generateSPARQL"><i class="ti ti-wand"></i> Generate
                in
                Chat ↗</button>
            </div>
          </div>

          <div class="options-grid">
            <div class="option-box">
              <label for="endpoint"><b>Endpoint SPARQL</b></label>
              <input id="endpoint" type="text" v-model="endpoint" placeholder="https://.../sparql" />
            </div>
            <div class="option-box">
              <label for="timeout"><b>Execution timeout</b></label>
              <div class="timeout-row">
                <input id="timeout" type="text" v-model="timeout" />
                <span>ms</span>
              </div>
            </div>
            <div class="option-box">
              <label for="format"><b>Results Format</b></label>
              <select id="format" v-model="format">
                <option v-for="item in availableFormats" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </div>
          </div>

          <div class="field-block">
            <label for="query"><b style="font-size: 15px">Query Text</b></label>
            <div class="query-editor">
              <div class="line-gutter" ref="gutterRef">
                <div v-for="line in lineNumbers" :key="line" class="line-number">{{ line }}</div>
              </div>
              <textarea id="query" rows="15" cols="76" v-model="query" ref="queryTextareaRef"
                @scroll="syncLineNumbersScroll"></textarea>
            </div>
          </div>

          <div class="toolbar-panel">
            <button class="btn" type="button" @click="executeSPARQL"><i class="ti ti-player-play"></i> Execute</button>
          </div>

          <div class="status-bar">
            <span :class="['dot', statusState]" aria-hidden="true"></span>
            {{ status }}
            <a v-if="fallbackUrl" :href="fallbackUrl" target="_blank" rel="noopener" style="margin-left:8px">Open
              directly
              ↗</a>
          </div>

          <div class="save-load-row">
            <div class="save-box">
              Filename to Save As:
              <input id="inputFileNameToSaveAs" v-model="fileNameToSaveAs" />
              <button class="yasrbtn" type="button" @click="saveTextAsFile">Save Query</button>
            </div>
            <div class="load-box">
              <input type="file" id="fileToLoad" class="yasrbtn" @change="onFileSelected" />
              <button class="yasrbtn" type="button" @click="loadTextFromSelectedFile">Load Selected Query File</button>
            </div>
          </div>

        </div>

        <div id="patternslist" data-step="1" data-intro="Select a <b>question</b> here and then ...">
          <b style="font-size: 15px">Query Patterns</b>
          <div class="pattern-list">
            <div v-for="(pattern, index) in patterns" :key="index" class="pattern-item">
              <div class="pattern-head">
                <button v-if="labelOverflow[index] || isLabelLong(pattern.label)" class="pattern-toggle" type="button"
                  @click="togglePattern(index)" :aria-expanded="expandedPatternIndex === index">
                  {{ expandedPatternIndex === index ? '−' : '+' }}
                </button>
                <div class="pattern-label-wrapper" :class="{ expanded: expandedPatternIndex === index }"
                  :ref="setPatternLabelRef(index)">
                  <div class="pattern-label" v-html="pattern.label"></div>
                </div>
                <div class="pattern-actions">
                  <button class="yasrbtn" type="button" @click="selectPattern(index)">
                    {{ selectedPatternIdx === index ? 'Selected' : 'Choose' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div v-if="selectedPattern" class="pattern-params">
            <b style="font-size: 15px">Settings</b>
            <div v-if="selectedPattern.params.length" class="pattern-params-list">
              <div v-for="(param, paramIndex) in selectedPattern.params" :key="paramIndex" class="pattern-param-row">
                <label v-if="selectedPattern.paramLabels?.[paramIndex]">
                  {{ selectedPattern.paramLabels[paramIndex] }} : replace « {{ param }} » by :
                </label>
                <label v-else>Replace « {{ param }} » by :</label>
                <input type="text" v-model="parameterValues[paramIndex]" />
              </div>
              <button class="yasrbtn primary" type="button" @click="applyPatternReplacements">Apply</button>
            </div>
            <p v-else class="no-params">No settings to replace for this pattern.</p>
          </div>
        </div>
      </div>

      <div class="container-rst" style="width: 100%">
        <div id="yasr" data-step="4" data-intro="watch your results ... ">
          <div class="info_title" style="font-size: 19px">Results</div>
          <div class="toolbar-panel">
            <button class="btn" type="button" @click="explainQuery"><i class="ti ti-bulb"></i> Explain ↗</button>
            <button class="btn" type="button" @click="copyJSON"><i class="ti ti-copy"></i> Copy JSON</button>
            <button class="btn" type="button" @click="downloadResults"><i class="ti ti-download"></i> Download</button>
          </div>
          <div class="tabs">
            <button :class="['tab', { active: activeTab === 'json' }]" type="button" @click="switchTab('json')">JSON
              brut</button>
            <button :class="['tab', { active: activeTab === 'table' }]" type="button"
              @click="switchTab('table')">Table</button>
            <button :class="['tab', { active: activeTab === 'graph' }]" type="button"
              @click="switchTab('graph')">Graph</button>
            <!-- <button :class="['tab', { active: activeTab === 'summary' }]" type="button" @click="switchTab('summary')">LLM Resume</button> -->
          </div>
          <div id="pane-json" class="pane" :class="{ active: activeTab === 'json' }">
            <div class="json-output" v-html="jsonOutput"></div>
          </div>
          <div id="pane-table" class="pane" :class="{ active: activeTab === 'table' }">
            <div class="json-output" v-html="tableOutput"></div>
          </div>
          <div id="pane-graph" class="pane" :class="{ active: activeTab === 'graph' }">
            <p v-if="!graphAvailable" class="graph-hint">
              Execute a query whose results form a <code>s</code>/<code>p</code>/<code>o</code> triple (e.g.
              <code>SELECT ?s ?p ?o WHERE {...}</code>, a <code>CONSTRUCT</code>, or AgroLD's own
              <code>?subject</code>/<code>?property</code>/<code>?object</code> convention), or that return at
              least two columns including a URI, to see it as a graph.
            </p>
            <template v-else>
              <p class="graph-hint">{{ graphStatus }}</p>
              <div id="sparql-graph-result"></div>
            </template>
          </div>
          <div id="pane-summary" class="pane" :class="{ active: activeTab === 'summary' }">
            <div class="toolbar-panel">
              <button class="btn" type="button" @click="summarizeResults" :disabled="summaryLoading">
                <i class="ti ti-bulb"></i> {{ summaryLoading ? 'Generating…' : 'Summarize with LLM' }}
              </button>
            </div>
            <div class="summary-card">{{ summaryOutput }}</div>
          </div>
        </div>
        <div id="push"></div>
      </div>
    </div>
  </div>

  <div class="modal fade" id="historyModal" tabindex="-1" role="dialog">
    <div class="modal-dialog" role="document">
      <div class="modal-content">
        <div class="modal-header">
          <h4 class="modal-title">Pick a query</h4>
          <button type="button" class="close" data-dismiss="modal" aria-label="Close"><span
              aria-hidden="true">&times;</span></button>
        </div>
        <div class="modal-body text-left" id="history"></div>
      </div>
    </div>
  </div>
  <div class="jump-bot"></div>
  <div class="debugme"></div>
</template>

<style scoped>
@import '@/assets/sparql-editor/yasqe.min.css';
@import '@/assets/sparql-editor/yasr.min.css';
@import '@/assets/introjs/introjs.css';
@import '@/assets/sparql-editor/main.css';

.foowrap.sparql-editor-page {
  margin: 1rem 0 5rem;
  /* main.css's shared ".foowrap { height: 100%; }" rule (from its
     @media (min-width: 768px) block) clamps this page's wrapper to a
     fixed height tied to .router-view's own box -- far shorter than
     this page's actual two-column editor + results content, which then
     overflows it (visible, uninterrupted) instead of growing it. That
     leaves the margin-bottom above anchored to the clamped box's edge,
     deep inside the visually-overflowing content rather than after it,
     so .router-view's scrollHeight (which does follow the real
     overflowing content) ends there with no reserved gap before the
     fixed-position footer -- confirmed live: the last results row sat
     under the footer even scrolled to the true end. auto restores a
     height driven by this page's own content. */
  height: auto;
}
</style>

<!--
  Not scoped on purpose: #sparql-graph-result's content (cytoscape's own
  canvas, via conceptGraph.ts's renderTripleGraph) is built with raw DOM
  calls, not this component's template, so it never carries the data-v-*
  attribute a scoped rule would need to match (same reasoning as
  AdvancedSearch.vue's own unscoped block for its graph tab). The fixed
  height matters for the same reason: cytoscape sizes its canvas to the
  container's actual pixel box, not an intrinsic one.
-->
<style>
#sparql-graph-result {
  width: 100%;
  height: 600px;
  position: relative;
}

.graph-hint {
  font-family: var(--font-sans);
  font-size: 13px;
  color: var(--color-text-secondary);
  padding: 8px 0;
}
</style>
