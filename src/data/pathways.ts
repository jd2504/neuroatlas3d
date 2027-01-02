export interface NeuralPathwayCircuit {
  id: string;
  name: string;
  summary: string;
  nodes: string[]; // ordered AtlasStructure IDs
}

/**
 * High-yield functional neural pathways & circuits enabling step-by-step
 * interactive 3D navigation inside the Structure Inspector.
 */
export const NEURAL_PATHWAYS: NeuralPathwayCircuit[] = [
  {
    id: 'corticospinal_left',
    name: 'Left Corticospinal (Pyramidal) Motor Tract',
    summary: 'Primary motor cortex → Corona radiata → Internal capsule → Crus cerebri → Pons → Medullary pyramid.',
    nodes: [
      'L_ctx_precentral',
      'L_wm_corticospinal',
      'L_wm_internal_capsule',
      'L_mb_peduncle',
      'M_bs_pons_ventral',
      'M_bs_medulla_pyramids',
    ],
  },
  {
    id: 'papez_left',
    name: 'Papez Episodic Memory Circuit',
    summary: 'Entorhinal → Hippocampus → Fornix → Mammillary bodies → Mammillothalamic tract → Anteroventral nucleus → Cingulate cortex.',
    nodes: [
      'L_ctx_entorhinal',
      'L_deep_hippocampus',
      'M_deep_fornix',
      'M_deep_mammillary',
      'L_thal_mtt',
      'L_thal_av',
      'L_ctx_posteriorcingulate',
      'L_ctx_parahippocampal',
    ],
  },
  {
    id: 'basal_ganglia_loop',
    name: 'Basal Ganglia Direct / Indirect Motor Loop',
    summary: 'Substantia Nigra → Caudate/Putamen → Globus Pallidus ↔ Subthalamic Nucleus → VLa Thalamus → Motor Cortex.',
    nodes: [
      'L_mb_substantia_nigra',
      'L_deep_caudate',
      'L_deep_putamen',
      'L_deep_pallidum',
      'M_deep_subthalamic',
      'L_thal_vla',
      'L_ctx_precentral',
    ],
  },
  {
    id: 'language_dorsal',
    name: 'Dominant Language Network (Wernicke ↔ Broca)',
    summary: 'Primary Auditory (Heschl) → Wernicke (STG) → Arcuate Fasciculus → Broca (Pars Opercularis/Triangularis).',
    nodes: [
      'L_ctx_transversetemporal',
      'L_ctx_superiortemporal',
      'L_wm_arcuate',
      'L_ctx_parsopercularis',
      'L_ctx_parstriangularis',
    ],
  },
  {
    id: 'visual_pathway_left',
    name: 'Left Visual Pathway (Chiasm → V1)',
    summary: 'Optic Nerve/Chiasm → LGN (Thalamus) → Optic Radiation & Meyer Loop → Pericalcarine V1.',
    nodes: [
      'M_cn2_optic',
      'L_thal_lgn',
      'L_wm_optic_radiation',
      'L_ctx_pericalcarine',
      'L_ctx_cuneus',
      'L_ctx_lingual',
    ],
  },
  {
    id: 'csf_circulation',
    name: 'Cerebrospinal Fluid (CSF) Circulation',
    summary: 'Lateral Ventricles → Foramina of Monro → 3rd Ventricle → Cerebral Aqueduct & 4th Ventricle → Superior Sagittal Sinus.',
    nodes: [
      'L_deep_lateral_ventricle',
      'R_deep_lateral_ventricle',
      'M_deep_third_ventricle',
      'M_deep_fourth_ventricle',
      'M_vasc_sup_sagittal_sinus',
    ],
  },
  {
    id: 'circle_of_willis',
    name: 'Circle of Willis Collateral Ring',
    summary: 'Vertebral → Basilar → PCA ↔ PComm ↔ ICA → ACA ↔ AComm & MCA.',
    nodes: [
      'M_vasc_vertebral',
      'M_vasc_basilar',
      'L_vasc_pca',
      'L_vasc_pcomm',
      'L_vasc_ica',
      'L_vasc_mca',
      'L_vasc_aca',
      'M_vasc_acomm',
    ],
  },
];

export function getPathwaysForStructure(structureId: string): NeuralPathwayCircuit[] {
  return NEURAL_PATHWAYS.filter((p) => p.nodes.includes(structureId));
}
