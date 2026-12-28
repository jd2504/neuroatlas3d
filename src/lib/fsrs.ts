import { openDB, type IDBPDatabase } from 'idb';
import type { FsrsCardState, FsrsRating } from '../types/anatomy';
import { getCorrectStreak } from './studyLogic';

const DB_NAME = 'neuroatlas_study_db';
const DB_VERSION = 1;
const STORE_CARDS = 'fsrs_cards';

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialCard(structureId: string, now = Date.now()): FsrsCardState {
  return {
    structureId,
    stability: 0.4,
    difficulty: 5.0,
    reps: 0,
    lapses: 0,
    dueAt: now,
    lastReviewedAt: null,
    correctStreak: 0,
  };
}

/**
 * Compact FSRS-inspired spaced-repetition scheduler.
 * Produces deterministic next intervals (days) for Again(1), Hard(2), Good(3), Easy(4).
 */
export function scheduleFsrsCard(
  card: FsrsCardState,
  rating: FsrsRating,
  now = Date.now(),
): FsrsCardState {
  const elapsedDays =
    card.lastReviewedAt !== null
      ? Math.max(0, (now - card.lastReviewedAt) / DAY_MS)
      : 0;

  let nextDifficulty = card.difficulty;
  let nextStability = card.stability;
  let nextReps = card.reps + 1;
  let nextLapses = card.lapses;

  if (card.reps === 0) {
    // Initial stability & difficulty on first review
    const initStability: Record<FsrsRating, number> = {
      1: 0.25,
      2: 1.0,
      3: 2.5,
      4: 5.5,
    };
    const initDifficulty: Record<FsrsRating, number> = {
      1: 7.2,
      2: 6.0,
      3: 5.0,
      4: 3.6,
    };
    nextStability = initStability[rating];
    nextDifficulty = initDifficulty[rating];
    if (rating === 1) nextLapses += 1;
  } else {
    // Retrievability R(t, S) = (1 + t / (9 * S))^-1
    const retrievability = Math.pow(1 + elapsedDays / (9 * Math.max(0.1, card.stability)), -1);

    // Update difficulty with mean reversion toward 5.0
    const deltaD = -(rating - 3) * 0.65;
    nextDifficulty = Math.min(
      10,
      Math.max(1, card.difficulty + deltaD + (5.0 - card.difficulty) * 0.08),
    );

    if (rating === 1) {
      // Lapse: shrink stability significantly
      nextLapses += 1;
      nextStability = Math.max(0.25, card.stability * 0.35);
    } else {
      const hardFactor = rating === 2 ? 0.8 : 1.0;
      const easyBonus = rating === 4 ? 1.35 : 1.0;
      const gain =
        Math.exp(0.18 * (11 - nextDifficulty)) *
        Math.pow(Math.max(0.2, card.stability), -0.15) *
        (Math.exp(0.6 * (1 - retrievability)) - 1 + 1.15) *
        hardFactor *
        easyBonus;
      nextStability = Math.min(3650, Math.max(card.stability + 0.5, card.stability * (1 + gain * 0.45)));
    }
  }

  // Repeating a card before it is due is practice, not evidence of recall, so it adds no streak.
  const priorStreak = getCorrectStreak(card);
  const wasDue = card.reps === 0 || now >= card.dueAt;
  const correctStreak = rating === 1 ? 0 : rating >= 3 && wasDue ? priorStreak + 1 : priorStreak;

  const intervalDays = rating === 1 ? 0.01 : Math.max(1, Math.round(nextStability));

  return {
    structureId: card.structureId,
    stability: Number(nextStability.toFixed(2)),
    difficulty: Number(nextDifficulty.toFixed(2)),
    reps: nextReps,
    lapses: nextLapses,
    dueAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
    correctStreak,
  };
}

export function formatIntervalPreview(card: FsrsCardState, rating: FsrsRating, now = Date.now()): string {
  const next = scheduleFsrsCard(card, rating, now);
  const diffHours = (next.dueAt - now) / (60 * 60 * 1000);
  if (diffHours < 1) return '<15m';
  if (diffHours < 24) return `${Math.round(diffHours)}h`;
  const days = Math.round(diffHours / 24);
  if (days < 30) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getStudyDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_CARDS)) {
          db.createObjectStore(STORE_CARDS, { keyPath: 'structureId' });
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllFsrsCards(): Promise<Record<string, FsrsCardState>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await getStudyDb();
    const all = (await db.getAll(STORE_CARDS)) as FsrsCardState[];
    return Object.fromEntries(all.map((c) => [c.structureId, c]));
  } catch {
    return {};
  }
}

export async function saveFsrsCard(card: FsrsCardState): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getStudyDb();
    await db.put(STORE_CARDS, card);
  } catch {
    // Graceful no-op in restricted storage environments
  }
}

export async function replaceAllFsrsCards(cards: FsrsCardState[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getStudyDb();
  const tx = db.transaction(STORE_CARDS, 'readwrite');
  await tx.store.clear();
  for (const card of cards) {
    await tx.store.put(card);
  }
  await tx.done;
}

export async function bulkPutFsrsCards(cards: FsrsCardState[]): Promise<void> {
  if (typeof indexedDB === 'undefined' || cards.length === 0) return;
  const db = await getStudyDb();
  const tx = db.transaction(STORE_CARDS, 'readwrite');
  for (const card of cards) {
    await tx.store.put(card);
  }
  await tx.done;
}
