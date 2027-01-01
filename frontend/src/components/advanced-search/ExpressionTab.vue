<script setup lang="ts">
const props = defineProps<{
  geneName: string;
}>();

const encodedName = () => encodeURIComponent(props.geneName);
</script>

<template>
  <div class="expression-tab">
    <ul>
      <li>
        <a :href="`https://www.ebi.ac.uk/gxa/genes/${encodedName()}`" target="_blank" rel="noopener">Expression Atlas</a>
      </li>
      <li>
        <a :href="`http://expression.ic4r.org/global-search?gene=${encodedName()}`" target="_blank" rel="noopener">IC4R Rice Expression Database</a>
      </li>
      <li>
        <a :href="`http://ic4r.org/genes/IC4R-${encodedName()}`" target="_blank" rel="noopener">IC4R Information Commons for Rice</a>
      </li>
    </ul>
  </div>
</template>
