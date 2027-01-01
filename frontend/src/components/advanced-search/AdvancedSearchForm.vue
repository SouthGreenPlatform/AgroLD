<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';

// AdvancedSearch.vue renders KeywordSearchResults.vue for the emitted
// type/keyword instead of this form calling a global search() (see
// CLAUDE.md point 27). This component itself no longer touches jQuery or
// window.SearchContext at all (point 28): AdvancedSearchModal.vue now
// resolves the entity type from each result link's own `name` attribute
// instead.
const emit = defineEmits<{
  search: [type: string, keyword: string];
}>();

interface ConceptOption {
  param: string;
  label: string;
  placeholder: string;
}

const CONCEPTS: ConceptOption[] = [
  { param: 'gene', label: 'Gene', placeholder: 'e.g., stachyose, TCP2' },
  { param: 'protein', label: 'Protein', placeholder: 'e.g., TBP1, qtl' },
  { param: 'qtl', label: 'QTL', placeholder: 'e.g., BNL6.32, trait' },
  { param: 'pathway', label: 'Pathway', placeholder: 'e.g., fermentation, acetate' },
  { param: 'ontology', label: 'Ontology', placeholder: 'e.g., plant height, regulation of gene expression' },
];

const selectedType = ref('');
const selectedLabel = ref('');
const placeholder = ref('Search term, or select a filter on the left');
const keyword = ref('');
const message = ref('');
const dropdownOpen = ref(false);
const hasSearched = ref(false);

const dropdownRef = ref<HTMLElement | null>(null);

function toggleDropdown(): void {
  dropdownOpen.value = !dropdownOpen.value;
}

function selectConcept(concept: ConceptOption): void {
  selectedType.value = concept.param;
  selectedLabel.value = concept.label;
  placeholder.value = concept.placeholder;
  dropdownOpen.value = false;
}

function onOutsideClick(e: MouseEvent): void {
  if (dropdownOpen.value && dropdownRef.value && !dropdownRef.value.contains(e.target as Node)) {
    dropdownOpen.value = false;
  }
}

function onEscape(e: KeyboardEvent): void {
  if (e.key === 'Escape' && dropdownOpen.value) {
    dropdownOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onEscape);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onOutsideClick);
  document.removeEventListener('keydown', onEscape);
});

function submitSearch(): void {
  if (selectedType.value === '') {
    message.value = 'Select a type please';
    return;
  }
  message.value = '';
  hasSearched.value = true;
  emit('search', selectedType.value, keyword.value);
}
</script>

<template>
  <div class="Q-Search A-Search">
    <div class="container delim">
      <div class="row">
        <div class="col-lg-12">
          <span style="color:#ff0000" id="message">{{ message }}</span>
          <div class="input-group">
            <div class="input-group-btn" ref="dropdownRef">
              <button
                type="button"
                id="afft"
                class="btn btn-secondary dropdown-toggle"
                aria-haspopup="true"
                :aria-expanded="dropdownOpen"
                @click="toggleDropdown"
              >
                {{ selectedLabel || 'Filter by' }}
              </button>
              <div class="dropdown-menu cht" :style="{ display: dropdownOpen ? 'block' : 'none' }">
                <a
                  v-for="concept in CONCEPTS"
                  :key="concept.param"
                  class="dropdown-item"
                  href="#"
                  @click.prevent="selectConcept(concept)"
                >{{ concept.label }}</a>
              </div>
            </div>
            <input
              id="keyword"
              class="keyword"
              name="keyword"
              type="text"
              autofocus
              :placeholder="placeholder"
              v-model="keyword"
              @keydown.enter="submitSearch"
            >
            <span class="input-group-btn">
              <button class="btn btn-primary yasrbtn" id="jcb" value="Search" style="border-radius: 0 5px 5px 0;" @click="submitSearch">
                <svg color="white" xmlns="http://www.w3.org/2000/svg" width="1rem" height="1rem" viewBox="0 0 512 512">
                  <!--Font Awesome Free 6.5.2 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license/free Copyright 2024 Fonticons, Inc. -->
                  <path fill="currentColor"
                    d="M416 208c0 45.9-14.9 88.3-40 122.7L502.6 457.4c12.5 12.5 12.5 32.8 0 45.3s-32.8 12.5-45.3 0L330.7 376c-34.4 25.2-76.8 40-122.7 40C93.1 416 0 322.9 0 208S93.1 0 208 0S416 93.1 416 208zM208 352a144 144 0 1 0 0-288 144 144 0 1 0 0 288z" />
                </svg>
                Search terms
              </button>
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import '@/assets/css/advSearch.css';
</style>
