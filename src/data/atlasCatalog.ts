import type { AtlasStructure } from '../types/anatomy';

/**
 * Phase 0 representative catalog (30 structures across all 5 modular GLB packs)
 * proving the full 150+ Clinical-Student Standard schema.
 *
 * Coordinate space: MNI152_RAS_NORMALIZED (1 unit ≈ 100 mm)
 * +X = Right, +Y = Superior, +Z = Anterior
 */
export const ATLAS_STRUCTURES: AtlasStructure[] = [
  // =========================================================================
  // PACK 1: CORTEX (Left & Right Hemispheres)
  // =========================================================================
  {
    id: 'L_cortex_frontal',
    meshNode: 'L_cortex_frontal',
    pack: 'cortex',
    name: 'Frontal Lobe (Left)',
    synonyms: ['Left Frontal Lobe', 'Lobus frontalis sinister', 'Prefrontal Cortex'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'left',
    ontologyId: 'FMA:72969',
    atlasColor: '#569cd6',
    tissueColor: '#d9b5a6',
    summary:
      'Anterior-most cerebral lobe housing executive planning, voluntary motor control, and expressive speech (dominant hemisphere).',
    function:
      'Executive decision-making, working memory, social inhibition (prefrontal cortex), voluntary contralateral movement (primary motor cortex), and speech production (Broca area).',
    bloodSupply:
      'Anterior cerebral artery (medial & superior convexity) and superior division of the middle cerebral artery (lateral convexity).',
    pathways:
      'Corticospinal tract, frontopontine fibers, frontostriatal loops, and arcuate fasciculus to Wernicke area.',
    clinicalCorrelates:
      'Lesions cause disinhibition, apathy, contralateral hemiparesis, or Broca (expressive/non-fluent) aphasia when the dominant inferior frontal gyrus is affected.',
    vignettePrompt:
      'A 64-year-old right-handed patient presents with halting, telegraphic speech, preserved comprehension, and right arm weakness after a superior-division MCA stroke. Tap the affected lobe.',
    cameraFocus: { target: [-0.34, 0.24, 0.42], position: [-1.45, 0.65, 1.55] },
  },
  {
    id: 'R_cortex_frontal',
    meshNode: 'R_cortex_frontal',
    pack: 'cortex',
    name: 'Frontal Lobe (Right)',
    synonyms: ['Right Frontal Lobe', 'Lobus frontalis dexter'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'right',
    ontologyId: 'FMA:72968',
    atlasColor: '#4c8fc9',
    tissueColor: '#d9b5a6',
    summary:
      'Right anterior cerebral lobe governing left-sided motor execution, emotional prosody, and executive attention.',
    function:
      'Voluntary motor output to the left body, motor prosody of speech, sustained spatial attention, and behavioral self-regulation.',
    bloodSupply: 'Right ACA (medial surface) and superior division of right MCA (lateral surface).',
    pathways: 'Right corticospinal tract, callosal interhemispheric fibers, and prefrontal-thalamic loops.',
    clinicalCorrelates:
      'Damage produces left-sided weakness, impaired emotional inflection (expressive aprosodia), and frontal release signs.',
    cameraFocus: { target: [0.34, 0.24, 0.42], position: [1.45, 0.65, 1.55] },
  },
  {
    id: 'L_cortex_parietal',
    meshNode: 'L_cortex_parietal',
    pack: 'cortex',
    name: 'Parietal Lobe (Left)',
    synonyms: ['Left Parietal Lobe', 'Lobus parietalis sinister', 'Somatosensory Cortex'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'left',
    ontologyId: 'FMA:72971',
    atlasColor: '#4ea898',
    tissueColor: '#d4b0a1',
    summary:
      'Superior-posterior lobe integrating somatosensory input, calculation, reading, and praxis in the dominant hemisphere.',
    function:
      'Primary tactile and proprioceptive processing (postcentral gyrus), multimodal integration, arithmetic, and left-right orientation (angular gyrus).',
    bloodSupply: 'Middle cerebral artery (lateral convexity) and anterior cerebral artery (medial paracentral lobule).',
    pathways: 'Thalamocortical somatosensory projections (VPL/VPM), superior longitudinal fasciculus, and dorsal optic radiation.',
    clinicalCorrelates:
      'Dominant angular gyrus injury produces Gerstmann syndrome (agraphia, acalculia, finger agnosia, left-right disorientation) and contralateral hemisensory loss.',
    vignettePrompt:
      'A patient can no longer write, perform simple arithmetic, name individual fingers, or distinguish left from right following a dominant-hemisphere infarct. Locate the injured lobe.',
    cameraFocus: { target: [-0.36, 0.42, -0.22], position: [-1.55, 1.05, -0.65] },
  },
  {
    id: 'R_cortex_parietal',
    meshNode: 'R_cortex_parietal',
    pack: 'cortex',
    name: 'Parietal Lobe (Right)',
    synonyms: ['Right Parietal Lobe', 'Lobus parietalis dexter'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'right',
    ontologyId: 'FMA:72970',
    atlasColor: '#439a8a',
    tissueColor: '#d4b0a1',
    summary:
      'Non-dominant parietal cortex critical for bilateral visuospatial attention and body-schema awareness.',
    function:
      'Spatial orientation, left-sided tactile/proprioceptive processing, and attentional mapping of both visual hemifields.',
    bloodSupply: 'Right MCA (lateral aspect) and right ACA (medial aspect).',
    pathways: 'VPL/VPM thalamocortical radiations and frontoparietal attention networks.',
    clinicalCorrelates:
      'Classic site of contralateral hemispatial neglect (ignoring the left visual world and left half of the body) and anosognosia.',
    vignettePrompt:
      'A stroke patient shaves only the right side of their face, eats only from the right half of their plate, and denies any left-sided deficit. Locate the responsible lobe.',
    cameraFocus: { target: [0.36, 0.42, -0.22], position: [1.55, 1.05, -0.65] },
  },
  {
    id: 'L_cortex_temporal',
    meshNode: 'L_cortex_temporal',
    pack: 'cortex',
    name: 'Temporal Lobe (Left)',
    synonyms: ['Left Temporal Lobe', 'Lobus temporalis sinister', 'Wernicke Area'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'left',
    ontologyId: 'FMA:72973',
    atlasColor: '#d49a4a',
    tissueColor: '#d2ad9e',
    summary:
      'Inferior-lateral cerebral lobe governing auditory processing, spoken language comprehension, and semantic memory.',
    function:
      'Primary auditory cortex (Heschl gyrus), language comprehension (Wernicke area in posterior superior temporal gyrus), and object recognition.',
    bloodSupply: 'Inferior division of the left MCA (lateral surface) and left PCA (inferior/medial temporal surface).',
    pathways: 'Auditory radiation from MGN, Meyer loop of optic radiation, and arcuate fasciculus.',
    clinicalCorrelates:
      'Posterior superior lesions cause Wernicke (fluent, nonsensical) aphasia; Meyer loop injury causes contralateral superior quadrantanopia ("pie in the sky").',
    vignettePrompt:
      'A 71-year-old speaks fluently in well-articulated sentences filled with neologisms but cannot follow simple spoken commands. Locate the damaged lobe.',
    cameraFocus: { target: [-0.52, -0.04, 0.04], position: [-1.75, 0.05, 0.25] },
  },
  {
    id: 'R_cortex_temporal',
    meshNode: 'R_cortex_temporal',
    pack: 'cortex',
    name: 'Temporal Lobe (Right)',
    synonyms: ['Right Temporal Lobe', 'Lobus temporalis dexter'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'right',
    ontologyId: 'FMA:72972',
    atlasColor: '#c78d3e',
    tissueColor: '#d2ad9e',
    summary:
      'Right lateral temporal cortex involved in auditory processing, music perception, and facial recognition.',
    function:
      'Auditory perception, musical pitch/timbre recognition, non-verbal visual memory, and fusiform face processing.',
    bloodSupply: 'Inferior division of right MCA and inferior temporal branches of right PCA.',
    pathways: 'Right MGN auditory radiation, right Meyer loop, and ventral visual stream.',
    clinicalCorrelates:
      'Lesions can cause prosopagnosia (inability to recognize familiar faces), amusia, or left superior quadrantanopia.',
    cameraFocus: { target: [0.52, -0.04, 0.04], position: [1.75, 0.05, 0.25] },
  },
  {
    id: 'L_cortex_occipital',
    meshNode: 'L_cortex_occipital',
    pack: 'cortex',
    name: 'Occipital Lobe (Left)',
    synonyms: ['Left Occipital Lobe', 'Lobus occipitalis sinister', 'Visual Cortex'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'left',
    ontologyId: 'FMA:72975',
    atlasColor: '#5c85b8',
    tissueColor: '#cfa99a',
    summary:
      'Posterior cerebral pole housing primary visual cortex (V1, calcarine sulcus) for the right visual hemifield.',
    function:
      'Primary visual perception, retinotopic mapping of the contralateral (right) visual field, and early color/motion extraction.',
    bloodSupply: 'Left posterior cerebral artery (with dual MCA collateral perfusion at the macular pole).',
    pathways: 'Optic radiation (geniculocalcarine tract) from the left lateral geniculate nucleus.',
    clinicalCorrelates:
      'PCA occlusion produces right homonymous hemianopia with macular sparing; splenium + left occipital injury causes alexia without agraphia.',
    vignettePrompt:
      'A patient develops sudden loss of vision in the right visual field of both eyes while central macular acuity remains intact. Locate the infarcted lobe.',
    cameraFocus: { target: [-0.24, 0.06, -0.68], position: [-0.95, 0.35, -1.85] },
  },
  {
    id: 'R_cortex_occipital',
    meshNode: 'R_cortex_occipital',
    pack: 'cortex',
    name: 'Occipital Lobe (Right)',
    synonyms: ['Right Occipital Lobe', 'Lobus occipitalis dexter'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'right',
    ontologyId: 'FMA:72974',
    atlasColor: '#5078a8',
    tissueColor: '#cfa99a',
    summary:
      'Right posterior cerebral lobe processing visual input from the left visual hemifield.',
    function: 'Primary and associative visual processing of the contralateral (left) visual field.',
    bloodSupply: 'Right posterior cerebral artery (calcarine branch) with MCA macular collaterals.',
    pathways: 'Right geniculocalcarine optic radiation and dorsal/ventral visual association streams.',
    clinicalCorrelates:
      'Right PCA stroke yields left homonymous hemianopia with macular sparing; bilateral occipital ischemia causes cortical blindness (Anton syndrome).',
    cameraFocus: { target: [0.24, 0.06, -0.68], position: [0.95, 0.35, -1.85] },
  },
  {
    id: 'L_cortex_insula',
    meshNode: 'L_cortex_insula',
    pack: 'cortex',
    name: 'Insular Cortex (Left)',
    synonyms: ['Left Insula', 'Island of Reil', 'Insular Lobe'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'left',
    ontologyId: 'FMA:72977',
    atlasColor: '#3d9970',
    tissueColor: '#cca394',
    summary:
      'Deeply folded cortical lobe buried beneath the Sylvian fissure, integrating interoception, taste, and autonomic tone.',
    function: 'Primary gustatory cortex, visceral pain & interoception, emotional salience, and speech articulation.',
    bloodSupply: 'M2 (insular) segments of the left middle cerebral artery.',
    pathways: 'Reciprocal links with amygdala, anterior cingulate, thalamus (VPMpc), and autonomic brainstem centers.',
    clinicalCorrelates:
      'Early CT sign of acute MCA stroke ("insular ribbon sign"); lesions can alter taste, pain awareness, or cardiac autonomic rhythm.',
    cameraFocus: { target: [-0.36, 0.04, 0.12], position: [-1.25, 0.15, 0.45] },
  },
  {
    id: 'R_cortex_insula',
    meshNode: 'R_cortex_insula',
    pack: 'cortex',
    name: 'Insular Cortex (Right)',
    synonyms: ['Right Insula', 'Right Island of Reil'],
    layer: 'cortical',
    system: 'cortex_lobe',
    hemisphere: 'right',
    ontologyId: 'FMA:72976',
    atlasColor: '#368a64',
    tissueColor: '#cca394',
    summary:
      'Deep cortical region inside the right lateral sulcus mediating sympathetic autonomic regulation and bodily awareness.',
    function: 'Interoceptive awareness, sympathetic cardiovascular control, taste perception, and empathy.',
    bloodSupply: 'M2 (insular) branches of the right MCA.',
    pathways: 'Connections to right amygdala, hypothalamus, nucleus tractus solitarius, and anterior cingulate.',
    clinicalCorrelates:
      'Right insular stroke carries elevated risk of sympathetic surge, arrhythmias, and neurogenic myocardial injury.',
    cameraFocus: { target: [0.36, 0.04, 0.12], position: [1.25, 0.15, 0.45] },
  },

  // =========================================================================
  // PACK 2: MIDBRAIN, BRAINSTEM, CEREBELLUM & CRANIAL NERVES
  // =========================================================================
  {
    id: 'M_midbrain_tegmentum',
    meshNode: 'M_midbrain_tegmentum',
    pack: 'midbrain_brainstem',
    name: 'Midbrain (Mesencephalon)',
    synonyms: ['Mesencephalon', 'Cerebral Peduncles', 'Midbrain Tegmentum'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:61993',
    atlasColor: '#2ea8a8',
    tissueColor: '#dfccb9',
    summary:
      'Rostral-most brainstem segment connecting diencephalon to pons; houses cerebral peduncles, red nuclei, and CN III/IV nuclei.',
    function:
      'Conduit for descending corticospinal/corticobulbar fibers (crus cerebri), oculomotor control (CN III & IV), and arousal (reticular formation).',
    bloodSupply: 'Paramedian and circumferential branches of the posterior cerebral and superior cerebellar arteries.',
    pathways: 'Corticospinal tract, medial lemniscus, spinothalamic tract, and superior cerebellar peduncle decussation.',
    clinicalCorrelates:
      'Weber syndrome (ventral midbrain stroke): ipsilateral CN III palsy ("down and out" eye + ptosis) with contralateral hemiparesis.',
    vignettePrompt:
      'A patient presents with left eye ptosis, a dilated pupil deviated down-and-out, and right-sided hemiparesis (Weber syndrome). Tap the affected brainstem segment.',
    cameraFocus: { target: [0, -0.18, -0.11], position: [0.65, -0.05, 0.95] },
  },
  {
    id: 'M_midbrain_tectum',
    meshNode: 'M_midbrain_tectum',
    pack: 'midbrain_brainstem',
    name: 'Midbrain Tectum (Quadrigeminal Plate)',
    synonyms: ['Corpora Quadrigemina', 'Superior and Inferior Colliculi', 'Tectal Plate'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:62396',
    atlasColor: '#22b8cf',
    tissueColor: '#dcc7b4',
    summary:
      'Dorsal roof of the midbrain composed of paired superior (visual orienting) and inferior (auditory relay) colliculi.',
    function:
      'Superior colliculi coordinate conjugate vertical gaze and visual saccades; inferior colliculi serve as mandatory brainstem auditory relays.',
    bloodSupply: 'Quadrigeminal artery (branch of PCA) and superior cerebellar artery.',
    pathways: 'Retinotectal fibers, lateral lemniscus to MGN, and tectospinal orienting tract.',
    clinicalCorrelates:
      'Compression by a pineal mass causes Parinaud (dorsal midbrain) syndrome: upward gaze palsy, light-near dissociation, and convergence-retraction nystagmus.',
    vignettePrompt:
      'An adolescent with a pineal region tumor develops paralysis of upward gaze and pupils that accommodate but fail to react to light (Parinaud syndrome). Locate the compressed structure.',
    cameraFocus: { target: [0, -0.15, -0.21], position: [0.52, -0.04, -1.05] },
  },
  {
    id: 'M_midbrain_substantia_nigra',
    meshNode: 'M_midbrain_substantia_nigra',
    pack: 'midbrain_brainstem',
    name: 'Substantia Nigra (Bilateral)',
    synonyms: ['Substantia Nigra Pars Compacta', 'SNc', 'Nigrostriatal Nucleus'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:62403',
    atlasColor: '#3f5166',
    tissueColor: '#4c4648',
    summary:
      'Neuromelanin-pigmented dopaminergic nucleus positioned between the crus cerebri and midbrain tegmentum.',
    function:
      'Modulates direct (D1) and indirect (D2) basal ganglia pathways to facilitate smooth initiation and scaling of movement.',
    bloodSupply: 'Paramedian perforating branches of the posterior cerebral artery.',
    pathways: 'Nigrostriatal dopaminergic projection to caudate and putamen; GABAergic output from pars reticulata to thalamus.',
    clinicalCorrelates:
      'Degeneration of dopaminergic pars compacta neurons causes Parkinson disease (bradykinesia, cogwheel rigidity, resting pill-rolling tremor).',
    vignettePrompt:
      'A 68-year-old develops asymmetric pill-rolling resting tremor, shuffling gait, cogwheel rigidity, and micrographia. Locate the degenerating midbrain nucleus.',
    cameraFocus: { target: [0, -0.18, -0.08], position: [0.55, -0.05, 0.82] },
  },
  {
    id: 'M_brainstem_pons',
    meshNode: 'M_brainstem_pons',
    pack: 'midbrain_brainstem',
    name: 'Pons',
    synonyms: ['Pons Varolii', 'Ventral Pons'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:67943',
    atlasColor: '#3b8c9e',
    tissueColor: '#e2d2c0',
    summary:
      'Bulging middle brainstem relay linking cerebral cortex to cerebellum via transverse pontocerebellar fibers and housing CN V–VIII nuclei.',
    function:
      'Corticopontocerebellar motor coordination, horizontal gaze center (PPRF), respiratory rhythm modulation, and facial/trigeminal/vestibulocochlear nuclei.',
    bloodSupply: 'Pontine perforating branches of the basilar artery and anterior inferior cerebellar artery (AICA).',
    pathways: 'Corticospinal fibers, middle cerebellar peduncle, medial lemniscus, and medial longitudinal fasciculus (MLF).',
    clinicalCorrelates:
      'Basilar occlusion causes Locked-in syndrome (quadriplegia + aphonia with preserved consciousness and vertical eye movement); rapid Na+ correction risks osmotic demyelination.',
    vignettePrompt:
      'After overly rapid correction of severe hyponatremia, a patient becomes quadriplegic and unable to speak, communicating only via vertical eye movements. Locate the injured structure.',
    cameraFocus: { target: [0, -0.34, -0.12], position: [0.75, -0.30, 1.05] },
  },
  {
    id: 'M_brainstem_medulla',
    meshNode: 'M_brainstem_medulla',
    pack: 'midbrain_brainstem',
    name: 'Medulla Oblongata',
    synonyms: ['Medulla', 'Myelencephalon', 'Bulbar Brainstem'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:62004',
    atlasColor: '#31768c',
    tissueColor: '#e0cfbd',
    summary:
      'Inferior brainstem continuous with the spinal cord; governs vital autonomic cardiovascular and respiratory centers plus CN IX–XII.',
    function:
      'Heart rate, blood pressure, breathing rhythm, swallowing/gag reflex, and pyramidal decussation of corticospinal tracts.',
    bloodSupply: 'Anterior spinal artery (medial medulla) and posterior inferior cerebellar artery — PICA (lateral medulla).',
    pathways: 'Pyramids (corticospinal decussation), dorsal column–medial lemniscus, spinothalamic tract, and descending sympathetics.',
    clinicalCorrelates:
      'PICA occlusion produces Wallenberg (lateral medullary) syndrome: dysphagia, hoarseness, ipsilateral Horner syndrome, and crossed pain/temperature loss.',
    vignettePrompt:
      'A patient presents with sudden vertigo, hoarseness, dysphagia, ipsilateral ptosis/miosis, and loss of pain/temperature on the ipsilateral face and contralateral body. Tap the injured brainstem region.',
    cameraFocus: { target: [0, -0.54, -0.17], position: [0.72, -0.50, 0.98] },
  },
  {
    id: 'M_cerebellum',
    meshNode: 'M_cerebellum',
    pack: 'midbrain_brainstem',
    name: 'Cerebellum',
    synonyms: ['Cerebellar Hemispheres and Vermis', 'Little Brain'],
    layer: 'midbrain',
    system: 'brainstem_cerebellum',
    hemisphere: 'midline',
    ontologyId: 'FMA:67944',
    atlasColor: '#d98a5f',
    tissueColor: '#d7b2a2',
    summary:
      'Posterior fossa structure with tightly folded folia that calibrates motor timing, balance, posture, and motor learning.',
    function:
      'Real-time error correction of voluntary movement, gait stability (vermis), limb coordination (hemispheres), and vestibulo-ocular balance.',
    bloodSupply: 'Superior cerebellar artery (SCA), AICA, and PICA.',
    pathways: 'Inferior (olivocerebellar/spinocerebellar), middle (pontocerebellar), and superior (dentatorubrothalamic) peduncles.',
    clinicalCorrelates:
      'Hemispheric lesions cause ipsilateral dysmetria, intention tremor, and dysdiadochokinesia; midline vermis damage causes truncal ataxia.',
    vignettePrompt:
      'A patient exhibits a wide-based gait, past-pointing on finger-to-nose testing, and coarse tremor that worsens as the hand nears the target. Locate the affected structure.',
    cameraFocus: { target: [0, -0.36, -0.44], position: [0.85, -0.32, -1.45] },
  },
  {
    id: 'M_cranial_nerves_oculomotor',
    meshNode: 'M_cranial_nerves_oculomotor',
    pack: 'midbrain_brainstem',
    name: 'Oculomotor Nerves (CN III)',
    synonyms: ['CN III', 'Cranial Nerve 3', 'Nervus oculomotorius'],
    layer: 'midbrain',
    system: 'cranial_nerves',
    hemisphere: 'midline',
    ontologyId: 'FMA:50864',
    atlasColor: '#e6c24c',
    tissueColor: '#ece1b8',
    summary:
      'Paired cranial nerves emerging from the interpeduncular fossa of the midbrain, innervating most extraocular muscles and pupillary constriction.',
    function:
      'Elevates upper eyelid (levator palpebrae), moves eye superiorly/inferiorly/medially, and carries parasympathetic fibers (Edinger-Westphal) for pupillary constriction.',
    bloodSupply: 'Vasa nervorum from posterior cerebral and posterior communicating artery branches.',
    pathways: 'Exits interpeduncular fossa between PCA and SCA, traverses cavernous sinus lateral wall to superior orbital fissure.',
    clinicalCorrelates:
      'PComm aneurysm or uncal herniation compresses superficial parasympathetic fibers first, causing a "blown" dilated pupil before extraocular palsy.',
    vignettePrompt:
      'A patient with a thunderclap headache rapidly develops a fixed, dilated pupil and ptosis due to a posterior communicating artery aneurysm compressing an adjacent nerve. Tap the nerve.',
    cameraFocus: { target: [0, -0.18, 0.02], position: [0.42, -0.12, 0.85] },
  },

  // =========================================================================
  // PACK 3: DEEP / SUBCORTICAL STRUCTURES (Diencephalon, Basal Ganglia, Limbic, Ventricles)
  // =========================================================================
  {
    id: 'L_deep_thalamus',
    meshNode: 'L_deep_thalamus',
    pack: 'deep_nuclei',
    name: 'Thalamus (Left)',
    synonyms: ['Left Thalamus', 'Dorsal Thalamus', 'Diencephalic Relay'],
    layer: 'deep',
    system: 'diencephalon',
    hemisphere: 'left',
    ontologyId: 'FMA:62007',
    atlasColor: '#e07a5f',
    tissueColor: '#d4b4a8',
    summary:
      'Egg-shaped paired diencephalic relay hub gating nearly all sensory (except olfaction), motor, and limbic signals to cortex.',
    function:
      'Sensory relay (VPL/VPM, LGN, MGN), motor feedback (VA/VL from basal ganglia and cerebellum), and arousal/cognition (MD, pulvinar, intralaminar nuclei).',
    bloodSupply: 'Thalamoperforating and thalamogeniculate branches of the posterior cerebral artery and PComm.',
    pathways: 'Reciprocal thalamocortical and corticothalamic radiations through the internal capsule.',
    clinicalCorrelates:
      'VPL/VPM lacunar stroke causes pure contralateral hemisensory loss and delayed Dejerine-Roussy (central post-stroke neuropathic pain) syndrome.',
    vignettePrompt:
      'Weeks after a lacunar infarct causing pure right-sided numbness, a patient develops excruciating burning pain on light touch across the entire right body. Tap the affected deep structure.',
    cameraFocus: { target: [-0.11, 0.02, -0.06], position: [-0.92, 0.25, 0.72] },
  },
  {
    id: 'R_deep_thalamus',
    meshNode: 'R_deep_thalamus',
    pack: 'deep_nuclei',
    name: 'Thalamus (Right)',
    synonyms: ['Right Thalamus'],
    layer: 'deep',
    system: 'diencephalon',
    hemisphere: 'right',
    ontologyId: 'FMA:62006',
    atlasColor: '#d46f55',
    tissueColor: '#d4b4a8',
    summary:
      'Right diencephalic relay nucleus projecting sensory, motor, and attentional pathways to the right cerebral hemisphere.',
    function: 'Relays left-body somatosensory, visual, auditory, and cerebellar/basal ganglia signals to right cortex.',
    bloodSupply: 'Right PCA thalamogeniculate/thalamoperforating arteries and right PComm.',
    pathways: 'Right thalamocortical radiations and Papez circuit (anterior thalamic nucleus).',
    clinicalCorrelates: 'Right thalamic infarction causes left pure sensory loss and occasional thalamic hemineglect.',
    cameraFocus: { target: [0.11, 0.02, -0.06], position: [0.92, 0.25, 0.72] },
  },
  {
    id: 'M_deep_hypothalamus_pituitary',
    meshNode: 'M_deep_hypothalamus_pituitary',
    pack: 'deep_nuclei',
    name: 'Hypothalamus & Pituitary Gland',
    synonyms: ['Hypothalamus', 'Pituitary', 'Hypophysis', 'Neuroendocrine Axis'],
    layer: 'deep',
    system: 'diencephalon',
    hemisphere: 'midline',
    ontologyId: 'FMA:62008',
    atlasColor: '#f29e4c',
    tissueColor: '#deb89f',
    summary:
      'Ventral diencephalic master regulator of homeostasis, circadian rhythm, autonomic drive, and pituitary endocrine secretion.',
    function:
      'Thermoregulation, hunger/satiety, thirst/ADH release (supraoptic/paraventricular nuclei), circadian clock (SCN), and anterior pituitary hormone axis.',
    bloodSupply: 'Superior and inferior hypophyseal arteries (ICA) and perforators from Circle of Willis.',
    pathways: 'Hypothalamohypophyseal tract, medial forebrain bundle, mammillothalamic tract, and dorsal longitudinal fasciculus.',
    clinicalCorrelates:
      'Pituitary macroadenomas compress the optic chiasm causing bitemporal hemianopia; hypothalamic injury disrupts temperature, sleep, or ADH (diabetes insipidus).',
    vignettePrompt:
      'A patient presents with bitemporal hemianopia, galactorrhea, and central diabetes insipidus due to an expanding sellar/suprasellar mass. Locate the affected region.',
    cameraFocus: { target: [0, -0.10, 0.07], position: [0.65, -0.04, 0.92] },
  },
  {
    id: 'L_deep_hippocampus',
    meshNode: 'L_deep_hippocampus',
    pack: 'deep_nuclei',
    name: 'Hippocampus (Left)',
    synonyms: ['Left Hippocampus', 'Hippocampal Formation', 'Cornu Ammonis'],
    layer: 'deep',
    system: 'limbic',
    hemisphere: 'left',
    ontologyId: 'FMA:275020',
    atlasColor: '#4db87a',
    tissueColor: '#cbb09e',
    summary:
      'Seahorse-shaped medial temporal limbic arch essential for consolidating new verbal and episodic memories.',
    function:
      'Declarative memory consolidation (converting short-term experience into long-term cortical memory) and cognitive spatial mapping.',
    bloodSupply: 'Anterior choroidal artery (ICA) and hippocampal branches of the posterior cerebral artery.',
    pathways: 'Entorhinal cortex → Dentate gyrus → CA3 → CA1 → Subiculum → Fornix → Mammillary bodies (Papez circuit).',
    clinicalCorrelates:
      'CA1 pyramidal neurons are highly vulnerable to hypoxia; earliest site of atrophy in Alzheimer disease; common focus in mesial temporal lobe epilepsy.',
    vignettePrompt:
      'Following cardiac arrest with prolonged hypoxia, a patient cannot form any new episodic memories despite intact childhood recall and procedural skill learning. Tap the vulnerable limbic structure.',
    cameraFocus: { target: [-0.24, -0.10, -0.07], position: [-0.95, -0.02, 0.72] },
  },
  {
    id: 'R_deep_hippocampus',
    meshNode: 'R_deep_hippocampus',
    pack: 'deep_nuclei',
    name: 'Hippocampus (Right)',
    synonyms: ['Right Hippocampus'],
    layer: 'deep',
    system: 'limbic',
    hemisphere: 'right',
    ontologyId: 'FMA:275019',
    atlasColor: '#42a86d',
    tissueColor: '#cbb09e',
    summary:
      'Right medial temporal hippocampal arch specialized in visuospatial navigation and non-verbal episodic memory.',
    function: 'Spatial memory mapping, landmark navigation, and consolidation of visual/contextual episodes.',
    bloodSupply: 'Right anterior choroidal artery and right PCA branches.',
    pathways: 'Right Papez circuit via fornix to mammillary bodies and anterior thalamus.',
    clinicalCorrelates:
      'Bilateral hippocampal resection (classic patient H.M.) causes profound anterograde amnesia while sparing procedural memory.',
    cameraFocus: { target: [0.24, -0.10, -0.07], position: [0.95, -0.02, 0.72] },
  },
  {
    id: 'L_deep_amygdala',
    meshNode: 'L_deep_amygdala',
    pack: 'deep_nuclei',
    name: 'Amygdala (Left)',
    synonyms: ['Left Amygdala', 'Amygdaloid Complex'],
    layer: 'deep',
    system: 'limbic',
    hemisphere: 'left',
    ontologyId: 'FMA:61842',
    atlasColor: '#e86f51',
    tissueColor: '#c9a697',
    summary:
      'Almond-shaped limbic nucleus situated immediately anterior to the hippocampal head; orchestrates fear, threat salience, and emotional memory.',
    function:
      'Fear conditioning, rapid emotional appraisal of facial expressions, autonomic fight-or-flight activation, and emotional tagging of memories.',
    bloodSupply: 'Anterior choroidal artery and temporal branches of the MCA.',
    pathways: 'Stria terminalis and ventral amygdalofugal pathway to hypothalamus, PAG, and orbitofrontal cortex.',
    clinicalCorrelates:
      'Bilateral damage (e.g., HSV-1 encephalitis) produces Klüver-Bucy syndrome: hyperorality, placidity, hypersexuality, and visual agnosia.',
    vignettePrompt:
      'After bilateral medial temporal injury from HSV-1 encephalitis, a patient loses normal fear responses and exhibits hyperorality and placidity (Klüver-Bucy syndrome). Tap the affected nucleus.',
    cameraFocus: { target: [-0.22, -0.13, 0.09], position: [-0.85, -0.06, 0.85] },
  },
  {
    id: 'R_deep_amygdala',
    meshNode: 'R_deep_amygdala',
    pack: 'deep_nuclei',
    name: 'Amygdala (Right)',
    synonyms: ['Right Amygdala'],
    layer: 'deep',
    system: 'limbic',
    hemisphere: 'right',
    ontologyId: 'FMA:61841',
    atlasColor: '#db6346',
    tissueColor: '#c9a697',
    summary:
      'Right medial temporal almond-shaped nucleus driving rapid emotional reactivity and autonomic fear responses.',
    function: 'Emotional salience detection, threat conditioning, and sympathetic stress activation.',
    bloodSupply: 'Right anterior choroidal artery.',
    pathways: 'Stria terminalis and ventral amygdalofugal projections to hypothalamus and brainstem.',
    clinicalCorrelates: 'Hyperactivity is linked to PTSD and anxiety disorders; bilateral lesions yield Klüver-Bucy syndrome.',
    cameraFocus: { target: [0.22, -0.13, 0.09], position: [0.85, -0.06, 0.85] },
  },
  {
    id: 'L_deep_caudate',
    meshNode: 'L_deep_caudate',
    pack: 'deep_nuclei',
    name: 'Caudate Nucleus (Left)',
    synonyms: ['Left Caudate', 'Dorsal Striatum'],
    layer: 'deep',
    system: 'basal_ganglia',
    hemisphere: 'left',
    ontologyId: 'FMA:61834',
    atlasColor: '#5ba4cf',
    tissueColor: '#c8b3a8',
    summary:
      'C-shaped basal ganglia nucleus sweeping along the lateral wall of the lateral ventricle, pairing with the putamen to form the striatum.',
    function:
      'Goal-directed motor planning, cognitive flexibility, procedural habit learning, and oculomotor control.',
    bloodSupply: 'Recurrent artery of Heubner (ACA) for the head; lateral lenticulostriate arteries (MCA) for the body.',
    pathways: 'Receives corticostriatal glutamate and nigrostriatal dopamine; projects to globus pallidus and SNr.',
    clinicalCorrelates:
      'Profound atrophy of the caudate head is the hallmark neuroimaging finding in Huntington disease ("boxcar" enlargement of frontal ventricular horns), causing chorea.',
    vignettePrompt:
      'MRI of a 42-year-old with progressive choreiform movements, irritability, and a family history of CAG trinucleotide expansion shows "boxcar" dilation of the frontal horns due to atrophy of which nucleus?',
    cameraFocus: { target: [-0.15, 0.14, 0.12], position: [-0.95, 0.42, 0.92] },
  },
  {
    id: 'L_deep_lentiform',
    meshNode: 'L_deep_lentiform',
    pack: 'deep_nuclei',
    name: 'Putamen & Globus Pallidus (Left)',
    synonyms: ['Lentiform Nucleus', 'Left Putamen', 'Globus Pallidus', 'Lenticular Nucleus'],
    layer: 'deep',
    system: 'basal_ganglia',
    hemisphere: 'left',
    ontologyId: 'FMA:61836',
    atlasColor: '#4895b8',
    tissueColor: '#c4aea3',
    summary:
      'Wedge-shaped lateral basal ganglia complex (outer putamen + inner globus pallidus) positioned lateral to the internal capsule.',
    function:
      'Putamen executes motor striatum input; globus pallidus internus (GPi) provides tonic inhibitory output gating thalamic motor drive.',
    bloodSupply: 'Lateral lenticulostriate arteries (from M1 segment of the MCA).',
    pathways: 'Direct (striatum → GPi → thalamus) and indirect (striatum → GPe → STN → GPi → thalamus) motor loops.',
    clinicalCorrelates:
      'Most common site of hypertensive intracerebral hemorrhage (Charcot-Bouchard microaneurysms of lenticulostriate vessels); Wilson disease copper deposition affects the lentiform nucleus.',
    vignettePrompt:
      'A patient with longstanding uncontrolled hypertension collapses with sudden right hemiplegia; CT reveals a deep hemorrhage from ruptured lateral lenticulostriate arteries. Tap the classic hemorrhage site.',
    cameraFocus: { target: [-0.25, 0.03, 0.05], position: [-1.05, 0.18, 0.72] },
  },
  {
    id: 'M_deep_ventricles',
    meshNode: 'M_deep_ventricles',
    pack: 'deep_nuclei',
    name: 'Ventricular System',
    synonyms: ['Lateral Ventricles', 'Third Ventricle', 'Fourth Ventricle', 'Cerebral Aqueduct'],
    layer: 'deep',
    system: 'ventricles',
    hemisphere: 'midline',
    ontologyId: 'FMA:78448',
    atlasColor: '#38bdf8',
    tissueColor: '#7cb7d4',
    summary:
      'Interconnected CSF-filled cavities (paired lateral, midline 3rd, cerebral aqueduct, and 4th ventricle) cushioning and nourishing the brain.',
    function:
      'Produces (~500 mL/day via choroid plexus) and circulates cerebrospinal fluid to maintain intracranial buoyancy and metabolic clearance.',
    bloodSupply: 'Anterior and posterior choroidal arteries supplying the choroid plexus.',
    pathways: 'Lateral ventricles → Foramina of Monro → 3rd ventricle → Aqueduct of Sylvius → 4th ventricle → Foramina of Luschka/Magendie → Subarachnoid space.',
    clinicalCorrelates:
      'Aqueductal stenosis causes non-communicating hydrocephalus; normal pressure hydrocephalus (NPH) yields ventriculomegaly with the classic triad of gait apraxia, dementia, and urinary incontinence.',
    cameraFocus: { target: [0, 0.10, -0.02], position: [-1.15, 0.45, 0.95] },
  },

  // =========================================================================
  // PACK 4: WHITE MATTER TRACTS
  // =========================================================================
  {
    id: 'M_wm_corpus_callosum',
    meshNode: 'M_wm_corpus_callosum',
    pack: 'white_matter',
    name: 'Corpus Callosum',
    synonyms: ['Callosal Commissure', 'Genu Body and Splenium'],
    layer: 'deep',
    system: 'white_matter',
    hemisphere: 'midline',
    ontologyId: 'FMA:86464',
    atlasColor: '#e2e8f0',
    tissueColor: '#f1ebe1',
    summary:
      'Largest commissural white matter bundle (~200 million myelinated axons) uniting homologous regions of the left and right cerebral hemispheres.',
    function:
      'Rapid interhemispheric transfer of sensory, motor, language, and cognitive information across genu, body, and splenium.',
    bloodSupply: 'Pericallosal artery (ACA) supplies rostrum, genu, and body; posterior pericallosal artery (PCA) supplies splenium.',
    pathways: 'Forceps minor (frontal), callosal radiations (parietal/temporal), and forceps major (occipital).',
    clinicalCorrelates:
      'Splenium + left occipital infarct causes alexia without agraphia; surgical callosotomy yields split-brain disconnection syndrome; butterfly glioblastoma crosses here.',
    vignettePrompt:
      'A patient can write fluently to dictation but cannot read back the very words they just wrote because visual information from the right hemisphere cannot cross to left language areas. Tap the bridge involved.',
    cameraFocus: { target: [0, 0.21, 0.04], position: [-1.15, 0.55, 0.72] },
  },
  {
    id: 'L_wm_corticospinal',
    meshNode: 'L_wm_corticospinal',
    pack: 'white_matter',
    name: 'Internal Capsule & Corticospinal Tract (Left)',
    synonyms: ['Pyramidal Tract', 'Corona Radiata', 'Internal Capsule'],
    layer: 'deep',
    system: 'white_matter',
    hemisphere: 'left',
    ontologyId: 'FMA:61955',
    atlasColor: '#cbd5e1',
    tissueColor: '#ede6da',
    summary:
      'Major descending motor projection highway funneling fibers from primary motor cortex through corona radiata, posterior limb of internal capsule, and brainstem.',
    function:
      'Carries upper motor neuron commands for skilled voluntary movement of the contralateral face, arm, and leg.',
    bloodSupply: 'Lateral lenticulostriate (MCA) and anterior choroidal artery (posterior limb of internal capsule).',
    pathways: 'Precentral gyrus → Corona radiata → Posterior limb of internal capsule → Crus cerebri → Ventral pons → Medullary pyramid decussation.',
    clinicalCorrelates:
      'A tiny lacunar stroke in the posterior limb of the internal capsule causes dense pure motor hemiparesis affecting contralateral face, arm, and leg equally.',
    vignettePrompt:
      'A patient with chronic hypertension develops sudden, equally severe weakness of the right face, arm, and leg with completely normal sensation and speech. Tap the densely packed white matter tract.',
    cameraFocus: { target: [-0.18, 0.04, 0.02], position: [-1.15, 0.28, 0.92] },
  },

  // =========================================================================
  // PACK 5: CEREBRAL VASCULATURE (Circle of Willis & Major Arteries)
  // =========================================================================
  {
    id: 'M_vasc_circle_of_willis',
    meshNode: 'M_vasc_circle_of_willis',
    pack: 'vasculature',
    name: 'Circle of Willis & Basilar Artery',
    synonyms: ['Cerebral Arterial Circle', 'Basilar Artery', 'ACA MCA PCA Ring'],
    layer: 'deep',
    system: 'vasculature',
    hemisphere: 'midline',
    ontologyId: 'FMA:50003',
    atlasColor: '#ef4444',
    tissueColor: '#c93838',
    summary:
      'Anastomotic arterial polygon at the ventral brain base linking anterior (internal carotid) and posterior (vertebrobasilar) circulations.',
    function:
      'Provides critical collateral perfusion across ACA, MCA, PCA, AComm, and PComm trunks to buffer focal arterial stenosis.',
    bloodSupply: 'Fed by paired internal carotid arteries anteriorly and vertebral → basilar trunk posteriorly.',
    pathways: 'Surrounds optic chiasm and pituitary stalk; gives rise to ACA, MCA, PCA, and deep lenticulostriate/pontine perforators.',
    clinicalCorrelates:
      'Branch points (especially AComm and PComm junctions) are the prime sites for saccular berry aneurysms causing subarachnoid hemorrhage.',
    vignettePrompt:
      'A 52-year-old experiences the "worst headache of their life" with neck stiffness; CT angiography reveals a ruptured berry aneurysm at the anterior communicating junction. Tap the arterial ring.',
    cameraFocus: { target: [0, -0.18, 0.04], position: [0.68, -0.22, 1.05] },
  },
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
  cortex_lobe: 'Cortical Lobes',
  brainstem_cerebellum: 'Brainstem & Cerebellum',
  cranial_nerves: 'Cranial Nerves',
  diencephalon: 'Diencephalon',
  basal_ganglia: 'Basal Ganglia',
  limbic: 'Limbic System',
  ventricles: 'Ventricles',
  white_matter: 'White Matter Tracts',
  vasculature: 'Cerebral Vasculature',
};
