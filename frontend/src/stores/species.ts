import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { SPECIES } from '@/assets/scripts/species'
import { CUSTOM_SPECIES_GROUPS, genusAutoGroups, type SpeciesGroup } from '@/assets/scripts/species-groups'

const STORAGE_KEY = 'agrold-species-scope'

export type SpeciesScope =
  | { kind: 'all' }
  | { kind: 'species'; taxonId: string }
  | { kind: 'group'; groupId: string }

// Which species/group to work on, picked on Home.vue and remembered
// across Advanced Search, the SPARQL Editor and (once wired, see
// CLAUDE.md release plan) Explore Relationships.
export const useSpeciesStore = defineStore('species', () => {
  const scope = ref<SpeciesScope>({ kind: 'all' })

  function load() {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      try {
        scope.value = JSON.parse(raw)
      } catch {
        scope.value = { kind: 'all' }
      }
    }
  }

  function persist() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(scope.value))
  }

  function selectAll() {
    scope.value = { kind: 'all' }
    persist()
  }

  function selectSpecies(taxonId: string) {
    scope.value = { kind: 'species', taxonId }
    persist()
  }

  function selectGroup(groupId: string) {
    scope.value = { kind: 'group', groupId }
    persist()
  }

  const groups = computed<SpeciesGroup[]>(() => [...genusAutoGroups(), ...CUSTOM_SPECIES_GROUPS])

  // The taxon ids the current scope resolves to: empty for "all species"
  // (no filter), one id for a single species, or a group's full list.
  const selectedTaxonIds = computed<string[]>(() => {
    const s = scope.value
    if (s.kind === 'species') return [s.taxonId]
    if (s.kind === 'group') return groups.value.find((g) => g.id === s.groupId)?.taxonIds ?? []
    return []
  })

  const selectedLabel = computed<string>(() => {
    const s = scope.value
    if (s.kind === 'species') return SPECIES.find((sp) => sp.taxonId === s.taxonId)?.name ?? s.taxonId
    if (s.kind === 'group') return groups.value.find((g) => g.id === s.groupId)?.label ?? s.groupId
    return 'All species'
  })

  return { scope, groups, selectedTaxonIds, selectedLabel, load, selectAll, selectSpecies, selectGroup }
})
