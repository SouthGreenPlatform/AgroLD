import { defineStore } from 'pinia';
import { ref } from 'vue';

// Replaces window.ModalContext + the AdvancedSearchModal.vue jQuery
// '.mdpre' click delegate (CLAUDE.md point 15's last remaining piece):
// any component can open the entity detail modal by calling open()
// directly, whether it's nested inside an already-open modal (a row's
// (display) link inside one of the modal's own tabs) or at the top level
// (a keyword search result row) -- it doesn't need to know which.
export const useEntityModalStore = defineStore('entityModal', () => {
  const isOpen = ref(false);
  const entityType = ref('');
  const entityUri = ref('');
  // Set only by a (Visualize) click -- opens straight on this tab instead
  // of the entity type's default first tab. Cleared on every open() so a
  // later plain (display) click doesn't inherit it.
  const initialTabId = ref<string | undefined>(undefined);
  // Bumped on every open() call, even re-opening the same URI -- the
  // modal keys its tab content on this so each open starts fresh (no
  // leftover page/filter state from a previous viewing of the same
  // entity), matching PaginatedResultTab.vue's own per-entity reset.
  const openCount = ref(0);

  function open(type: string, uri: string, tabId?: string): void {
    entityType.value = type;
    entityUri.value = uri;
    initialTabId.value = tabId;
    openCount.value++;
    isOpen.value = true;
  }

  function close(): void {
    isOpen.value = false;
  }

  return { isOpen, entityType, entityUri, initialTabId, openCount, open, close };
});
