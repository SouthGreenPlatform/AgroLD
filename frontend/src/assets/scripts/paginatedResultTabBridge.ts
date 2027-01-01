import { createApp, type App } from 'vue';
import PaginatedResultTab, { type FilterConfig } from '@/components/advanced-search/PaginatedResultTab.vue';
import PublicationsTab from '@/components/advanced-search/PublicationsTab.vue';
import TermsAssociatedTab from '@/components/advanced-search/TermsAssociatedTab.vue';
import ExpressionTab from '@/components/advanced-search/ExpressionTab.vue';
import SeeAlsoTab from '@/components/advanced-search/SeeAlsoTab.vue';

// Bridges the legacy entity scripts (gene.js, protein.js, pathway.js,
// ontology.js, qtl.js -- classic scripts, see CLAUDE.md point 15) to the
// native PaginatedResultTab.vue/PublicationsTab.vue/TermsAssociatedTab.vue/
// ExpressionTab.vue/SeeAlsoTab.vue "islands", the same pattern as
// viewAsGraphBridge.ts. Unlike the single "View as graph" tab, several of
// these islands can be mounted into the same modal at once (one per
// migrated tab), so apps are tracked by host id rather than as a single
// instance. Publications, Terms associated, Expression and See also share
// this same map/unmount mechanism rather than getting their own bridge
// files, since their row rendering is the only thing that differs --
// mount/unmount bookkeeping is identical.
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

/**
 * Mounts the Publications citation list into the element with id `hostId`.
 * Shares unmountPaginatedResultTab/unmountAllPaginatedResultTabs with
 * mountPaginatedResultTab (same `mountedApps` map) -- same mount/unmount
 * bookkeeping, different row rendering (see PublicationsTab.vue).
 */
export function mountPublicationsTab(
  hostId: string,
  fetchPublications: () => Promise<Record<string, unknown>[]>
): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(PublicationsTab, { fetchPublications });
  app.mount(host);
  mountedApps.set(hostId, app);
}

/**
 * Mounts the Gene ontology-terms table (search + sortable columns, no
 * pagination -- the real data tops out at a few dozen rows) into the
 * element with id `hostId`. Shares unmountPaginatedResultTab/
 * unmountAllPaginatedResultTabs with the other mount functions (same
 * `mountedApps` map).
 */
export function mountTermsAssociatedTab(
  hostId: string,
  fetchTerms: () => Promise<Record<string, unknown>[]>
): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(TermsAssociatedTab, { fetchTerms });
  app.mount(host);
  mountedApps.set(hostId, app);
}

/**
 * Mounts the Gene "Expression" tab (three static external links, no fetch
 * of any kind) into the element with id `hostId`. Shares
 * unmountPaginatedResultTab/unmountAllPaginatedResultTabs with the other
 * mount functions (same `mountedApps` map), for the same modal-close
 * cleanup as every other migrated tab, even though this one has no
 * loading/error state of its own to clean up.
 */
export function mountExpressionTab(hostId: string, geneName: string): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(ExpressionTab, { geneName });
  app.mount(host);
  mountedApps.set(hostId, app);
}

/**
 * Mounts the Gene "See also" tab (a paginated list of external dbxref
 * links, real pagination unlike Publications/Terms associated -- some
 * genes carry several thousand distinct links) into the element with id
 * `hostId`. Shares unmountPaginatedResultTab/unmountAllPaginatedResultTabs
 * with the other mount functions (same `mountedApps` map).
 */
export function mountSeeAlsoTab(
  hostId: string,
  fetchPage: (page: number) => Promise<Record<string, unknown>[]>,
  pageSize: number
): void {
  unmountPaginatedResultTab(hostId);
  const host = document.getElementById(hostId);
  if (!host) return;
  host.innerHTML = '';
  const app = createApp(SeeAlsoTab, { fetchPage, pageSize });
  app.mount(host);
  mountedApps.set(hostId, app);
}
