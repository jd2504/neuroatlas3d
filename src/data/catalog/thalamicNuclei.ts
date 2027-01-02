import focusMapJson from '../generatedCameraFocus.json';
import type { AtlasStructure, CameraFocusPreset } from '../../types/anatomy';

const focusMap = focusMapJson as unknown as Record<string, CameraFocusPreset>;

const THOMAS = 'Saranathan et al. 2021, Sci Data 8:275 (doi:10.1038/s41597-021-01062-y)';
const SCHMAHMANN = 'Schmahmann 2003, Stroke 34:2264-2278 (vascular syndromes of the thalamus)';
const STATPEARLS = 'StatPearls: Neuroanatomy, Thalamus (NBK542184)';

interface ThalamicSpec {
  slug: string;
  name: string;
  synonyms: string[];
  fma: string;
  color: string;
  summary: string;
  function: string;
  bloodSupply: string;
  pathways: string;
  evidence: string;
}

/**
 * Twelve labels per side from the THOMAS atlas (Hirai-Jones / Morel nomenclature). THOMAS does not
 * separate VPM, VM, LP, LD, the reticular nucleus or the non-CM intralaminar nuclei, so neither does
 * this atlas. FMA has one ventral lateral nucleus, so VLa and VLp share its ID. FMA:62156 (MD) is
 * labelled "Medial nuclear group of thalamus"; "medial dorsal nucleus of thalamus" is a synonym, and
 * its subdivisions have separate IDs that THOMAS does not resolve.
 */
