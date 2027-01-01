<script setup lang="js">
import { onMounted, onUnmounted } from 'vue';
import { unmountViewAsGraphTab } from '@/assets/scripts/viewAsGraphBridge';
import { unmountAllPaginatedResultTabs } from '@/assets/scripts/paginatedResultTabBridge';

var MODAL_OPEN = 0;

// ModalContext is read/written both by this component and by the legacy
// advanced-search/*.js scripts (gene.js, protein.js, ...), but was never
// declared anywhere -- every access threw ReferenceError. <script setup>
// doesn't expose its top-level bindings on window the way a classic
// <script> would either, so invoke/WaitingModal/graphicalInitialisation
// below are attached to window explicitly as well, for those same
// legacy scripts to reach them (see the window.* assignments further
// down).
// notFound() is called by every advanced-search/*.js getDescription()
// (gene.js, protein.js, qtl.js, pathway.js, ontology.js) when its SPARQL
// description lookup returns no row at all for the given URI -- it never
// existed here, so calling it was a guaranteed TypeError that aborted the
// rest of that success handler, including wiring up the tab click
// handlers right after it: every tab in the modal stayed blank whenever
// this branch was hit (see protein.js, which until recently hit it for
// any protein lacking an agrold:description triple -- a required, not
// optional, clause there, unlike every other entity type).
window.ModalContext = window.ModalContext || { uri: null, ACTIVE: null };
// Assigned unconditionally (not folded into the object literal above): on an
// HMR reload in dev, window.ModalContext already exists, so the ||
// short-circuits and a function added only inside that literal would never
// actually get attached.
window.ModalContext.notFound = function () {
  $('.modal-title').html('<b>Entity not found</b>');
};

/**
 * we close the modal
 */
function onModalHidden() {
  MODAL_OPEN = 0;
  unmountViewAsGraphTab();
  unmountAllPaginatedResultTabs();
}

/* we read a result */
function onDisplayClick(e) {
  console.log('####--- MODAL ---####');
  console.log('# -- Click event DISPLAY');
  /* keep the current page */
  e.preventDefault();
  /* result wired */
  ModalContext.uri = decodeURIComponent(e.target.id);
  initModalContent(String($(this).attr('name')));
  /* uri getting */
  /* open the modal if closed */
  if (++MODAL_OPEN < 2) {
    $('body #result-modal').modal();
    console.log('************ # CACHE URI ' + ModalContext.uri);
  }
  e.preventDefault();
}

// #result-modal is this component's own template: the selector found
// nothing (and the handler was therefore never registered) when this ran
// at <script setup> top-level, before Vue had mounted the template.
// Register on mount, remove on unmount.
onMounted(() => {
  $('#result-modal').on('hidden.bs.modal', onModalHidden);
  $('body').on('click', '.mdpre', onDisplayClick);
});

onUnmounted(() => {
  $('#result-modal').off('hidden.bs.modal', onModalHidden);
  $('body').off('click', '.mdpre', onDisplayClick);
});

function initModalContent(n) {
  console.log('####--- MODAL ---####');
  console.log('# -- initModalContent()');
  // n is always the clicked .mdpre link's own `name` attribute, which
  // PaginatedResultTab.vue sets to its entityType prop on every row it
  // renders -- reliable on every call, not just after MODAL_OPEN has
  // already been incremented once. This used to special-case the very
  // first open (MODAL_OPEN == 0) by reading window.SearchContext.type
  // instead, a global the keyword search form had to keep in sync for
  // no other reason (see CLAUDE.md point 28).
  ModalContext.ACTIVE = window[n];
  WaitingModal(0);
  // Tear down any "View as graph"/paginated-table island mounted for the
  // previously open entity before this wholesale jQuery .html() replacement
  // rips its DOM out from under it (it has no other way to know this
  // happened).
  unmountViewAsGraphTab();
  unmountAllPaginatedResultTabs();
  // actif context inject it HTML { gene, protein, ... }
  $('.modal-result').html(ModalContext.ACTIVE.html);
  //graphicalInitialisation();
  ModalContext.ACTIVE.getDescription(ModalContext.uri);
  console.log('#### --- ## --- ####')
}
function JSON_DEBUG(json) {
  for (var i in json) {
    console.log('- ' + i + ' : ' + json[i]);
    if (json[i].length)
      JSON_DEBUG(json[i]);
  }
}
function invoke(functionName, arg) {
  console.log('####--- MODAL ---####');
  console.log("CALL INVOKE : " + functionName,);

  window["ModalContext"]["ACTIVE"][functionName](arg);
}
/* Run waiting of graphical modal */
function WaitingModal(sands) {
  if (sands === 0) {
    $('.modal-title').html("");
    $('.subtitle').html("");
    $('.desc').html("");
    $('.uri-md').html("");
    $('.modal-result').html('');
    $('.modal-wait').html('<div class="loader loader-double is-active"></div>');
  } else {
    $('.modal-wait').html('');
  }
}
initModalEvent();
function initModalEvent() {
  $('body').on('click', '.nav-link', function (e) {
    /* deleting of the element */
    $(this).attr('onclick', '');
    /* navigation effect */
    $('.nav-link.active').removeClass('active');
    $(this).addClass('active');
    var tabs = document.getElementsByClassName('o-panel');
    var i = 0;
    /* Hide the others panels */
    for (i = 0; i < tabs.length; i++) {
      if ($(tabs[i]).attr('id').includes(e.target.id)) {
        $(tabs[i]).show();
      } else {
        $(tabs[i]).hide();
      }
    }
  });
}
function graphicalInitialisation() {
  var tmp = $('.modal-result nav.advs').clone();
  $('nav.advs').remove();
  $('.mnvi').html(tmp);
}

// Each entity script's addEvents() generates onclick="invoke(...)"
// attributes, and dispalyHeader() calls graphicalInitialisation() directly
// -- both expect these as globals, which <script setup> doesn't provide on
// its own.
window.invoke = invoke;
window.WaitingModal = WaitingModal;
window.graphicalInitialisation = graphicalInitialisation;
</script>

<template>
  <div class="modal fade" id="result-modal">
    <div class="modal-dialog modal-lg" role="document">
      <div class="modal-content">
        <div class="modal-header">
          <h5 class="modal-title">Modal title</h5>
          <button type="button" class="close" data-dismiss="modal" aria-label="Close">
            <span aria-hidden="true">&times;</span>
          </button>
        </div>
        <div class="mban adv">
          <div class="subtitle"></div>
          <div class="desc"></div>
          <div class="mnvi"></div>
        </div>
        <div class="modal-body">
          <div class="uri-md"></div>
          <div class="modal-result"></div>
          <div class="modal-wait"></div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-dismiss="modal">Close</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped></style>
