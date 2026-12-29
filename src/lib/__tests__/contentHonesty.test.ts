import { describe, expect, it } from 'vitest';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { isSchematic } from '../../data/geometrySource';

describe('Schematic labels', () => {
  it('marks the 71 hand-made shapes and leaves the 84 imaging-derived ones unmarked', () => {
    const schematic = ATLAS_STRUCTURES.filter(isSchematic);
    expect(schematic).toHaveLength(71);
    expect(ATLAS_STRUCTURES).toHaveLength(155);
    for (const id of ['L_cerebellum', 'M_cn10_vagus', 'M_deep_subthalamic', 'L_wm_arcuate']) {
      expect(isSchematic(STRUCTURE_BY_ID[id])).toBe(true);
    }
    for (const id of ['L_ctx_precentral', 'R_deep_hippocampus', 'L_deep_lateral_ventricle']) {
      expect(isSchematic(STRUCTURE_BY_ID[id])).toBe(false);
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

  it('uses the published FMA IDs for CN X, XI and XII', () => {
    expect(STRUCTURE_BY_ID.M_cn10_vagus.ontologyId).toBe('FMA:5731');
    expect(STRUCTURE_BY_ID.M_cn11_accessory.ontologyId).toBe('FMA:6720');
    expect(STRUCTURE_BY_ID.M_cn12_hypoglossal.ontologyId).toBe('FMA:50871');
  });
});
