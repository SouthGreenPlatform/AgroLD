import { createApp, type App } from 'vue';
import PaginatedResultTab from '@/components/advanced-search/PaginatedResultTab.vue';

// Bridges the legacy entity scripts (gene.js, protein.js, pathway.js,
// ontology.js -- classic scripts, see CLAUDE.md point 15) to the native
// PaginatedResultTab.vue "island", the same pattern as viewAsGraphBridge.ts.
// Unlike the single "View as graph" tab, several of these islands can be
// mounted into the same modal at once (one per migrated tab, e.g. a Gene
// modal's "Proteins" tab stays mounted while "Orthology" -- still legacy --
// is the visible one), so apps are tracked by host id rather than as a
// single instance.
const mountedApps = new Map<string, App>();

export function unmountPaginatedResultTab(hostId: string): void {
  const app = mountedApps.get(hostId);
  if (app) {
    app.unmount();
    mountedApps.delete(hostId);
  }
}

export function unmountAllPaginatedResultTabs(): void {
  for (const hostId of [...mountedApps.keys()]) {
    unmountPaginatedResultTab(hostId);
  }
}

/**
 * Mounts (or remounts, for a fresh fetch -- matching every legacy searchX's
 * own from-scratch-every-click behavior) a paginated result table into the
 * element with id `hostId`.
 */
export function mountPaginatedResultTab(
  hostId: string,
  fetchPage: (page: number) => Promise<Record<string, unknown>[]>,
  entityType: string,
  pageSize: number
): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(PaginatedResultTab, { fetchPage, entityType, pageSize });
  app.mount(host);
  mountedApps.set(hostId, app);
}
