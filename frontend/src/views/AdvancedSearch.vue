<script setup lang="ts">
import { ref } from 'vue';
import AdvancedSearchForm from '@/components/advanced-search/AdvancedSearchForm.vue';
import AdvancedSearchModal from '@/components/advanced-search/AdvancedSearchModal.vue';
import KeywordSearchResults from '@/components/advanced-search/KeywordSearchResults.vue';
import ArianThread from '@/components/shared/ArianThread.vue';
import { useSpeciesStore } from '@/stores/species';

declare global {
  interface Window {
    __chatMO?: MutationObserver;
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
      <div id="advanced-form" class="border-right" :class="{ searched: searchSeq > 0 }">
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
  container: ViewAsGraphTab.vue's own relation-filter checkboxes
  (.view-as-graph-filters) render above .concept-graph-row inside it, so
  it must stay a normal block element for that bar to stack above the
  graph instead of squeezing it horizontally as a third flex item (see
  CLAUDE.md point 18's follow-up fix, which this still depends on).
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
