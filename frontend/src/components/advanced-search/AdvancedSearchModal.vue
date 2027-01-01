<script setup lang="ts">
import { ref, reactive, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useEntityModalStore } from '@/stores/entityModal';
import { ENTITY_MODAL_CONFIG, type EntityContext, type TabSpec } from '@/assets/scripts/entityModalConfig';
import { SPAR_QL_ENDPOINT_URL } from '@/assets/scripts/config';
import PaginatedResultTab from './PaginatedResultTab.vue';
import PublicationsTab from './PublicationsTab.vue';
import TermsAssociatedTab from './TermsAssociatedTab.vue';
import ExpressionTab from './ExpressionTab.vue';
import SeeAlsoTab from './SeeAlsoTab.vue';
import ViewAsGraphTab from './ViewAsGraphTab.vue';

// Replaces window.ModalContext/invoke, the 5 legacy advanced-search/*.js
// scripts, both mount bridges and the Bootstrap-JS-driven modal itself
// (CLAUDE.md point 15's last remaining piece). Driven entirely by
// useEntityModalStore + entityModalConfig.ts's declarative per-type tab
// list instead of a static HTML string + onclick="invoke(...)" wiring.

const store = useEntityModalStore();

const config = computed(() => ENTITY_MODAL_CONFIG[store.entityType]);
const tabs = computed<TabSpec[]>(() => config.value?.tabs ?? []);
const ctx = computed<EntityContext>(() => ({
  // Derived client-side from the URI, not read back from the describe
  // query's own JSON response the way the legacy scripts did -- so every
  // tab works even when the header's describe query (below) fails or is
  // slow (a deliberate improvement: the legacy version left the whole
  // modal blank whenever that one lookup came back empty or slow, see
  // e.g. protein.js's old notFound() path).
  id: config.value ? config.value.deriveId(store.entityUri) : '',
  uri: store.entityUri
}));

const activeTabId = ref('');
// A tab's component is created the first time it's visited, then kept
// alive (toggled with v-show) for the rest of this modal session, so its
// own page/filter state survives switching away and back -- matching the
// legacy modal, where initModalEvent() only ever invoke()d a tab once per
// session.
const visitedTabs = ref<Set<string>>(new Set());

// Keyed by entity URI, same as viewAsGraphBridge.ts's own cache was --
// so re-visiting the graph tab within one session, or reopening the same
// entity later, remembers which relations the user had excluded.
const excludeRelationsCache = reactive(new Map<string, string[]>());

function setExcludeRelations(uri: string, relations: string[]): void {
  excludeRelationsCache.set(uri, relations);
}

async function selectTab(id: string): Promise<void> {
  if (!id) return;
  activeTabId.value = id;
  if (!visitedTabs.value.has(id)) {
    // First visit: wait a tick so the tab's container is already shown
    // (v-show) by the time its v-if flips true and its component mounts
    // -- a "View as graph" tab mounted into a display:none/0x0 container
    // renders nothing (CLAUDE.md points 13/16).
    await nextTick();
    visitedTabs.value.add(id);
  }
}

// --- Header (Name/Description), fetched directly from Virtuoso like the
// legacy getDescription() did -- display only, see ctx's own comment.
const headerName = ref('');
const headerDescription = ref('');
const headerLoading = ref(false);

let headerRequestId = 0;

async function loadHeader(uri: string, describeQuery: (uri: string) => string): Promise<void> {
  headerLoading.value = true;
  headerName.value = '';
  headerDescription.value = '';
  const thisRequest = ++headerRequestId;
  const controller = new AbortController();
  const timeoutMs = 20000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const query = describeQuery(uri);
    const url = `${SPAR_QL_ENDPOINT_URL}?query=${encodeURIComponent(query)}&format=${encodeURIComponent('application/sparql-results+json')}&timeout=${timeoutMs}`;
    // No ngrok-skip-browser-warning header here, unlike entityModalConfig.ts's
    // fetchApiJSON -- sending it to Virtuoso would trigger an unwanted CORS
    // preflight there (it's only needed for an ngrok-tunneled Django API).
    const response = await fetch(url, { signal: controller.signal });
    if (thisRequest !== headerRequestId) return;
    if (!response.ok) throw new Error(`Describe query failed (${response.status})`);
    const json = await response.json();
    const binding = json?.results?.bindings?.[0];
    const name: string = binding?.Name?.value ?? '';
    headerName.value = name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
    headerDescription.value = binding?.Description?.value ?? '';
  } catch {
    // A failed/slow header fetch leaves the header blank; it never blocks
    // the tabs (see ctx's comment above).
  } finally {
    clearTimeout(timeout);
    if (thisRequest === headerRequestId) headerLoading.value = false;
  }
}

