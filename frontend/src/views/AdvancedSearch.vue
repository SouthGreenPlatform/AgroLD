<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { addPlugin } from '@/assets/scripts/utils';
import AdvancedSearchForm from '@/components/advanced-search/AdvancedSearchForm.vue';
import AdvancedSearchModal from '@/components/advanced-search/AdvancedSearchModal.vue';
import KeywordSearchResults from '@/components/advanced-search/KeywordSearchResults.vue';
import { WEB_APP_URL, FACETED_URL, SPAR_QL_ENDPOINT_URL } from '../assets/scripts/config';
import ArianThread from '@/components/shared/ArianThread.vue';
import { useSpeciesStore } from '@/stores/species';
import { renderConceptGraph } from '@/assets/scripts/conceptGraph';
import { mountViewAsGraphTab } from '@/assets/scripts/viewAsGraphBridge';
import { mountPaginatedResultTab, mountPublicationsTab, mountTermsAssociatedTab, mountExpressionTab, mountSeeAlsoTab } from '@/assets/scripts/paginatedResultTabBridge';

declare global {
  interface Window {
    __chatMO?: MutationObserver;
    mountViewAsGraphTab?: typeof mountViewAsGraphTab;
    mountPaginatedResultTab?: typeof mountPaginatedResultTab;
    mountPublicationsTab?: typeof mountPublicationsTab;
    mountTermsAssociatedTab?: typeof mountTermsAssociatedTab;
    mountExpressionTab?: typeof mountExpressionTab;
    mountSeeAlsoTab?: typeof mountSeeAlsoTab;
  }
}

// KeywordSearchResults.vue reads this store directly now that the keyword
// search results table is a native Vue component (CLAUDE.md point 27) --
// search.js, the legacy global script this store had to be bridged to via
// window.getSpeciesTaxonScope, is gone.
const speciesStore = useSpeciesStore();
speciesStore.load();

const searchType = ref('');
const searchKeyword = ref('');
const searchSeq = ref(0);

function onSearch(type: string, keyword: string): void {
  searchType.value = type;
  searchKeyword.value = keyword;
  searchSeq.value++;
}

// knetmaps_adaptator.js (a legacy global script) calls this instead of
// KNETMAPS.KnetMaps().draw() to render the "View as graph" tab -- see the
// addPlugin() chain below for why the old KnetMaps.js/jQuery renderer is
// gone entirely rather than patched again.
window.renderConceptGraph = renderConceptGraph;

// Each entity script's callViewAsGraph (gene.js, protein.js, qtl.js,
// pathway.js, ontology.js) calls this instead of lib.js's own
// viewAsGraph() -- see CLAUDE.md point 15 (step 1 of the Advanced Search
// native-Vue migration): the "View as graph" tab's own fetch/render logic
// now lives in ViewAsGraphTab.vue + useConceptGraph.ts, mounted as a Vue
// island into the entity script's #graphViewResult placeholder.
window.mountViewAsGraphTab = mountViewAsGraphTab;

// Same idea for the generic paginated-table tabs migrated in this step
// (point 15 continued): each migrated searchX (gene.js, protein.js,
// pathway.js, ontology.js) calls this instead of lib.js's
// buildResultTable()/processHtmlResult()/addNavButtons() trio.
window.mountPaginatedResultTab = mountPaginatedResultTab;

// Publications tab (citation list, not a generic entity table): gene.js
// and protein.js's searchPublications call this instead of lib.js's
// now-removed displayPublications().
window.mountPublicationsTab = mountPublicationsTab;

// Gene's "Terms associated" tab (search + sortable columns, no
// pagination): gene.js's searchOntologicalTerms calls this instead of
// lib.js's now-removed simpleDataDisplay() -- which was the jQuery
// DataTables plugin's only caller on this page, so that plugin's script/
// CSS are no longer loaded at all (see the addPlugin() chain below).
window.mountTermsAssociatedTab = mountTermsAssociatedTab;

// Gene's "Expression" tab (three static external links, no fetch at
// all): gene.js's viewExpression calls this instead of building the
// <ul> itself with jQuery's .html(). Vue's :href binding also removes
// the unescaped-string-concatenation pattern that built it, though the
// risk was always low (the value comes from the entity's own URI, not
// raw user input).
window.mountExpressionTab = mountExpressionTab;

// Gene's "See also" tab (paginated list of external dbxref links -- real
// pagination, unlike Publications/Terms associated, since some genes carry
// several thousand distinct links): gene.js's searchMoreInformations calls
// this instead of building the <ul> itself with jQuery's .append(), which
// also removes that code's unescaped-string-concatenation-into-href
// pattern (Vue's :href/text binding auto-escapes).
window.mountSeeAlsoTab = mountSeeAlsoTab;


const variables = `
  const SPAR_QL_ENDPOINT_URL = "${SPAR_QL_ENDPOINT_URL}";
  const WEB_APP_URL = "${WEB_APP_URL}";
  const FACETED_URL = "${FACETED_URL}";
  const SPARQL_ENDPOINT = "${SPAR_QL_ENDPOINT_URL}";
  `;