const SPECS: ThalamicSpec[] = [
  {
    slug: 'av', name: 'Anteroventral Nucleus', synonyms: ['AV', 'Anterior Thalamic Nucleus, Ventral Part'], fma: 'FMA:62143', color: '#e07a5f',
    summary: 'Largest of the anterior thalamic nuclei, forming the anterior tubercle between the limbs of the internal medullary lamina.',
    function: 'Limbic relay for episodic and spatial memory within the extended hippocampal system.',
    bloodSupply: 'Tuberothalamic (polar) artery from the posterior communicating artery.',
    pathways: 'Medial mammillary nucleus → mammillothalamic tract → AV → cingulate and retrosplenial cortex; direct subicular input via the fornix.',
    evidence: 'Tuberothalamic infarcts that involve AV or its mammillary input impair anterograde memory; the anterior nuclei are the stimulation target in the SANTE epilepsy trial.',
  },
  {
    slug: 'va', name: 'Ventral Anterior Nucleus', synonyms: ['VA', 'VA Thalamus'], fma: 'FMA:62184', color: '#81b29a',
    summary: 'Rostral pole of the ventral tier, traversed by the mammillothalamic tract.',
    function: 'Basal ganglia relay to premotor and prefrontal cortex; contributes to movement planning and selection.',
    bloodSupply: 'Tuberothalamic (polar) artery from the posterior communicating artery.',
    pathways: 'GABAergic GPi and SNr output → VA → premotor, supplementary motor and prefrontal cortex.',
    evidence: 'Receives nigral and pallidal terminals but little cerebellar input, which separates it from posterior VL in tracer studies.',
  },
  {
    slug: 'vla', name: 'Ventral Lateral Anterior Nucleus', synonyms: ['VLa', 'Ventralis Oralis Anterior', 'Voa'], fma: 'FMA:62186', color: '#f2cc8f',
    summary: 'Thin anterior division of the ventral lateral nucleus; the pallidal motor territory.',
    function: 'Relays sensorimotor basal ganglia output to supplementary and primary motor cortex.',
    bloodSupply: 'Overlap of tuberothalamic (rostral) and thalamogeniculate (inferolateral) arteries.',
    pathways: 'Sensorimotor GPi → ansa lenticularis and lenticular fasciculus → thalamic fasciculus → VLa → SMA and M1.',
    evidence: 'Pallidal and cerebellar terminals occupy largely separate VL divisions; naming differs between the Hassler (Voa/Vop) and Jones (VLa) schemes.',
  },
  {
    slug: 'vlp', name: 'Ventral Lateral Posterior Nucleus', synonyms: ['VLp', 'Ventralis Intermedius', 'VIM', 'Cerebellar Thalamus'], fma: 'FMA:62186', color: '#3d9a8b',
    summary: 'Large posterior division of the ventral lateral nucleus; the cerebellar motor territory, whose ventral part contains VIM.',
    function: 'Relays cerebellar timing and error signals to primary motor and premotor cortex.',
    bloodSupply: 'Thalamogeniculate (inferolateral) arteries from the P2 segment.',
    pathways: 'Contralateral dentate and interposed nuclei → superior cerebellar peduncle → VLp → M1 and lateral premotor cortex.',
    evidence: 'VIM is the established stimulation and lesioning target for essential tremor.',
  },
  {
    slug: 'vpl', name: 'Ventral Posterolateral Nucleus', synonyms: ['VPL', 'Ventralis Caudalis', 'Vc'], fma: 'FMA:62200', color: '#d1495b',
    summary: 'Somatosensory relay for the body in the posterior ventral tier, lateral to VPM.',
    function: 'Relays discriminative touch, proprioception, pain and temperature from the contralateral limbs and trunk with somatotopic order.',
    bloodSupply: 'Thalamogeniculate (inferolateral) arteries from the P2 segment.',
    pathways: 'Medial lemniscus and spinothalamic tract → VPL → areas 3a, 3b, 1 and 2 through the posterior limb of the internal capsule.',
    evidence: 'Lacunes here cause contralateral hemisensory loss and can lead to central post-stroke pain. THOMAS does not label VPM separately.',
  },
  {
    slug: 'pulvinar', name: 'Pulvinar', synonyms: ['Pulvinar Nucleus', 'Pul'], fma: 'FMA:62178', color: '#5f8fd4',
    summary: 'Largest thalamic nucleus, forming the posterior pole and overhanging the geniculate bodies and superior colliculus.',
    function: 'Higher-order association nucleus coordinating visual attention and cortico-cortical communication.',
    bloodSupply: 'Posterior choroidal arteries, with thalamogeniculate and paramedian contributions.',
    pathways: 'Reciprocal layer 5 and 6 loops with occipital, parietal, temporal and prefrontal association cortex; superior colliculus input to the inferior division.',
    evidence: 'Has medial, lateral, inferior and anterior (oral) divisions that this label merges. Lesions can cause contralateral neglect and visual attention deficits.',
  },
  {
    slug: 'lgn', name: 'Lateral Geniculate Nucleus', synonyms: ['LGN', 'Lateral Geniculate Body', 'LGB'], fma: 'FMA:62209', color: '#f4a261',
    summary: 'Six-layered visual relay on the ventrolateral surface of the posterior thalamus.',
    function: 'Relays retinotopic signals to V1: magnocellular layers 1-2 and parvocellular layers 3-6, with koniocellular cells between them.',
    bloodSupply: 'Dual supply: anterior choroidal artery (medial and lateral parts) and lateral posterior choroidal artery (hilum).',
    pathways: 'Contralateral eye → layers 1, 4, 6; ipsilateral eye → layers 2, 3, 5; LGN → optic radiation → layer 4C of V1.',
    evidence: 'The dual supply explains two field defects: a homonymous horizontal sectoranopia (lateral choroidal) and a quadruple sectoranopia (anterior choroidal).',
  },
  {
    slug: 'mgn', name: 'Medial Geniculate Nucleus', synonyms: ['MGN', 'Medial Geniculate Body', 'MGB'], fma: 'FMA:62211', color: '#9b72cf',
    summary: 'Auditory relay beneath the pulvinar, medial to the lateral geniculate nucleus.',
    function: 'Relays tonotopic auditory signals to primary auditory cortex (ventral division), with polysensory dorsal and medial divisions.',
    bloodSupply: 'Thalamogeniculate (inferolateral) arteries from the P2 segment.',
    pathways: 'Inferior colliculus → brachium of the inferior colliculus → MGN → acoustic radiation → Heschl gyrus.',
    evidence: 'One-sided damage rarely causes deafness because the ascending auditory pathway is bilateral above the cochlear nuclei.',
  },
  {
    slug: 'cm', name: 'Centromedian Nucleus', synonyms: ['CM', 'Centre Median', 'Centrum Medianum'], fma: 'FMA:62165', color: '#e9c46a',
    summary: 'Largest intralaminar nucleus, enclosed by the internal medullary lamina beside the parafascicular nucleus.',
    function: 'Drives the sensorimotor striatum and takes part in arousal and attentional reorienting.',
    bloodSupply: 'Paramedian (thalamoperforating) arteries from the P1 segment.',
    pathways: 'GPi, motor cortex and brainstem reticular formation → CM → putamen, with sparser cortical projections.',
    evidence: 'Paramedian infarcts depress arousal; a shared artery of Percheron can infarct both sides at once.',
  },
  {
    slug: 'md', name: 'Mediodorsal Nucleus', synonyms: ['MD', 'Dorsomedial Nucleus', 'Medial Dorsal Nucleus'], fma: 'FMA:62156', color: '#c06c84',
    summary: 'Large nucleus medial to the internal medullary lamina, bordering the third ventricle.',
    function: 'Higher-order partner of prefrontal cortex supporting working memory, cognitive flexibility and olfactory-limbic integration.',
    bloodSupply: 'Paramedian (thalamoperforating) arteries from the P1 segment, with medial posterior choroidal supply dorsally.',
    pathways: 'Amygdala, olfactory cortex, ventral pallidum and SNr → MD → orbitofrontal, medial and dorsolateral prefrontal cortex.',
    evidence: 'Paramedian infarcts and Korsakoff syndrome damage MD; its separate contribution to amnesia is debated because nearby tracts are often involved.',
  },
  {
    slug: 'habenula', name: 'Habenula', synonyms: ['Habenular Nuclei', 'Hb'], fma: 'FMA:62032', color: '#ef8354',
    summary: 'Small epithalamic nucleus at the posterior end of the stria medullaris, beside the pineal stalk. It is not part of the dorsal thalamus.',
    function: 'The lateral habenula signals negative reward prediction error and inhibits midbrain dopamine neurons.',
    bloodSupply: 'Medial posterior choroidal artery.',
    pathways: 'Septum, basal forebrain and pallidum → stria medullaris → habenula → fasciculus retroflexus → interpeduncular nucleus, RMTg and raphe.',
    evidence: 'About 40 mm³ in this atlas, so standard fMRI voxels mix it with neighbouring tissue. Medial and lateral parts are merged.',
  },
  {
    slug: 'mtt', name: 'Mammillothalamic Tract', synonyms: ['MTT', 'Bundle of Vicq d’Azyr'], fma: 'FMA:83849', color: '#e2e8f0',
    summary: 'Compact myelinated bundle ascending from the mammillary body through VA to the anterior nuclei.',
    function: 'Carries mammillary output to the anterior thalamus as one limb of the Papez circuit.',
    bloodSupply: 'Tuberothalamic (polar) artery from the posterior communicating artery.',
    pathways: 'Medial and lateral mammillary nuclei → mammillothalamic tract → anteroventral, anteromedial and anterodorsal nuclei.',
    evidence: 'Damage to this tract is among the best lesion predictors of amnesia after thalamic infarction. Only its intrathalamic part is labelled here.',
  },
];

