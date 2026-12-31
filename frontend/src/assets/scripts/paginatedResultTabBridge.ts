import { createApp, type App } from 'vue';
import PaginatedResultTab, { type FilterConfig } from '@/components/advanced-search/PaginatedResultTab.vue';

// Bridges the legacy entity scripts (gene.js, protein.js, pathway.js,
// ontology.js, qtl.js -- classic scripts, see CLAUDE.md point 15) to the
// native PaginatedResultTab.vue "island", the same pattern as
// viewAsGraphBridge.ts. Unlike the single "View as graph" tab, several of
// these islands can be mounted into the same modal at once (one per
// migrated tab, e.g. a Gene modal's "Proteins" tab stays mounted while
// "Publications" -- still legacy -- is the visible one), so apps are
// tracked by host id rather than as a single instance.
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
 * Mounts a paginated result table into the element with id `hostId`,
 * unmounting whatever was there first. In practice each migrated searchX is
 * only ever invoked once per modal open: AdvancedSearchModal.vue's
 * initModalEvent() clears a nav-link's onclick after its first use, so
 * re-clicking an already-active tab just shows the already-mounted island
 * again (CSS show/hide) rather than calling this a second time. The
 * unmount-before-mount guard here matters for the case that does remount --
 * opening a different entity reuses the same host ids -- not for a same-tab
 * re-click.
 */
export function mountPaginatedResultTab(
  hostId: string,
  fetchPage: (page: number, filterValue: string) => Promise<Record<string, unknown>[]>,
  entityType: string,
  pageSize: number,
  filter?: FilterConfig
): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(PaginatedResultTab, { fetchPage, entityType, pageSize, filter });
  app.mount(host);
  mountedApps.set(hostId, app);
}