// Add plugins. These depend on each other (lib.js expects jQuery to
// already be defined, the advanced-search/*.js files expect lib.js, etc.),
// so load them in order and await each one instead of firing them all at
// once. The YASR load and config right below is very likely fully dead
// now (CLAUDE.md point 27): buildResultTable()/processHtmlResult()/
// displayResult(), this page's only past callers of anything YASR-related,
// are all gone, and grepping this file for an actual `new Yasr(...)`/
// `YASR(...)` construction finds none -- only this defaults configuration,
// which has no effect unless something instantiates the widget. Left as
// is rather than removed in this change: not confirmed dead, only very
// likely so.
(async () => {
  await addPlugin("/scripts/URI.js");
  await addPlugin("/sparql-editor-lib/yasr.bundled.min.js");
  const DEFAULT_PAGE_SIZE = 30;
  const size1 = Math.round(DEFAULT_PAGE_SIZE / 3);
  const size2 = Math.round(DEFAULT_PAGE_SIZE * 2 / 3);
  YASR.plugins.table.defaults.datatable["pageLength"] = DEFAULT_PAGE_SIZE;
  YASR.plugins.table.defaults.datatable["lengthMenu"] = [[size1, size2, DEFAULT_PAGE_SIZE, -1], [size1, size2, DEFAULT_PAGE_SIZE, "All"]];
  YASR.plugins.table.defaults.fetchTitlesFromPreflabel = false;
  // knetmaps-lib.min.js and knetmaps.js are gone (CLAUDE.md points 13/15:
  // the former bundled its own private jQuery and clobbered Bootstrap's
  // dropdown/modal delegates; the -nojquery build that fixed that in turn
  // broke the graph tab, which needed knetmaps.js's own $.fn.cytoscape).
  // knetmaps_adaptator.js's node/edge JSON now goes straight to
  // window.renderConceptGraph (cytoscape, imported as an ESM npm
  // dependency above) instead of KNETMAPS.KnetMaps().draw() -- nothing
  // else in this bridge used the KNETMAPS namespace or its jQuery
  // plugins (qtip/cxtmenu/the cytoscape plugin), so both loads, and the
  // jQuery conflict they caused, are simply removed rather than patched
  // again.
  // knetmaps_adaptator.js itself (the KnetmapsAdaptator class) is gone
  // too, step 4 of the same point 15 migration: every entity script's
  // callViewAsGraph() now calls mountViewAsGraphTab() (useConceptGraph.ts,
  // a TS port of that same class, with no jQuery/window.* dependency).
  await addPlugin("/scripts/lib.js", variables);
  await addPlugin("/scripts/advanced-search/gene.js");
  await addPlugin("/scripts/advanced-search/ontology.js");
  await addPlugin("/scripts/advanced-search/pathway.js");
  await addPlugin("/scripts/advanced-search/protein.js");
  await addPlugin("/scripts/advanced-search/qtl.js");
})();

</script>

<template>
  <ArianThread>
    <template #baseText>
      Search
    </template>
    <template #nextText>
      Advanced form-based search
    </template>
  </ArianThread>
  <div class="foowrap">
    <section>
      <div id="advanced-form" class="border-right">
        <AdvancedSearchForm @search="onSearch" />
        <AdvancedSearchModal />
        <!-- <jsp:include page="WEB-INF/jspf/advancedForm.jsp"></jsp:include>
                    <jsp:include page="WEB-INF/jspf/advancedModal.jsp"></jsp:include> -->
      </div>
      <div id="result-container">
        <div class="container">
        </div>
        <div class="container">
          <div id="as-result">
            <KeywordSearchResults v-if="searchType" :key="searchSeq" :type="searchType" :keyword="searchKeyword" />
          </div>
        </div>
      </div>
    </section>
    <div id="push"></div>
    <div style="height:50px;width:100%;"></div>
  </div>


</template>

<style scoped>
@import '@/assets/knetmaps/css_demo/index-style.css';
@import 'https://fonts.googleapis.com/css?family=Kanit|Play';
@import '@/assets/css/css-loader.css';
@import '@/assets/css/search.css';
@import '@/assets/css/advSearch.css';

.foowrap {
  position: relative;
  min-height: 100%;
}
</style>

<!--
  Not scoped on purpose: Vue's scoped-style transform appends a
  data-v-* attribute selector to every rule it finds, but
  #graphViewResult and everything conceptGraph.ts puts inside it
  (.concept-graph-row, .concept-graph-canvas, the cytoscape-generated
  canvas, .concept-graph-panel) are built by raw DOM calls, not this
  component's own template, so none of them ever carry that attribute --
  a scoped rule here would silently fail to match. #graphViewResult's own
  explicit height matters for the same reason the old knetmaps container
  needed one: cytoscape sizes its canvas to its container's actual pixel
  height, not an intrinsic one. #graphViewResult itself is NOT a flex
  container: lib.js:renderGraphRelationFilter .prepend()s a relation-filter
  checkbox bar straight into it, next to .concept-graph-row, so it must
  stay a normal block element for that bar to stack above the graph
  instead of squeezing it horizontally as a third flex item.
-->
<style>
#graphViewResult {
  width: inherit;
  height: 800px;
  position: relative;
  top: 0px;
  left: 0px;
}

.concept-graph-row {
  display: flex;
  width: 100%;
  height: 100%;
}

.concept-graph-canvas {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
}

.concept-graph-panel {
  flex: 0 0 300px;
  max-width: 300px;
  height: 100%;
  overflow-y: auto;
  padding: 10px 12px;
  background: #fafafa;
  border-left: 1px solid #ccc;
  font-size: 0.85rem;
}

.concept-graph-panel h4 {
  margin: 0 0 6px;
  font-size: 0.95rem;
  word-break: break-word;
}

.concept-graph-panel-hint {
  color: #666;
}

.concept-graph-attr-table {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
}

.concept-graph-attr-table td {
  border-bottom: 1px solid #e0e0e0;
  padding: 3px 4px;
  vertical-align: top;
  word-break: break-word;
}

.concept-graph-attr-table td:first-child {
  font-weight: 600;
  width: 40%;
}

.concept-graph-expand-btn {
  width: 100%;
  margin-top: 6px;
  padding: 5px 8px;
  cursor: pointer;
}

.concept-graph-expand-state {
  color: #666;
  font-style: italic;
}
</style>
