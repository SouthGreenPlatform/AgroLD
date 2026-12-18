<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { addPlugin } from '@/assets/scripts/utils';
import AdvancedSearchForm from '@/components/advanced-search/AdvancedSearchForm.vue';
import AdvancedSearchModal from '@/components/advanced-search/AdvancedSearchModal.vue';
import { WEB_APP_URL, FACETED_URL, SPAR_QL_ENDPOINT_URL } from '../assets/scripts/config';
import ArianThread from '@/components/shared/ArianThread.vue';

declare global {
  interface Window {
    __chatMO?: MutationObserver;
  }
}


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
  await addPlugin("/knetmaps/dist/js/knetmaps-lib.min.js");
  // knetmaps-lib.min.js bundles its own jQuery UI build, which replaces
  // window.$/jQuery's plugin registrations wholesale -- including
  // Bootstrap's (loaded once in index.html, before any of this runs),
  // silently wiping out $.fn.modal/.alert/.collapse/.dropdown/etc. Every
  // "(display)"/"(Visualize)" click then threw "$(...).modal is not a
  // function" the moment AdvancedSearchModal.vue tried to open the
  // result modal. Re-run Bootstrap's script against the now-knetmaps'd
  // $ to get those plugins back.
  await addPlugin("/styles/bootstrap/js/bootstrap.min.js");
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
@import '@/assets/knetmaps/dist/css/knetmaps.css';
@import 'https://fonts.googleapis.com/css?family=Kanit|Play';
@import '@/assets/css/css-loader.css';
@import '@/assets/css/search.css';
@import '@/assets/css/jquery.dataTables.min.css';
@import '@/assets/css/advSearch.css';

#graphViewResult {
  width: inherit;
  height: 800px;
  position: relative;
  top: 0px;
  left: 0px;
}

.foowrap {
  position: relative;
  min-height: 100%;
}
</style>
