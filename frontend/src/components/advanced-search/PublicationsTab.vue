<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';

interface Publication {
  doi?: string;
  authorString?: string;
  title?: string;
  journalTitle?: string;
  pubYear?: string | number;
}

const props = defineProps<{
  fetchPublications: () => Promise<Publication[]>;
}>();

const publications = ref<Publication[]>([]);
const loading = ref(true);
const error = ref('');

let requestId = 0;
let alive = true;

function firstAuthor(authorString: string | undefined): string {
  const names = (authorString || '').split(',');
  const first = (names[0] || '').trim();
  return names.length > 1 ? `${first} et al.` : first;
}

function doiUrl(doi: string | undefined): string {
  return doi ? `http://doi.org/${doi}` : '';
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  const thisRequest = ++requestId;
  try {
    const result = await props.fetchPublications();
    if (!alive || thisRequest !== requestId) return;
    publications.value = result;
  } catch (e) {
    if (!alive || thisRequest !== requestId) return;
    error.value = e instanceof Error ? e.message : String(e);
    publications.value = [];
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
  <div class="publications-tab">
    <p v-if="loading" class="hold-message">Loading…</p>
    <p v-else-if="error" class="error-message">
      Request failed: {{ error }}
      <button class="btn btn-secondary o-secondary" @click="load">Retry</button>
    </p>
    <p v-else-if="publications.length === 0">No publication found.</p>
    <ol v-else>
      <li v-for="(pub, i) in publications" :key="i">
        <span>{{ firstAuthor(pub.authorString) }}, " <b>{{ pub.title }}</b> ", <i>{{ pub.journalTitle }}</i>, {{ pub.pubYear }}</span>
        <br v-if="pub.doi" />
        <span v-if="pub.doi">Available at: <a :href="doiUrl(pub.doi)" target="_blank" rel="noopener">{{ doiUrl(pub.doi) }}</a></span>
      </li>
    </ol>
  </div>
</template>
