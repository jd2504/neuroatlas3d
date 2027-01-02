import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { geometryKind, geometryNote, isSchematic } from '../../data/geometrySource';
import { formatSafeStudyHint, isVenousSinus } from '../studyLogic';
import type { AtlasManifest } from '../../types/anatomy';

describe('Geometry source labels', () => {
  it('says where all 179 shapes come from', () => {
    const count = (kind: string) => ATLAS_STRUCTURES.filter((s) => geometryKind(s) === kind).length;
    expect(ATLAS_STRUCTURES).toHaveLength(179);
    expect({ atlas: count('atlas'), template: count('template'), schematic: count('schematic') }).toEqual({
      atlas: 115,
      template: 23,
      schematic: 41,
    });
    for (const id of ['M_cn10_vagus', 'M_vasc_basilar', 'L_wm_arcuate', 'M_deep_pineal']) {
      expect(isSchematic(STRUCTURE_BY_ID[id])).toBe(true);
    }
    for (const id of ['L_ctx_precentral', 'L_thal_lgn', 'L_cerebellum', 'R_mb_red_nucleus']) {
      expect(geometryKind(STRUCTURE_BY_ID[id])).toBe('atlas');
    }
    expect(geometryNote(STRUCTURE_BY_ID.M_deep_subthalamic)).toContain('not been checked');
  });

  it('gives every atlas or template shape a source', () => {
    for (const s of ATLAS_STRUCTURES.filter((x) => !isSchematic(x))) {
      expect(geometryNote(s).length, s.id).toBeGreaterThan(30);
    }
  });
});

describe('Corrected clinical content', () => {
  it('states the direct pathway and Foster Kennedy syndrome correctly', () => {
    expect(STRUCTURE_BY_ID.L_deep_pallidum.function).toContain('direct pathway inhibits GPi');
    const mofc = STRUCTURE_BY_ID.L_ctx_medialorbitofrontal.clinicalCorrelates;
    expect(mofc).toContain('contralateral papilledema');
    expect(mofc).not.toContain('ACA rupture');
  });

  it('fixes M3 clinical, synonym, and anatomical precision defects', () => {
    expect(STRUCTURE_BY_ID.M_cn10_vagus.function).toContain('stimulation of gut motility');
    expect(STRUCTURE_BY_ID.M_cn10_vagus.function).not.toContain('slowing of heart rate and gut motility');
    expect(STRUCTURE_BY_ID.M_cerebellum_vermis.synonyms).not.toContain('Flocculonodular Lobe');
    expect(STRUCTURE_BY_ID.L_ctx_lateraloccipital.clinicalCorrelates).toContain('reversible vasogenic edema');
    expect(STRUCTURE_BY_ID.M_deep_pituitary.bloodSupply).toContain('anterior lobe');
    expect(STRUCTURE_BY_ID.M_deep_pituitary.bloodSupply).toContain('posterior lobe directly');
    expect(STRUCTURE_BY_ID.M_deep_subthalamic.bloodSupply).toContain('P1 segment');
    expect(STRUCTURE_BY_ID.L_vasc_pcomm.bloodSupply).toContain('P1/P2 junction');
    expect(STRUCTURE_BY_ID.R_vasc_pcomm.bloodSupply).toContain('P1/P2 junction');
  });

  it('identifies dural venous sinuses for Venous Outflow / Drainage labeling', () => {
    const sinuses = ATLAS_STRUCTURES.filter(isVenousSinus).map((s) => s.id).sort();
    expect(sinuses).toEqual([
      'L_vasc_transverse_sinus',
      'M_vasc_sup_sagittal_sinus',
      'R_vasc_transverse_sinus',
    ]);
    expect(isVenousSinus(STRUCTURE_BY_ID.M_vasc_basilar)).toBe(false);
    expect(isVenousSinus(STRUCTURE_BY_ID.L_ctx_precentral)).toBe(false);
  });

  it('uses live OLS4-verified FMA IDs and rejects known-wrong legacy IDs across all structures', () => {
    const staleWrongFmas = new Set([
      'FMA:50862', 'FMA:50872', 'FMA:50873', // wrong CN I, XI, XII
      'FMA:62397', 'FMA:62398', 'FMA:62401', 'FMA:62402', 'FMA:62405', 'FMA:62490', 'FMA:62655',
      'FMA:61893', 'FMA:61860', 'FMA:61864', 'FMA:61870', 'FMA:61856', 'FMA:61911', 'FMA:61923',
      'FMA:61925', 'FMA:61932', 'FMA:61933', 'FMA:61934', 'FMA:61935', 'FMA:83772', 'FMA:61922',
      'FMA:72977', // Right insula used for both L and R
      'FMA:61836', 'FMA:61837', 'FMA:61850', 'FMA:62006', 'FMA:275019', 'FMA:62044', 'FMA:62038',
      'FMA:61964', 'FMA:78452', 'FMA:61949', 'FMA:61952', 'FMA:61955', 'FMA:72638', 'FMA:77615',
      'FMA:61959', 'FMA:61962', 'FMA:77618', 'FMA:50025', 'FMA:50026', 'FMA:50087', 'FMA:50772',
      'FMA:50775', 'FMA:50776',
    ]);

    for (const s of ATLAS_STRUCTURES) {
      expect(s.ontologyId, `${s.id} ontologyId format`).toMatch(/^FMA:\d+$/);
      expect(staleWrongFmas.has(s.ontologyId), `${s.id} stale FMA ${s.ontologyId}`).toBe(false);
    }

    // Spot-check key OLS4-verified entries (CN I-XII + resolved collisions & L/R swaps)
    expect(STRUCTURE_BY_ID.M_cn1_olfactory.ontologyId).toBe('FMA:46787');
    expect(STRUCTURE_BY_ID.M_cn10_vagus.ontologyId).toBe('FMA:5731');
    expect(STRUCTURE_BY_ID.M_cn11_accessory.ontologyId).toBe('FMA:6720');
    expect(STRUCTURE_BY_ID.M_cn12_hypoglossal.ontologyId).toBe('FMA:50871');
    expect(STRUCTURE_BY_ID.M_cerebellum_vermis.ontologyId).toBe('FMA:76928');
    expect(STRUCTURE_BY_ID.L_ctx_precentral.ontologyId).toBe('FMA:61894');
    expect(STRUCTURE_BY_ID.L_ctx_pericalcarine.ontologyId).toBe('FMA:83749');
    expect(STRUCTURE_BY_ID.L_ctx_bankssts.ontologyId).toBe('FMA:83783');
    expect(STRUCTURE_BY_ID.L_ctx_insula.ontologyId).toBe('FMA:67329');
    expect(STRUCTURE_BY_ID.L_deep_caudate.ontologyId).toBe('FMA:72827');
    expect(STRUCTURE_BY_ID.R_deep_putamen.ontologyId).toBe('FMA:72828');
    expect(STRUCTURE_BY_ID.L_deep_lateral_ventricle.ontologyId).toBe('FMA:78450');
    expect(STRUCTURE_BY_ID.R_deep_lateral_ventricle.ontologyId).toBe('FMA:78449');
    expect(STRUCTURE_BY_ID.M_wm_cc_genu.ontologyId).toBe('FMA:61946');
    expect(STRUCTURE_BY_ID.M_wm_cc_body.ontologyId).toBe('FMA:61947');
    expect(STRUCTURE_BY_ID.M_wm_cc_splenium.ontologyId).toBe('FMA:61948');
    expect(STRUCTURE_BY_ID.L_wm_uncinate.ontologyId).toBe('FMA:260813');
    expect(STRUCTURE_BY_ID.M_vasc_acomm.ontologyId).toBe('FMA:50169');
    expect(STRUCTURE_BY_ID.L_vasc_pca.ontologyId).toBe('FMA:50585');
    expect(STRUCTURE_BY_ID.R_vasc_pca.ontologyId).toBe('FMA:50584');
    expect(STRUCTURE_BY_ID.M_vasc_sup_sagittal_sinus.ontologyId).toBe('FMA:50767');
  });

  it('provides references for all structures', () => {
    for (const s of ATLAS_STRUCTURES) {
      expect(s.references && s.references.length >= 1, `${s.id} missing references`).toBe(true);
      for (const ref of s.references ?? []) {
        expect(ref, `${s.id} ref format`).toMatch(/StatPearls: .+\(NBK\d+\)|\d{4}, .+\d+:\d+/);
      }
    }
  });
});

