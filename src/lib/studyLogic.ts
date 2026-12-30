import occludedTargets from '../data/generatedOccludedTargets.json';
import type { AtlasStructure, FsrsCardState, StudyMode } from '../types/anatomy';

const OCCLUDED_TARGETS = new Set<string>(occludedTargets);

/** Consecutive spaced correct reviews needed before a structure counts as mastered. */
export const MASTERY_STREAK = 2;

/** Modes that highlight the target for the student, as opposed to asking them to find it. */
export function isPinnedMode(mode: StudyMode): boolean {
  return mode === 'pin_identify' || mode === 'flashcards';
}

/** True when anatomy in front of the target must be ghosted for it to be seen. */
export function needsGhostedSurroundings(structureId: string): boolean {
  return OCCLUDED_TARGETS.has(structureId);
}

/** While this is true, the interface must not show structure names in or around the 3D view. */
export function isQuestionOpen(state: {
  studyOpen: boolean;
  studyMode: StudyMode;
  studyFeedback: { correct: boolean } | null;
  studyFlashcardFlipped: boolean;
  studyRevealed: boolean;
}): boolean {
  if (!state.studyOpen) return false;
  if (state.studyMode === 'flashcards') return !state.studyFlashcardFlipped;
  if (state.studyMode === 'pin_identify') return state.studyFeedback === null;
  return !state.studyRevealed && !state.studyFeedback?.correct;
}

/** Correct-recall streak; cards saved before streaks existed keep credit only if never failed. */
export function getCorrectStreak(card: FsrsCardState | undefined): number {
  if (!card) return 0;
  return card.correctStreak ?? (card.lapses === 0 ? card.reps : 0);
}

export function isMastered(card: FsrsCardState | undefined): boolean {
  return getCorrectStreak(card) >= MASTERY_STREAK;
}

export function summarizeMastery(
  structures: AtlasStructure[],
  cards: Record<string, FsrsCardState>,
): { mastered: number; learning: number; total: number } {
  let mastered = 0;
  let learning = 0;
  for (const s of structures) {
    const card = cards[s.id];
    if (isMastered(card)) mastered += 1;
    else if (card && card.reps > 0) learning += 1;
  }
  return { mastered, learning, total: structures.length };
}

/** True for dural venous sinuses whose bloodSupply field describes venous outflow/drainage. */
export function isVenousSinus(structure: Pick<AtlasStructure, 'id' | 'system'>): boolean {
  return structure.system === 'vasculature' && /sinus/i.test(structure.id);
}

const STOP_WORDS = new Set([
  'left', 'right', 'anterior', 'posterior', 'superior', 'inferior', 'medial', 'lateral',
  'middle', 'central', 'dorsal', 'ventral', 'rostral', 'caudal', 'gyrus', 'cortex', 'lobe',
  'lobule', 'sulcus', 'nerve', 'tract', 'nucleus', 'nuclei', 'bundle', 'fasciculus', 'loop',
  'body', 'ganglion', 'system', 'region', 'area', 'part', 'limb', 'gray', 'grey', 'white',
  'matter', 'artery', 'arteries', 'sinus', 'vein', 'veins', 'ventricle', 'horn', 'branch',
  'branches', 'primary', 'cranial', 'internal', 'external', 'basal', 'deep', 'upper', 'lower',
  'brodmann', 'area', 'segment', 'zone', 'pars', 'banks',
]);

function extractLeakStems(structure: AtlasStructure): string[] {
  const texts = [structure.name, ...structure.synonyms];
  const stems = new Set<string>();
  for (const text of texts) {
    for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
      if (raw.length < 5 || STOP_WORDS.has(raw)) continue;
      stems.add(raw.slice(0, 5));
    }
  }
  return [...stems];
}

/**
 * Formats a non-leaking vascular/location hint for Find on 3D and Clinical Vignette modes.
 * - For vasculature entries, omits bloodSupply/drainage verbatim so parent/adjacent vessels never leak.
 * - For other entries, strips parenthetical branch details, hemisphere words (in vignettes),
 *   and any clause sharing a 5+ character stem with the target name or synonyms.
 */
export function formatSafeStudyHint(target: AtlasStructure, mode: StudyMode): string {
  if (target.system === 'vasculature') {
    return isVenousSinus(target)
      ? 'Dural venous drainage channel.'
      : 'Major cerebral arterial territory / Circle of Willis vessel.';
  }

  let territory = target.bloodSupply;
  // Remove parenthetical branch names (e.g., "(paracentral branch)", "(angular branch)")
  territory = territory.replace(/\s*\([^)]*\)/g, '');
  // Remove hemisphere labels during vignette mode so laterality must be deduced clinically
  if (mode === 'clinical_vignette') {
    territory = territory.replace(/\b(left|right)\s+/gi, '');
  }

  const stems = extractLeakStems(target);
  const containsLeak = stems.some((stem) =>
    territory
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .some((w) => w.length >= 5 && w.includes(stem)),
  );

  if (containsLeak) {
    const majorVessels = ['ACA', 'MCA', 'PCA', 'PICA', 'AICA', 'SCA', 'ICA', 'PComm', 'AComm', 'basilar', 'vertebral', 'anterior choroidal', 'lenticulostriate', 'Heubner', 'ophthalmic', 'stylomastoid', 'labyrinthine'];
    const matched = majorVessels.filter((v) =>
      new RegExp(`\\b${v}\\b`, 'i').test(target.bloodSupply),
    );
    if (matched.length > 0) {
      return `Major arterial territory: ${[...new Set(matched.map((v) => v.toUpperCase() === v ? v : v.charAt(0).toUpperCase() + v.slice(1)))].slice(0, 2).join(' / ')}.`;
    }
    return 'Vascular territory withheld to avoid naming the target.';
  }

  return `Vascular territory: ${territory.replace(/\s{2,}/g, ' ').trim()}`;
}
