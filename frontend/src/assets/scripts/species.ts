// The 51 plant species integrated in AgroLD, one NCBI taxon id each, each
// with its own named graph (http://purl.agrold.org/graph/species/<taxonId>).
// Entity counts from the public endpoint, December 2026 release. This is
// the single source of truth for the species list: Documentation.vue's
// "Species integrated in AgroLD" table renders this same data instead of
// duplicating it, and the species/group selector (stores/species.ts) is
// built on it too.
export interface SpeciesEntry {
  taxonId: string;
  name: string;
  genes: number;
  transcripts: number;
  proteins: number;
  // null = no PlantTFDB entry for the species ("–" in the public table).
  transcriptionFactors: number | null;
}

export const SPECIES: SpeciesEntry[] = [
  { taxonId: '200361', name: 'Aegilops tauschii subsp. strangulata', genes: 43362, transcripts: 262643, proteins: 472854, transcriptionFactors: 2933 },
  { taxonId: '13333', name: 'Amborella trichopoda', genes: 28353, transcripts: 28353, proteins: 54825, transcriptionFactors: null },
  { taxonId: '4615', name: 'Ananas comosus', genes: 26730, transcripts: 26730, proteins: 55684, transcriptionFactors: 2611 },
  { taxonId: '63677', name: 'Arabidopsis halleri subsp. gemmifera', genes: 33223, transcripts: 35223, proteins: 34210, transcriptionFactors: 3089 },
  { taxonId: '81972', name: 'Arabidopsis lyrata subsp. lyrata', genes: 33462, transcripts: 33462, proteins: 65028, transcriptionFactors: 3576 },
  { taxonId: '3702', name: 'Arabidopsis thaliana', genes: 32833, transcripts: 54013, proteins: 102963, transcriptionFactors: 4071 },
  { taxonId: '3555', name: 'Beta vulgaris subsp. vulgaris', genes: 27964, transcripts: 30164, proteins: 36808, transcriptionFactors: 2278 },
  { taxonId: '15368', name: 'Brachypodium distachyon', genes: 35125, transcripts: 53787, proteins: 98090, transcriptionFactors: 4782 },
  { taxonId: '3708', name: 'Brassica napus', genes: 104573, transcripts: 104573, proteins: 254431, transcriptionFactors: 12028 },
  { taxonId: '109376', name: 'Brassica oleracea var. oleracea', genes: 60586, transcripts: 60586, proteins: 117765, transcriptionFactors: 7395 },
  { taxonId: '3711', name: 'Brassica rapa', genes: 42186, transcripts: 42193, proteins: 134632, transcriptionFactors: 7211 },
  { taxonId: '85681', name: 'Citrus x clementina', genes: 27179, transcripts: 36736, proteins: 66011, transcriptionFactors: 3353 },
  { taxonId: '49390', name: 'Coffea canephora', genes: 25574, transcripts: 25574, proteins: 51556, transcriptionFactors: 2569 },
  { taxonId: '79200', name: 'Daucus carota subsp. sativus', genes: 34263, transcripts: 34263, proteins: 67746, transcriptionFactors: 3868 },
  { taxonId: '1010633', name: 'Digitaria exilis', genes: 59844, transcripts: 59985, proteins: 120027, transcriptionFactors: null },
  { taxonId: '3847', name: 'Glycine max', genes: 57147, transcripts: 89662, proteins: 176489, transcriptionFactors: 9954 },
  { taxonId: '29730', name: 'Gossypium raimondii', genes: 46830, transcripts: 68959, proteins: 117217, transcriptionFactors: null },
  { taxonId: '4232', name: 'Helianthus annuus', genes: 83177, transcripts: 83177, proteins: 160375, transcriptionFactors: null },
  { taxonId: '112509', name: 'Hordeum vulgare subsp. vulgare', genes: 35826, transcripts: 37962, proteins: 95437, transcriptionFactors: 3893 },
  { taxonId: '3750', name: 'Malus domestica', genes: 42496, transcripts: 42496, proteins: 85291, transcriptionFactors: null },
  { taxonId: '3983', name: 'Manihot esculenta', genes: 32805, transcripts: 59151, proteins: 114652, transcriptionFactors: 4838 },
  { taxonId: '214687', name: 'Musa acuminata subsp. malaccensis', genes: 35275, transcripts: 45855, proteins: 86063, transcriptionFactors: 5849 },
  { taxonId: '49451', name: 'Nicotiana attenuata', genes: 36404, transcripts: 36404, proteins: 66528, transcriptionFactors: null },
  { taxonId: '158383', name: 'Olea europaea subsp. europaea', genes: 55595, transcripts: 89204, proteins: 167594, transcriptionFactors: null },
  { taxonId: '65489', name: 'Oryza barthii', genes: 35553, transcripts: 42595, proteins: 81883, transcriptionFactors: 3345 },
  { taxonId: '4533', name: 'Oryza brachyantha', genes: 32463, transcripts: 32463, proteins: 64087, transcriptionFactors: 2944 },
  { taxonId: '4538', name: 'Oryza glaberrima', genes: 34130, transcripts: 34130, proteins: 65034, transcriptionFactors: 3214 },
  { taxonId: '40148', name: 'Oryza glumipatula', genes: 36379, transcripts: 47537, proteins: 91657, transcriptionFactors: null },
  { taxonId: '4528', name: 'Oryza longistaminata', genes: 32807, transcripts: 32807, proteins: 31710, transcriptionFactors: 2500 },
  { taxonId: '40149', name: 'Oryza meridionalis', genes: 30241, transcripts: 44388, proteins: 83690, transcriptionFactors: 3472 },
  { taxonId: '4536', name: 'Oryza nivara', genes: 37026, transcripts: 49073, proteins: 94659, transcriptionFactors: 3918 },
  { taxonId: '4537', name: 'Oryza punctata', genes: 32550, transcripts: 41848, proteins: 79539, transcriptionFactors: 3727 },
  { taxonId: '4529', name: 'Oryza rufipogon', genes: 37912, transcripts: 48332, proteins: 93655, transcriptionFactors: 3782 },
  { taxonId: '39946', name: 'Oryza sativa Indica Group', genes: 42031, transcripts: 42031, proteins: 80398, transcriptionFactors: 3838 },
  { taxonId: '39947', name: 'Oryza sativa Japonica Group', genes: 38993, transcripts: 45973, proteins: 103782, transcriptionFactors: 4326 },
  { taxonId: '3885', name: 'Phaseolus vulgaris', genes: 29324, transcripts: 33910, proteins: 65843, transcriptionFactors: 4102 },
  { taxonId: '42229', name: 'Prunus avium', genes: 43349, transcripts: 43349, proteins: 73555, transcriptionFactors: null },
  { taxonId: '3755', name: 'Prunus dulcis', genes: 34421, transcripts: 39011, proteins: 77755, transcriptionFactors: null },
  { taxonId: '3760', name: 'Prunus persica', genes: 27849, transcripts: 48065, proteins: 86522, transcriptionFactors: 4338 },
  { taxonId: '62335', name: 'Saccharum spontaneum', genes: 83815, transcripts: 83815, proteins: 53390, transcriptionFactors: null },
  { taxonId: '4555', name: 'Setaria italica', genes: 36610, transcripts: 41802, proteins: 80661, transcriptionFactors: 4366 },
  { taxonId: '4081', name: 'Solanum lycopersicum', genes: 33562, transcripts: 33562, proteins: 70540, transcriptionFactors: null },
  { taxonId: '4113', name: 'Solanum tuberosum', genes: 40336, transcripts: 57525, proteins: 149103, transcriptionFactors: 4197 },
  { taxonId: '4558', name: 'Sorghum bicolor', genes: 35567, transcripts: 48559, proteins: 89299, transcriptionFactors: 4569 },
  { taxonId: '3641', name: 'Theobroma cacao', genes: 29653, transcripts: 44651, proteins: 85121, transcriptionFactors: 3737 },
  { taxonId: '4565', name: 'Triticum aestivum', genes: 120744, transcripts: 146597, proteins: 270086, transcriptionFactors: 7268 },
  { taxonId: '85692', name: 'Triticum dicoccoides', genes: 67375, transcripts: 300710, proteins: 295560, transcriptionFactors: null },
  { taxonId: '4567', name: 'Triticum turgidum subsp. durum', genes: 66559, transcripts: 196153, proteins: 384690, transcriptionFactors: null },
  { taxonId: '4572', name: 'Triticum urartu', genes: 41492, transcripts: 61773, proteins: 116098, transcriptionFactors: 2528 },
  { taxonId: '29760', name: 'Vitis vinifera', genes: 37480, transcripts: 40972, proteins: 105527, transcriptionFactors: 2610 },
  { taxonId: '4577', name: 'Zea mays', genes: 44303, transcripts: 77341, proteins: 177694, transcriptionFactors: null }
];

export function speciesGenus(name: string): string {
  return name.split(' ')[0];
}

export function speciesByTaxonId(taxonId: string): SpeciesEntry | undefined {
  return SPECIES.find((s) => s.taxonId === taxonId);
}