describe('Manifest coordinate space clarity', () => {
  it('documents one shared MNI152 space', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/models/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as AtlasManifest;
    expect(manifest.coordinateSpaceNote).toContain('All structures share MNI152');
    expect(manifest.coordinateSpaceNote).toContain('schematic');
  });
});

describe('Quiz anti-leak hint and vignette guards', () => {
  it('prevents target-name, branch, and parent-vessel leaks in hints', () => {
    expect(formatSafeStudyHint(STRUCTURE_BY_ID.L_ctx_paracentral, 'clinical_vignette').toLowerCase()).not.toContain('paracentral');
    expect(formatSafeStudyHint(STRUCTURE_BY_ID.L_ctx_inferiorparietal, 'clinical_vignette').toLowerCase()).not.toContain('angular');
    expect(formatSafeStudyHint(STRUCTURE_BY_ID.L_ctx_pericalcarine, 'clinical_vignette').toLowerCase()).not.toContain('calcarine');

    for (const s of ATLAS_STRUCTURES.filter((x) => x.system === 'vasculature')) {
      const hint = formatSafeStudyHint(s, 'clinical_vignette');
      expect(hint).not.toContain(s.bloodSupply);
    }

    for (const s of ATLAS_STRUCTURES) {
      const hint = formatSafeStudyHint(s, 'clinical_vignette');
      expect(hint).not.toMatch(/\b(left|right)\s+/i);
    }
  });

  it('keeps curated clinical vignettes free of direct target names', () => {
    const withVignettes = ATLAS_STRUCTURES.filter((s) => Boolean(s.vignettePrompt));
    expect(withVignettes).toHaveLength(29);
    for (const s of withVignettes) {
      const baseName = s.name.replace(/\s*\([^)]*\)/g, '').trim().toLowerCase();
      const promptLower = (s.vignettePrompt ?? '').toLowerCase();
      expect(promptLower, `${s.id} vignette leaks "${baseName}"`).not.toContain(baseName);
    }
  });
});
