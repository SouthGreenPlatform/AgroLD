<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { addPlugin } from '@/assets/scripts/utils';
import AdvancedSearchForm from '@/components/advanced-search/AdvancedSearchForm.vue';
import AdvancedSearchModal from '@/components/advanced-search/AdvancedSearchModal.vue';
import { WEB_APP_URL, FACETED_URL, SPAR_QL_ENDPOINT_URL } from '../assets/scripts/config';
import ArianThread from '@/components/shared/ArianThread.vue';
import { useSpeciesStore } from '@/stores/species';

declare global {
  interface Window {
    __chatMO?: MutationObserver;
    getSpeciesTaxonScope?: () => string[];
  }
}

// search.js (a legacy global script, not a Vue component -- see
// CLAUDE.md point 15) reads the species/group selector's scope through
// this getter instead of importing the store itself, the same bridge
// pattern AdvancedSearchModal.vue already uses for window.ModalContext.
const speciesStore = useSpeciesStore();
speciesStore.load();
window.getSpeciesTaxonScope = () => speciesStore.selectedTaxonIds;


const variables = `
  const SPAR_QL_ENDPOINT_URL = "${SPAR_QL_ENDPOINT_URL}";
  const WEB_APP_URL = "${WEB_APP_URL}";
  const FACETED_URL = "${FACETED_URL}";
  const SPARQL_ENDPOINT = "${SPAR_QL_ENDPOINT_URL}";
  `;
// Add plugins. These depend on each other (lib.js/search.js expect jQuery
// and YASR to already be defined, the advanced-search/*.js files expect
// lib.js/search.js, etc.), so load them in order and await each one
// instead of firing them all at once -- a fixed setTimeout() to configure
// YASR after "roughly enough time" would silently do nothing (or throw)
// if a script hadn't finished loading yet by then.
(async () => {
  await addPlugin("/scripts/URI.js");
  await addPlugin("/sparql-editor-lib/yasr.bundled.min.js");
  const DEFAULT_PAGE_SIZE = 30;
  const size1 = Math.round(DEFAULT_PAGE_SIZE / 3);
  const size2 = Math.round(DEFAULT_PAGE_SIZE * 2 / 3);
  YASR.plugins.table.defaults.datatable["pageLength"] = DEFAULT_PAGE_SIZE;
  YASR.plugins.table.defaults.datatable["lengthMenu"] = [[size1, size2, DEFAULT_PAGE_SIZE, -1], [size1, size2, DEFAULT_PAGE_SIZE, "All"]];
  YASR.plugins.table.defaults.fetchTitlesFromPreflabel = false;
  // knetmaps-lib.min.js bundles its own private jQuery (+ jQuery UI +
  // a cytoscape jQuery plugin) and, as a classic (non-module) script,
  // installs it as the new window.jQuery/$ -- clobbering Bootstrap's
  // data-API dropdown/modal click delegates, which were wired (in
  // index.html) against whatever jQuery was global at that time. Every
  // "Filter by" dropdown click stopped opening the menu once this
  // loaded (and running Bootstrap's script a second time afterwards,
  // tried in an earlier version of this fix, made it worse: two
  // separate Bootstrap copies each bound their own document click
  // listener, so one click toggled the dropdown open and the other
  // immediately toggled it closed again).
  //
  // knetmaps ships a -nojquery build for exactly this case: it expects
  // (and reuses) the jQuery already on the page instead of bringing
  // its own, which fixes the dropdown and the modal. The tradeoff:
  // knetmaps.js (below) needs $.fn.cytoscape, which only the bundled
  // jQuery provides -- with -nojquery, opening a result's "View as
  // graph" tab throws "$(...).cytoscape is not a function" and never
  // renders. Swapping window.jQuery back and forth with noConflict()
  // around just the graph draw isn't done here (that call happens deep
  // in knetmaps.js's own async cytoscape layout callbacks, not at one
  // clean call site in our own code) -- so for now this keeps the
  // dropdown and the modal working, at the cost of the graph tab
  // specifically. See CLAUDE.md dette technique.
  await addPlugin("/knetmaps/dist/js/knetmaps-lib-nojquery.min.js");
  await addPlugin("/scripts/lib.js", variables);
  await addPlugin("/scripts/search.js");
  await addPlugin("/knetmaps/dist/js/knetmaps.js");
  await addPlugin("/scripts/knetmaps_adaptator.js");
  await addPlugin("/scripts/jquery.dataTables.min.js");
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
        <AdvancedSearchForm />
        <AdvancedSearchModal />
        <!-- <jsp:include page="WEB-INF/jspf/advancedForm.jsp"></jsp:include>
                    <jsp:include page="WEB-INF/jspf/advancedModal.jsp"></jsp:include> -->
      </div>
      <div id="result-container">
        <div class="container">
        </div>
        <div class="container">
          <div id="as-result"></div>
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
@import '@/assets/css/jquery.dataTables.min.css';
@import '@/assets/css/advSearch.css';

.foowrap {
  position: relative;
  min-height: 100%;
}
</style>

<!--
  Not scoped on purpose: Vue's scoped-style transform rewrites every
  selector it finds -- including ones pulled in via @import -- by
  appending a data-v-* attribute selector, e.g. "#cy" becomes
  "#cy[data-v-xxxx]" (confirmed live: document.styleSheets showed exactly
  that selector). The "View as graph" tab's whole subtree (#graphViewResult
  and everything knetmaps.js injects under it: #cy, #knetLegend,
  #statsLegend, the toolbar, ...) is built via raw jQuery .html(), not
  rendered by this component's own template, so none of it ever carries
  that attribute -- every knetmaps.css rule silently failed to match it.
  In particular #cy's own `height: 80%` never applied, so cytoscape built
  the graph correctly (real nodes/edges) but rendered it in a 0px-tall
  container -- invisible despite correct data. Keeping knetmaps.css
  unscoped, plus an explicit height on #graphViewResult for its `80%` to
  resolve against, fixes both at once.
-->
<style>
@import '@/assets/knetmaps/dist/css/knetmaps.css';

#graphViewResult {
  width: inherit;
  height: 800px;
  position: relative;
  top: 0px;
  left: 0px;
}
</style>