// Every open() call (even re-opening the same URI) bumps openCount, which
// this watcher reacts to and which also keys .modal-result below, so a
// fresh open always starts every tab from scratch.
watch(
  () => store.openCount,
  () => {
    if (!store.isOpen) return;
    visitedTabs.value = new Set();
    const entityConfig = config.value;
    if (!entityConfig) return;
    const wantedTab = store.initialTabId;
    const firstTabId = wantedTab && entityConfig.tabs.some((t) => t.id === wantedTab)
      ? wantedTab
      : (entityConfig.tabs[0]?.id ?? '');
    selectTab(firstTabId);
    loadHeader(store.entityUri, entityConfig.describeQuery);
  }
);

// --- Modal chrome: Vue-owned instead of Bootstrap's JS (same CSS trap as
// the "Filter by" dropdown fix -- .modal's base rule is display:none
// unconditionally, so v-show alone would never show it; an explicit
// inline display:block is required).
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && store.isOpen) store.close();
}

watch(
  () => store.isOpen,
  (open) => {
    document.body.classList.toggle('modal-open', open);
  }
);

onMounted(() => {
  document.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown);
  document.body.classList.remove('modal-open');
});
</script>

<template>
  <Teleport to="body">
    <div v-if="store.isOpen">
      <div id="result-modal" class="modal fade show" style="display:block" role="dialog" @click.self="store.close()">
        <div class="modal-dialog modal-lg" role="document">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title">
                <b style="text-transform: uppercase">{{ store.entityType }} &gt; {{ ctx.id }}</b>
              </h5>
              <button type="button" class="close" aria-label="Close" @click="store.close()">
                <span aria-hidden="true">&times;</span>
              </button>
            </div>
            <div class="mban adv">
              <div class="subtitle"><b>{{ headerName }}</b></div>
              <div class="desc">
                <template v-if="headerDescription"><br /><big>{{ headerDescription }}</big></template>
              </div>
              <div class="mnvi">
                <nav class="nav nav-tabs flex-column flex-sm-row advs">
                  <a
                    v-for="tab in tabs"
                    :key="tab.id"
                    href="#"
                    class="flex-sm-fill text-sm-center nav-link"
                    :class="{ active: activeTabId === tab.id }"
                    @click.prevent="selectTab(tab.id)"
                  >{{ tab.label }}</a>
                </nav>
              </div>
            </div>
            <div class="modal-body">
              <div class="uri-md">
                <a v-if="/^https?:\/\//i.test(ctx.uri)" :href="ctx.uri" target="_blank" rel="noopener">{{ ctx.uri }}</a>
                <template v-else>{{ ctx.uri }}</template>
              </div>
              <div class="modal-result" :key="store.openCount">
                <template v-for="tab in tabs" :key="tab.id">
                  <div
                    v-if="visitedTabs.has(tab.id)"
                    v-show="activeTabId === tab.id"
                    :id="tab.kind === 'graph' ? 'graphViewResult' : undefined"
                    class="o-panel"
                  >
                    <PaginatedResultTab
                      v-if="tab.kind === 'paginated'"
                      :fetch-page="tab.fetchPage(ctx)"
                      :entity-type="tab.entityType"
                      :page-size="30"
                      :filter="tab.filter"
                    />
                    <PublicationsTab
                      v-else-if="tab.kind === 'publications'"
                      :fetch-publications="tab.fetchPublications(ctx)"
                    />
                    <TermsAssociatedTab
                      v-else-if="tab.kind === 'terms-associated'"
                      :fetch-terms="tab.fetchTerms(ctx)"
                    />
                    <ExpressionTab v-else-if="tab.kind === 'expression'" :gene-name="ctx.id" />
                    <SeeAlsoTab
                      v-else-if="tab.kind === 'see-also'"
                      :fetch-page="tab.fetchPage(ctx)"
                      :page-size="tab.pageSize"
                    />
                    <ViewAsGraphTab
                      v-else-if="tab.kind === 'graph'"
                      :uri="ctx.uri"
                      :initial-exclude-relations="excludeRelationsCache.get(ctx.uri) ?? []"
                      @exclude-relations-change="(relations) => setExcludeRelations(ctx.uri, relations)"
                    />
                  </div>
                </template>
              </div>
              <p v-if="headerLoading" class="modal-wait"><span class="loader loader-double is-active"></span></p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" @click="store.close()">Close</button>
            </div>
          </div>
        </div>
      </div>
      <div class="modal-backdrop fade show"></div>
    </div>
  </Teleport>
</template>

<style scoped></style>
