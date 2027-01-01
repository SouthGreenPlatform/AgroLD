<script setup lang="ts">
import PaginatedResultTab from '@/components/advanced-search/PaginatedResultTab.vue';
import { API_BASE_URL } from '@/assets/scripts/config';
import { useSpeciesStore } from '@/stores/species';

const props = defineProps<{
  type: string;
  keyword: string;
}>();

const PAGE_SIZE = 30;

const SEARCH_ENDPOINTS: Record<string, string> = {
  gene: '/genes/by-keyword/',
  protein: '/proteins/by-keyword/',
  qtl: '/qtls/by-keyword/',
  pathway: '/pathways/by-keyword/',
  ontology: '/ontologies/terms/by-keyword/'
};

// Native replacement for window.getSpeciesTaxonScope (the bridge
// AdvancedSearch.vue exposed only for search.js, a plain global script with
// no store access of its own -- this component can read the store
// directly). Ontology terms aren't species-specific, so never scoped, same
// as the legacy code.
const speciesStore = useSpeciesStore();

async function fetchPage(page: number): Promise<Record<string, unknown>[]> {
  const endpoint = SEARCH_ENDPOINTS[props.type];
  if (!endpoint) return [];
  let url = `${API_BASE_URL}/api${endpoint}?keyword=${encodeURIComponent(props.keyword)}&pageSize=${PAGE_SIZE}&page=${page}`;
  if (props.type !== 'ontology') {
    const taxonIds = speciesStore.selectedTaxonIds;
    if (taxonIds && taxonIds.length) {
      url += `&taxonIds=${encodeURIComponent(taxonIds.join(','))}`;
    }
  }
  const response = await fetch(url, { headers: { 'ngrok-skip-browser-warning': 'true' } });
  if (!response.ok) throw new Error(`Request failed (${response.status}): ${endpoint}`);
  return response.json();
}
</script>

<template>
  <PaginatedResultTab :fetch-page="fetchPage" :entity-type="type" :page-size="PAGE_SIZE" />
</template>
