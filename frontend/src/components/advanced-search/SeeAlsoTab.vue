<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';

interface SeeAlsoRow {
  link?: string;
}

const props = defineProps<{
  fetchPage: (page: number) => Promise<SeeAlsoRow[]>;
  pageSize: number;
}>();

const rows = ref<SeeAlsoRow[]>([]);
const page = ref(0);
const loading = ref(true);
const error = ref('');

// Same stale-response and unmount guard as PaginatedResultTab.vue.
let requestId = 0;
let alive = true;

async function load(targetPage: number): Promise<void> {
  loading.value = true;
  error.value = '';
  page.value = targetPage;
  const thisRequest = ++requestId;
  try {
    const result = await props.fetchPage(targetPage);
    if (!alive || thisRequest !== requestId) return;
    rows.value = result;
  } catch (e) {
    if (!alive || thisRequest !== requestId) return;
    error.value = e instanceof Error ? e.message : String(e);
    rows.value = [];
  } finally {
    if (alive && thisRequest === requestId) loading.value = false;
  }
}

onMounted(() => load(0));
onBeforeUnmount(() => {
  alive = false;
});
</script>

<template>
  <div class="see-also-tab">
    <!-- Shown whenever a page is loaded, even an empty or failed one, so a
         page with zero rows (or a transient error) still leaves a way back
         to the previous page -- same reasoning as PaginatedResultTab.vue. -->
    <div v-if="!loading" class="nav-buttons nav-buttons-top">
      <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
        <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
      </button>
      <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
        Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
      </button>
    </div>
    <p v-if="loading" class="hold-message">Loading…</p>
    <p v-else-if="error" class="error-message">
      Request failed: {{ error }}
      <button class="btn btn-secondary o-secondary" @click="load(page)">Retry</button>
    </p>
    <p v-else-if="rows.length === 0">No results found.</p>
    <ul v-else>
      <li v-for="(row, i) in rows" :key="i">
        <a :href="row.link" target="_blank" rel="noopener">{{ row.link }}</a>
      </li>
    </ul>
    <div v-if="!loading && rows.length > 0" class="nav-buttons nav-buttons-bottom">
      <button v-if="page > 0" class="btn btn-secondary o-secondary" @click="load(page - 1)">
        <i class="fa fa-angle-left"></i>&nbsp;&nbsp; Previous page
      </button>
      <button v-if="rows.length === pageSize" class="btn btn-secondary o-secondary" @click="load(page + 1)">
        Next page &nbsp;&nbsp;<i class="fa fa-angle-right"></i>
      </button>
    </div>
  </div>
</template>
