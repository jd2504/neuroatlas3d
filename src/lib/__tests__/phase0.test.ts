import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { hasFeatureAccess } from '../entitlements';
import { createInitialCard, scheduleFsrsCard } from '../fsrs';
import { evaluateAnatomyAnswer, generateSmartDistractors } from '../fuzzyMatch';
import type { AtlasManifest } from '../../types/anatomy';

describe('Modular GLB Manifest & Atlas Catalog Integrity', () => {
  it('matches every catalog structure meshNode 1:1 with manifest.json and generated GLB files', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/models/manifest.json');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as AtlasManifest;
    expect(manifest.packs).toHaveLength(5);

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
    }
    expect(manifestNodes.size).toBe(ATLAS_STRUCTURES.length);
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
    const c1 = scheduleFsrsCard(createInitialCard('M_brainstem_pons', t0), 3, t0);
    const c2 = scheduleFsrsCard(c1, 3, t0 + 3 * day);
    const c3 = scheduleFsrsCard(c2, 1, t0 + 8 * day);

    expect(c2.stability).toBeGreaterThan(c1.stability);
    expect(c3.stability).toBeLessThan(c2.stability);
    expect(c3.lapses).toBe(1);
  });
});

describe('Anatomical Fuzzy Answer Matching & Smart Distractors', () => {
  it('accepts exact names, synonyms, laterality omission, and minor typos', () => {
    const hippo = STRUCTURE_BY_ID['L_deep_hippocampus'];
    const insula = STRUCTURE_BY_ID['L_cortex_insula'];

    expect(evaluateAnatomyAnswer('Hippocampus', hippo).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Hippocamous', hippo).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Island of Reil', insula).isCorrect).toBe(true);
    expect(evaluateAnatomyAnswer('Cerebellum', hippo).isCorrect).toBe(false);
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
