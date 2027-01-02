import type { AtlasStructure } from '../types/anatomy';
import { CORTICAL_STRUCTURES } from './catalog/cortical';
import { DEEP_NUCLEI_STRUCTURES } from './catalog/deepNuclei';
import { MIDBRAIN_BRAINSTEM_STRUCTURES } from './catalog/midbrainBrainstem';
import { THALAMIC_NUCLEI_STRUCTURES } from './catalog/thalamicNuclei';
import { VASCULATURE_STRUCTURES } from './catalog/vasculature';
import { WHITE_MATTER_STRUCTURES } from './catalog/whiteMatter';

/**
 * 179 structures in 5 Meshopt GLB packs, all in MNI152 space. generatedGeometrySource.json records
 * whether each shape comes from a published atlas, a template outline or a schematic.
 *
 * - cortex.glb:             68 Desikan-Killiany parcels on a 41k fsaverage surface
 * - midbrain_brainstem.glb: 31 midbrain, pons, medulla, cerebellum & cranial nerves I-XII
 * - deep_nuclei.glb:        48 subcortical nuclei & ventricles, including 24 THOMAS thalamic labels
 * - white_matter.glb:       16 commissural, projection & association tracts
 * - vasculature.glb:        16 Circle of Willis arteries & dural venous sinuses
 */
export const ATLAS_STRUCTURES: AtlasStructure[] = [
  ...CORTICAL_STRUCTURES,
  ...MIDBRAIN_BRAINSTEM_STRUCTURES,
  ...DEEP_NUCLEI_STRUCTURES,
  ...THALAMIC_NUCLEI_STRUCTURES,
  ...WHITE_MATTER_STRUCTURES,
  ...VASCULATURE_STRUCTURES,
];

export const STRUCTURE_BY_ID: Record<string, AtlasStructure> = Object.fromEntries(
  ATLAS_STRUCTURES.map((s) => [s.id, s]),
);

export const STRUCTURE_BY_MESH_NODE: Record<string, AtlasStructure> = Object.fromEntries(
  ATLAS_STRUCTURES.map((s) => [s.meshNode, s]),
);

export const LAYER_LABELS = {
  cortical: 'Cortical',
  midbrain: 'Midbrain',
  deep: 'Deep',
} as const;

export const SYSTEM_LABELS: Record<AtlasStructure['system'], string> = {
  cortex_lobe: 'Cortical Gyri',
  brainstem_cerebellum: 'Brainstem & Cerebellum',
  cranial_nerves: 'Cranial Nerves (I–XII)',
  diencephalon: 'Diencephalon',
  thalamic_nuclei: 'Thalamic Nuclei',
  basal_ganglia: 'Basal Ganglia',
  limbic: 'Limbic System',
  ventricles: 'Ventricles',
  white_matter: 'White Matter Tracts',
  vasculature: 'Cerebral Vasculature',
};

export interface RankedSearchResult {
  structure: AtlasStructure;
  score: number;
  matchReason?: string;
}

/**
 * Ranked clinical search prioritizing exact/prefix anatomical names, then
 * Brodmann/CN synonyms, then clinical lesion syndromes & vascular territories.
 */
export function searchAtlasStructures(rawQuery: string, limit = 10): RankedSearchResult[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const scored: RankedSearchResult[] = [];

  for (const s of ATLAS_STRUCTURES) {
    const nameLower = s.name.toLowerCase();
    let score = 0;
    let matchReason: string | undefined;

    if (nameLower === q) {
      score = 120;
    } else if (nameLower.startsWith(q)) {
      score = 100;
    } else if (nameLower.includes(q)) {
      score = 82;
    } else {
      const matchedSyn = s.synonyms.find((syn) => syn.toLowerCase().includes(q));
      if (matchedSyn) {
        score = matchedSyn.toLowerCase().startsWith(q) ? 78 : 68;
        matchReason = matchedSyn;
      } else if (s.clinicalCorrelates.toLowerCase().includes(q)) {
        score = 52;
        matchReason = 'Clinical syndrome match';
      } else if (s.bloodSupply.toLowerCase().includes(q)) {
        score = 44;
        matchReason = 'Vascular supply match';
      } else if (
        s.pathways.toLowerCase().includes(q) ||
        SYSTEM_LABELS[s.system].toLowerCase().includes(q)
      ) {
        score = 36;
        matchReason = SYSTEM_LABELS[s.system];
      }
    }

    if (score > 0) {
      scored.push({ structure: s, score, matchReason });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.structure.name.localeCompare(b.structure.name));
  return scored.slice(0, limit);
}
