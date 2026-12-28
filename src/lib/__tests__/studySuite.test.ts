import { beforeEach, describe, expect, it } from 'vitest';
import { ATLAS_STRUCTURES, STRUCTURE_BY_ID } from '../../data/atlasCatalog';
import { DEFAULT_CAMERA, useAtlasStore } from '../../store/useAtlasStore';
import type { StudyMode } from '../../types/anatomy';
import { createInitialCard, scheduleFsrsCard } from '../fsrs';
import { generateSmartDistractors } from '../fuzzyMatch';
import { isMastered, isQuestionOpen, summarizeMastery } from '../studyLogic';

const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_700_000_000_000;
const fresh = useAtlasStore.getInitialState();
const store = () => useAtlasStore.getState();
const SN = 'L_mb_substantia_nigra';

beforeEach(() => useAtlasStore.setState(fresh, true));

describe('Multiple-choice options', () => {
  it('varies the wrong answers across cortical questions', () => {
    const sets = ATLAS_STRUCTURES.filter((s) => s.pack === 'cortex').map((s) =>
      generateSmartDistractors(s, ATLAS_STRUCTURES)
        .map((d) => d.id)
        .sort()
        .join(),
    );
    expect(new Set(sets).size).toBeGreaterThan(40);
  });

  it('gives every structure three distinct options with no twin or opposite-side giveaway', () => {
    for (const target of ATLAS_STRUCTURES) {
      const options = generateSmartDistractors(target, ATLAS_STRUCTURES);
      const base = (name: string) => name.replace(/ \((Left|Right)[^)]*\)/, '');
      expect(new Set(options.map((o) => o.id)).size).toBe(3);
      for (const o of options) {
        expect(o.id).not.toBe(target.id);
        expect(o.id.slice(2)).not.toBe(target.id.slice(2));
        expect(base(o.name)).not.toBe(base(target.name));
        if (target.hemisphere !== 'midline') {
          expect([target.hemisphere, 'midline']).toContain(o.hemisphere);
        }
      }
    }
  });

  it('draws at random but stays repeatable with a fixed random source', () => {
    const target = STRUCTURE_BY_ID.L_ctx_fusiform;
    const pick = (r: number) =>
      generateSmartDistractors(target, ATLAS_STRUCTURES, 3, () => r).map((d) => d.id);
    expect(pick(0)).toEqual(pick(0));
    expect(pick(0)).not.toEqual(pick(0.99));
  });
});

describe('Hiding names during a question', () => {
  it('keeps names hidden until each kind of question is answered', () => {
    const open = (mode: StudyMode) => store().openStudy(SN, mode);
    expect(isQuestionOpen(store())).toBe(false);

    open('pin_identify');
    expect(isQuestionOpen(store())).toBe(true);
    store().setStudyFeedback({ correct: false, message: '' });
    expect(isQuestionOpen(store())).toBe(false);

    open('flashcards');
    expect(isQuestionOpen(store())).toBe(true);
    store().flipFlashcard();
    expect(isQuestionOpen(store())).toBe(false);

    open('find_on_model');
    store().selectStructure('M_mb_tegmentum');
    expect(isQuestionOpen(store())).toBe(true); // a miss leaves the question open
    store().selectStructure(SN);
    expect(isQuestionOpen(store())).toBe(false);
  });
});

describe('Starting a quiz card', () => {
  it('undoes slices, hidden structures and hidden hemispheres that could cover the target', () => {
    useAtlasStore.setState({
      sliceAxis: 'axial',
      hiddenStructureIds: ['R_ctx_insula'],
      hemispheres: { left: true, right: false },
      layers: { cortical: 'hidden', midbrain: 'hidden', deep: 'hidden' },
    });
    store().openStudy('R_ctx_insula', 'pin_identify');
    expect(store()).toMatchObject({
      sliceAxis: 'none',
      hiddenStructureIds: [],
      hemispheres: { left: true, right: true },
    });
    expect(store().layers.cortical).toBe('solid');
    store().closeStudy();
    expect(store().hiddenStructureIds).toEqual(['R_ctx_insula']);
  });

  it('shows every system in find mode, whatever the target is', () => {
    store().openStudy('L_wm_arcuate', 'find_on_model');
    const a = store().systems;
    expect(store().cameraRequest?.position).toEqual(DEFAULT_CAMERA.position);
    store().closeStudy();
    store().openStudy('L_ctx_insula', 'find_on_model');
    expect(store().systems).toEqual(a);
    expect(Object.values(a).every(Boolean)).toBe(true);
  });
});

describe('Grading find questions', () => {
  it('grades the first tap only', () => {
    store().openStudy(SN, 'find_on_model');
    store().selectStructure('M_mb_tegmentum');
    store().selectStructure(SN);
    store().selectStructure(SN);
    expect(store().studySessionStats).toEqual({ attempted: 1, correct: 0 });
    expect(store().fsrsCards[SN]).toMatchObject({ reps: 1, lapses: 1, correctStreak: 0 });
  });

  it('counts revealing the target as a miss', () => {
    store().openStudy(SN, 'find_on_model');
    store().searchRevealStructure(SN);
    store().selectStructure(SN);
    expect(store().studySessionStats).toEqual({ attempted: 1, correct: 0 });
    expect(store().fsrsCards[SN].lapses).toBe(1);
    expect(isQuestionOpen(store())).toBe(false);
  });

  it('lets students peel outer structures away without being graded', () => {
    store().openStudy(SN, 'find_on_model');
    store().toggleStudyPeelMode();
    store().selectStructure('M_mb_tegmentum');
    expect(store().hiddenStructureIds).toEqual(['M_mb_tegmentum']);
    expect(store().studySessionStats.attempted).toBe(0);
    store().toggleStudyPeelMode();
    store().selectStructure(SN);
    expect(store().studySessionStats).toEqual({ attempted: 1, correct: 1 });
    store().nextStudyCard();
    expect(store().hiddenStructureIds).toEqual([]);
  });
});

describe('Mastery', () => {
  it('needs two spaced correct reviews in a row, and a failure resets it', () => {
    const c1 = scheduleFsrsCard(createInitialCard(SN, T0), 3, T0);
    expect(isMastered(c1)).toBe(false);
    expect(isMastered(scheduleFsrsCard(c1, 3, T0 + 60_000))).toBe(false); // too soon to count
    const c2 = scheduleFsrsCard(c1, 3, c1.dueAt);
    expect(isMastered(c2)).toBe(true);
    expect(isMastered(scheduleFsrsCard(c2, 1, c2.dueAt + DAY))).toBe(false);
  });

  it('counts failed structures as learning, not mastered', () => {
    const failed = scheduleFsrsCard(createInitialCard(SN, T0), 1, T0);
    const { mastered, learning } = summarizeMastery(ATLAS_STRUCTURES, { [SN]: failed });
    expect({ mastered, learning }).toEqual({ mastered: 0, learning: 1 });
  });
});
