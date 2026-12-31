<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { createConceptGraphController, GRAPH_RELATION_LABELS } from '@/assets/scripts/useConceptGraph';
import { renderConceptGraph } from '@/assets/scripts/conceptGraph';

const props = withDefaults(
  defineProps<{
    uri: string;
    initialExcludeRelations?: string[];
  }>(),
  { initialExcludeRelations: () => [] }
);

const emit = defineEmits<{
  (e: 'exclude-relations-change', relations: string[]): void;
}>();

interface RelationOption {
  name: string;
  label: string;
  count: number;
}

// Island mounted by viewAsGraphBridge.ts into each entity script's fixed
// #graphViewResult placeholder -- only one such component is ever mounted
// at a time (single modal, single entity), so a static host id is safe.
const HOST_SELECTOR = '#viewAsGraphHost';

const excludeRelations = ref<string[]>([...props.initialExcludeRelations]);
const relationOptions = ref<RelationOption[]>([]);
const loading = ref(true);

async function loadAndRender(): Promise<void> {
  loading.value = true;
  const controller = createConceptGraphController(excludeRelations.value);
  // conceptGraph.ts's node-tap panel ("Expand connected entities") and the
  // SparqlEditor Graph tab both read window.KNETMAPS_ADAPTATOR -- keeping
  // this assignment is what lets that code run unchanged against this new
  // controller (same single-graph-at-a-time assumption the legacy bridge
  // already made).
  (window as any).KNETMAPS_ADAPTATOR = controller;
  await controller.fetchConceptDescription(props.uri);
  controller.markRendered();

  const counts = controller.availableRelationCounts;
  relationOptions.value = Object.keys(counts)
    .sort((a, b) => counts[b] - counts[a])
    .map((name) => ({ name, label: GRAPH_RELATION_LABELS[name] ?? name, count: counts[name] }));

  renderConceptGraph(HOST_SELECTOR, controller.getAllElements());
  loading.value = false;
}

function toggleRelation(name: string, shown: boolean): void {
  const idx = excludeRelations.value.indexOf(name);
  if (!shown && idx === -1) excludeRelations.value.push(name);
  else if (shown && idx !== -1) excludeRelations.value.splice(idx, 1);
  emit('exclude-relations-change', [...excludeRelations.value]);
  loadAndRender();
}

onMounted(loadAndRender);
</script>

<template>
  <div class="view-as-graph-tab">
    <p v-if="loading" class="view-as-graph-loading">Loading…</p>
    <div v-if="relationOptions.length" class="view-as-graph-filters">
      <label class="view-as-graph-filters-label">Show relations:</label>
      <label v-for="opt in relationOptions" :key="opt.name" class="view-as-graph-filter-option">
        <input
          type="checkbox"
          :checked="!excludeRelations.includes(opt.name)"
          @change="toggleRelation(opt.name, ($event.target as HTMLInputElement).checked)"
        />
        {{ opt.label }} ({{ opt.count }})
      </label>
    </div>
    <div id="viewAsGraphHost"></div>
  </div>
</template>

<style scoped>
.view-as-graph-tab {
  height: 100%;
  display: flex;
  flex-direction: column;
}

#viewAsGraphHost {
  flex: 1 1 auto;
  min-height: 0;
}

.view-as-graph-filters {
  margin-bottom: 10px;
  flex: 0 0 auto;
}

.view-as-graph-filters-label {
  margin-right: 8px;
  font-weight: 600;
}

.view-as-graph-filter-option {
  margin-right: 12px;
  font-weight: normal;
}

.view-as-graph-filter-option input {
  margin-right: 4px;
}

.view-as-graph-loading {
  color: #666;
}
</style>
