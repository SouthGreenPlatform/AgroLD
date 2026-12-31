<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue';

interface Term {
  id?: string;
  name?: string;
  namespace?: string;
  def?: string;
  evidence_code?: string;
}

const COLUMNS: { key: keyof Term; label: string }[] = [
  { key: 'id', label: 'id' },
  { key: 'name', label: 'name' },
  { key: 'namespace', label: 'namespace' },
  { key: 'def', label: 'def' },
  { key: 'evidence_code', label: 'evidence_code' },
];

const props = defineProps<{
  fetchTerms: () => Promise<Term[]>;
}>();

const terms = ref<Term[]>([]);
const loading = ref(true);
const error = ref('');
const search = ref('');
const sortKey = ref<keyof Term>('id');
const sortAsc = ref(true);

let requestId = 0;
let alive = true;

function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function sortBy(key: keyof Term): void {
  if (sortKey.value === key) {
    sortAsc.value = !sortAsc.value;
  } else {
    sortKey.value = key;
    sortAsc.value = true;
  }
}

const filteredTerms = computed(() => {
  const needle = search.value.trim().toLowerCase();
  const rows = needle
    ? terms.value.filter((term) =>
        COLUMNS.some((col) => cellText(term[col.key]).toLowerCase().includes(needle))
      )
    : terms.value;
  const key = sortKey.value;
  const direction = sortAsc.value ? 1 : -1;
  return [...rows].sort((a, b) => cellText(a[key]).localeCompare(cellText(b[key])) * direction);
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  const thisRequest = ++requestId;
  try {
    const result = await props.fetchTerms();
    if (!alive || thisRequest !== requestId) return;
    terms.value = result;
  } catch (e) {
    if (!alive || thisRequest !== requestId) return;
    error.value = e instanceof Error ? e.message : String(e);
    terms.value = [];
  } finally {
    if (alive && thisRequest === requestId) loading.value = false;
  }
}

onMounted(load);
onBeforeUnmount(() => {
  alive = false;
});
</script>

<template>
  <div class="terms-associated-tab">
    <p v-if="loading" class="hold-message">Loading…</p>
    <p v-else-if="error" class="error-message">
      Request failed: {{ error }}
      <button class="btn btn-secondary o-secondary" @click="load">Retry</button>
    </p>
    <p v-else-if="terms.length === 0">No associated Terms have been found.</p>
    <template v-else>
      <div class="search-control">
        <label>Search: <input type="text" v-model="search" /></label>
      </div>
      <p v-if="filteredTerms.length === 0">No matching terms.</p>
      <table v-else class="table table-striped">
        <thead>
          <tr>
            <th v-for="col in COLUMNS" :key="col.key" @click="sortBy(col.key)" style="cursor:pointer;">
              {{ col.label }}
              <span v-if="sortKey === col.key">{{ sortAsc ? '▲' : '▼' }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(term, i) in filteredTerms" :key="i">
            <td v-for="col in COLUMNS" :key="col.key" style="word-wrap:break-word;">{{ cellText(term[col.key]) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>

<style scoped>
.search-control {
  margin-bottom: 10px;
}
</style>
