import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ATLAS_STRUCTURES,
  STRUCTURE_BY_ID,
  searchAtlasStructures,
} from '../../data/atlasCatalog';
import { CURATED_VIEWS } from '../../data/curatedViews';
import { NEURAL_PATHWAYS, getPathwaysForStructure } from '../../data/pathways';
import { resolveStructureColor } from '../colorPalettes';
import { hasFeatureAccess } from '../entitlements';
import { createEmptyCard, fsrs } from 'ts-fsrs';
import { createInitialCard, formatIntervalPreview, scheduleFsrsCard } from '../fsrs';
import { evaluateAnatomyAnswer, generateSmartDistractors } from '../fuzzyMatch';
import { findStructuresNearSlice, formatMniSliceCoordinate } from '../sliceUtils';
import type { AtlasManifest } from '../../types/anatomy';

describe('Phase 1 Clinical Atlas & Modular GLB Manifest Integrity', () => {
  it('contains 150+ structures matched 1:1 with manifest.json and compressed GLB packs', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/models/manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as AtlasManifest;
    expect(manifest.schemaVersion).toBe('2.0.0');
    expect(manifest.packs).toHaveLength(5);
    expect(ATLAS_STRUCTURES.length).toBeGreaterThanOrEqual(150);

    const manifestNodes = new Set<string>();
    for (const pack of manifest.packs) {
      const glbPath = path.resolve(process.cwd(), 'public', pack.file.replace(/^\//, ''));
      expect(fs.existsSync(glbPath)).toBe(true);
      expect(fs.statSync(glbPath).size).toBeGreaterThan(1024);
      expect(pack.compressed).toBe(true);
      for (const node of pack.meshNodes) manifestNodes.add(node);
    }

    for (const structure of ATLAS_STRUCTURES) {
      expect(manifestNodes.has(structure.meshNode)).toBe(true);
      expect(structure.function.length).toBeGreaterThan(15);
      expect(structure.bloodSupply.length).toBeGreaterThan(10);
      expect(structure.clinicalCorrelates.length).toBeGreaterThan(15);
    }
    expect(manifestNodes.size).toBe(ATLAS_STRUCTURES.length);
  });

  it('includes all 68 Desikan-Killiany cortical gyri and all 12 Cranial Nerves (CN I–XII)', () => {
    const cortical = ATLAS_STRUCTURES.filter((s) => s.pack === 'cortex');
    const cranialNerves = ATLAS_STRUCTURES.filter((s) => s.system === 'cranial_nerves');
    expect(cortical).toHaveLength(68);
    expect(cranialNerves).toHaveLength(12);
  });
});

describe('Ranked Clinical Syndrome & Synonym Search', () => {
  it('surfaces exact anatomical names, Brodmann synonyms, and classic lesion syndromes', () => {
    const broca = searchAtlasStructures('Broca');
    expect(broca[0].structure.id).toBe('L_ctx_parsopercularis');

    const weber = searchAtlasStructures('Weber');
    expect(weber.some((r) => r.structure.id === 'L_mb_peduncle')).toBe(true);

    const wallenberg = searchAtlasStructures('Wallenberg');
    expect(wallenberg[0].structure.id).toBe('M_bs_medulla_dorsal');

    const hemiballismus = searchAtlasStructures('hemiballismus');
    expect(hemiballismus[0].structure.id).toBe('M_deep_subthalamic');
  });
});

describe('FSRS Spaced Repetition Scheduler', () => {
  it('orders first-review intervals strictly Again < Hard < Good < Easy', () => {
    const now = 1_700_000_000_000;
    const initial = createInitialCard('L_deep_hippocampus', now);

    const again = scheduleFsrsCard(initial, 1, now);
    const hard = scheduleFsrsCard(initial, 2, now);
    const good = scheduleFsrsCard(initial, 3, now);
    const easy = scheduleFsrsCard(initial, 4, now);

    expect(again.lapses).toBe(1);
    expect(again.dueAt).toBeLessThan(hard.dueAt);
    expect(hard.dueAt).toBeLessThan(good.dueAt);
    expect(good.dueAt).toBeLessThan(easy.dueAt);
  });

  it('grows stability across consecutive Good reviews and shrinks on lapse', () => {
    const day = 24 * 60 * 60 * 1000;
    const t0 = 1_700_000_000_000;
    const c1 = scheduleFsrsCard(createInitialCard('M_bs_pons_ventral', t0), 3, t0);
    const c2 = scheduleFsrsCard(c1, 3, t0 + 3 * day);
    const c3 = scheduleFsrsCard(c2, 1, t0 + 8 * day);

    expect(c2.stability).toBeGreaterThan(c1.stability);
    expect(c3.stability).toBeLessThan(c2.stability);
    expect(c3.lapses).toBe(1);
  });

  it('schedules legacy saved cards without correctStreak cleanly via ts-fsrs within backup bounds', () => {
    const day = 24 * 60 * 60 * 1000;
    const t0 = 1_700_000_000_000;
    const legacy = {
      structureId: 'L_deep_thalamus',
      stability: 3.5,
      difficulty: 5.2,
      reps: 1,
      lapses: 0,
      dueAt: t0 + 3 * day,
      lastReviewedAt: t0,
    };
    const next = scheduleFsrsCard(legacy, 3, legacy.dueAt);
    expect(next.reps).toBe(2);
    expect(next.correctStreak).toBe(2);
    expect(next.stability).toBeGreaterThan(legacy.stability);
    expect(next.stability).toBeLessThanOrEqual(3650);
    expect(next.difficulty).toBeGreaterThanOrEqual(1);
    expect(next.difficulty).toBeLessThanOrEqual(10);
    expect(next.dueAt).toBeGreaterThan(legacy.dueAt);
  });

  it('schedules and previews a card whose last review is dated in the future', () => {
    const day = 24 * 60 * 60 * 1000;
    const now = 1_700_000_000_000;
    const ahead = scheduleFsrsCard(createInitialCard('L_deep_thalamus', now), 3, now + 5 * day);
    for (const rating of [1, 2, 3, 4] as const) {
      expect(scheduleFsrsCard(ahead, rating, now).dueAt).toBeGreaterThan(now);
      expect(formatIntervalPreview(ahead, rating, now)).toMatch(/^\d+(d|mo)$/);
    }
  });

  it('matches ts-fsrs intervals over a repeatedly missed card', () => {
    const lib = fsrs({ enable_fuzz: false, enable_short_term: false, maximum_interval: 3650 });
    let now = 1_700_000_000_000;
    let ours = createInitialCard('L_deep_thalamus', now);
    let theirs = createEmptyCard(new Date(now));
    for (const rating of [1, 1, 1, 3, 3, 1, 3, 3, 3] as const) {
      ours = scheduleFsrsCard(ours, rating, now);
      theirs = lib.next(theirs, new Date(now), rating).card;
      expect(ours.dueAt).toBe(theirs.due.getTime());
      expect(ours.stability).toBeCloseTo(theirs.stability, 6);
      now = ours.dueAt;
    }
  });
});

describe('Anatomical Fuzzy Answer Matching & Smart Distractors', () => {
  it('accepts exact names, synonyms, laterality omission, and minor typos', () => {
    const hippo = STRUCTURE_BY_ID['L_deep_hippocampus'];
    const insula = STRUCTURE_BY_ID['L_ctx_insula'];

    expect(evaluateAnatomyAnswer('Hippocampus', hippo).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Hippocamous', hippo).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Island of Reil', insula).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Cerebellum', hippo).isCorrect).toBe(false);
  });

  it('never accepts another structure, a parent region or the wrong side', () => {
    const base = (s: { name: string }) => s.name.replace(/\b(left|right)\b ?/gi, '');
    const wrong: string[] = [];
    for (const answer of ATLAS_STRUCTURES) {
      expect(evaluateAnatomyAnswer(answer.name, answer).isCorrect, answer.name).toBe(true);
      expect(evaluateAnatomyAnswer(base(answer), answer).isCorrect, base(answer)).toBe(true);
      for (const target of ATLAS_STRUCTURES) {
        if (target.id !== answer.id && evaluateAnatomyAnswer(answer.name, target).isCorrect) {
          wrong.push(`${answer.name} => ${target.name}`);
        }
      }
    }
    expect(wrong).toEqual([]);

    const grade = (typed: string, id: string) => evaluateAnatomyAnswer(typed, STRUCTURE_BY_ID[id]);
    expect(grade('superior colliculus', 'L_mb_inf_colliculus').reason).toBe('other_structure');
    expect(grade('frontal lobe', 'L_ctx_precentral').reason).toBe('too_general');
    expect(grade('right thalamus', 'L_deep_thalamus').reason).toBe('wrong_side');
    expect(grade('LGN', 'L_thal_lgn').isCorrect).toBe(true);
    // Listed on the left twin only, but equally right for the right one
    expect(grade('caudal colliculus', 'R_mb_inf_colliculus').isCorrect).toBe(true);
  });

  it('picks same-system/same-layer distractors without target or contralateral twin', () => {
    const leftThalamus = STRUCTURE_BY_ID['L_deep_thalamus'];
    const distractors = generateSmartDistractors(leftThalamus, ATLAS_STRUCTURES, 3);

    expect(distractors).toHaveLength(3);
    expect(distractors.some((d) => d.id === 'L_deep_thalamus')).toBe(false);
    expect(distractors.some((d) => d.id === 'R_deep_thalamus')).toBe(false);
    expect(distractors.every((d) => d.layer === 'deep')).toBe(true);
  });
});

describe('Freemium Entitlement Gate', () => {
  it('blocks Pro features on Free tier and unlocks all on Pro tier', () => {
    expect(hasFeatureAccess('free', 'layer_midbrain')).toBe(false);
    expect(hasFeatureAccess('free', 'layer_deep')).toBe(false);
    expect(hasFeatureAccess('free', 'slicing_planes')).toBe(false);
    expect(hasFeatureAccess('free', 'study_suite')).toBe(false);

    expect(hasFeatureAccess('pro', 'layer_midbrain')).toBe(true);
    expect(hasFeatureAccess('pro', 'layer_deep')).toBe(true);
    expect(hasFeatureAccess('pro', 'slicing_planes')).toBe(true);
    expect(hasFeatureAccess('pro', 'study_suite')).toBe(true);
  });
});

describe('Phase 2: Curated Views, Neural Pathways, Approximate MNI Slicing & Color-Safe Palette', () => {
  it('validates all curated 3D views and interactive neural pathway node IDs exist in catalog', () => {
    expect(CURATED_VIEWS.length).toBeGreaterThanOrEqual(5);
    for (const view of CURATED_VIEWS) {
      if (view.selectedId) {
        expect(STRUCTURE_BY_ID[view.selectedId]).toBeDefined();
      }
    }

    expect(NEURAL_PATHWAYS.length).toBeGreaterThanOrEqual(7);
    for (const circuit of NEURAL_PATHWAYS) {
      expect(circuit.nodes.length).toBeGreaterThanOrEqual(3);
      for (const nodeId of circuit.nodes) {
        expect(STRUCTURE_BY_ID[nodeId]).toBeDefined();
      }
    }
    expect(getPathwaysForStructure('L_deep_hippocampus').some((p) => p.id === 'papez_left')).toBe(
      true,
    );
  });

  it('formats approximate MNI slice coordinates and locates structures near the active slice plane', () => {
    expect(formatMniSliceCoordinate('axial', -0.17)).toBe('Z = -7 mm (MNI152)');
    expect(formatMniSliceCoordinate('coronal', 0.18)).toBe('Y = +0 mm (MNI152)');
    expect(formatMniSliceCoordinate('sagittal', -0.2)).toBe('X = -20 mm (MNI152)');

    const nearMidbrain = findStructuresNearSlice('axial', -0.17, ATLAS_STRUCTURES);
    const ids = nearMidbrain.map((s) => s.id);
    for (const id of ['L_mb_red_nucleus', 'R_mb_red_nucleus', 'M_mb_tegmentum', 'M_deep_subthalamic', 'L_deep_hippocampus']) {
      expect(ids).toContain(id);
    }
    expect(ids).not.toContain('M_bs_pons_ventral');
  });

  it('resolves Atlas, Realistic Tissue, and Okabe-Ito Color-Safe colors cleanly', () => {
    const hippo = STRUCTURE_BY_ID['L_deep_hippocampus'];
    expect(resolveStructureColor(hippo, 'atlas')).toBe(hippo.atlasColor);
    expect(resolveStructureColor(hippo, 'tissue')).toBe(hippo.tissueColor);
    expect(resolveStructureColor(hippo, 'colorblind')).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
