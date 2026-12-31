import { createApp, type App } from 'vue';
import ViewAsGraphTab from '@/components/advanced-search/ViewAsGraphTab.vue';

// Bridges the legacy entity scripts (gene.js, protein.js, qtl.js,
// pathway.js, ontology.js -- classic scripts, see CLAUDE.md point 15) to
// the native ViewAsGraphTab.vue "island": only one graph/modal is ever
// open at a time, so a single tracked instance is enough, mirroring
// knetmaps_adaptator.js's own single window.KNETMAPS_ADAPTATOR singleton.
let currentApp: App | null = null;

// Keyed by entity URI rather than by entity type, so the relation-filter
// choice survives re-clicking the "View as graph" tab within the same
// modal session (every click re-mounts from scratch -- see callViewAsGraph
// in each entity script) without needing per-entity-type state threaded
// through those scripts, the way legacy gene.js/protein.js's own
// hiddenGraphRelations property did.
const excludeRelationsCache = new Map<string, string[]>();

/**
 * Unmounts the currently mounted "View as graph" tab, if any. Needed
 * because the legacy bridge sometimes replaces the whole modal body via
 * jQuery's `.html(...)` (AdvancedSearchModal.vue:initModalContent, on
 * opening a different entity) without going through Vue, which would
 * otherwise orphan the previous Vue app instance.
 */
export function unmountViewAsGraphTab(): void {
  if (currentApp) {
    currentApp.unmount();
    currentApp = null;
  }
}

/**
 * Mounts (or remounts, for a fresh fetch -- matching the legacy
 * viewAsGraph()'s own from-scratch-every-click behavior) the "View as
 * graph" tab into the element with id `divId`.
 */
export function mountViewAsGraphTab(uri: string, divId: string): void {
  unmountViewAsGraphTab();
  const host = document.getElementById(divId);
  if (!host) return;
  host.innerHTML = '';
  const initial = excludeRelationsCache.get(uri) ?? [];
  const app = createApp(ViewAsGraphTab, {
    uri,
    initialExcludeRelations: initial,
    onExcludeRelationsChange: (relations: string[]) => {
      excludeRelationsCache.set(uri, relations);
    }
  });
  app.mount(host);
  currentApp = app;
}
