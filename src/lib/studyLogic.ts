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
