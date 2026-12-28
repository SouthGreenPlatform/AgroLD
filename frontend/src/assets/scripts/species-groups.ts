import { SPECIES, speciesGenus } from './species';

export interface SpeciesGroup {
  id: string;
  label: string;
  taxonIds: string[];
}

// One group per genus with more than one species in AgroLD (Oryza,
// Triticum, Arabidopsis, Brassica, Prunus, Solanum) -- a lone species in
// its genus (e.g. Zea mays) isn't worth a group of one.
export function genusAutoGroups(): SpeciesGroup[] {
  const byGenus = new Map<string, string[]>();
  for (const s of SPECIES) {
    const genus = speciesGenus(s.name);
    byGenus.set(genus, [...(byGenus.get(genus) ?? []), s.taxonId]);
  }
  return [...byGenus.entries()]
    .filter(([, taxonIds]) => taxonIds.length > 1)
    .map(([genus, taxonIds]) => ({ id: `genus:${genus}`, label: genus, taxonIds }));
}

// Named groups that don't follow the genus rule above. AgroLD has no
// authenticated admin UI, so this is the "admin-side" config for them:
// a developer edits this file and redeploys to add or change a group.
export const CUSTOM_SPECIES_GROUPS: SpeciesGroup[] = [
  {
    id: 'cereals',
    label: 'Cereals',
    // Every Poaceae (grass) species AgroLD integrates, plus Arabidopsis
    // thaliana -- not a cereal (it's a Brassicaceae), included on purpose
    // as the reference comparative model species alongside the cereals.
    taxonIds: [
      '200361', // Aegilops tauschii
      '15368', // Brachypodium distachyon
      '1010633', // Digitaria exilis (fonio)
      '112509', // Hordeum vulgare (barley)
      '65489', '4533', '4538', '40148', '4528', '40149', '4536', '4537', '4529', '39946', '39947', // Oryza (rice, 10 species)
      '62335', // Saccharum spontaneum (sugarcane)
      '4555', // Setaria italica (foxtail millet)
      '4558', // Sorghum bicolor
      '4565', '85692', '4567', '4572', // Triticum (wheat, 4 species)
      '4577', // Zea mays (maize)
      '3702' // Arabidopsis thaliana -- comparative model species, not a cereal
    ]
  }
];