export const THALAMIC_NUCLEI_STRUCTURES: AtlasStructure[] = SPECS.flatMap((s) =>
  (['left', 'right'] as const).map((hemisphere): AtlasStructure => {
    const id = `${hemisphere === 'left' ? 'L' : 'R'}_thal_${s.slug}`;
    return {
      id,
      meshNode: id,
      pack: 'deep_nuclei',
      layer: 'deep',
      system: 'thalamic_nuclei',
      hemisphere,
      name: `${s.name} (${hemisphere === 'left' ? 'Left' : 'Right'})`,
      synonyms: s.synonyms,
      ontologyId: s.fma,
      atlasColor: s.color,
      tissueColor: s.slug === 'mtt' ? '#ece2d6' : '#d4b4a8',
      summary: s.summary,
      function: s.function,
      bloodSupply: s.bloodSupply,
      pathways: s.pathways,
      clinicalCorrelates: s.evidence,
      references: [THOMAS, SCHMAHMANN, STATPEARLS],
      cameraFocus: focusMap[id] ?? { target: [0, 0, 0], position: [-1.15, 0.35, 1.15] },
    };
  }),
);

/** Tapping one of these answers a question about the whole thalamus on the same side. */
const DORSAL_THALAMUS_AND_GENICULATES = new Set(['av', 'va', 'vla', 'vlp', 'vpl', 'pulvinar', 'lgn', 'mgn', 'cm', 'md']);

export function isPartOf(childId: string, parentId: string): boolean {
  const child = /^([LR])_thal_(\w+)$/.exec(childId);
  return Boolean(child) && DORSAL_THALAMUS_AND_GENICULATES.has(child![2]) && parentId === `${child![1]}_deep_thalamus`;
}
