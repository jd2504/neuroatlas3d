import { openDB, type IDBPDatabase } from 'idb';
import {
  type Card,
  FSRSVersion,
  type Grade,
  Rating,
  State,
  createEmptyCard,
  fsrs,
  generatorParameters,
} from 'ts-fsrs';
import type { FsrsCardState, FsrsRating } from '../types/anatomy';
import { getCorrectStreak } from './studyLogic';

const DB_NAME = 'neuroatlas_study_db';
const DB_VERSION = 1;
const STORE_CARDS = 'fsrs_cards';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MIN_STABILITY_DAYS = 0.001;
export const MAX_STABILITY_DAYS = 3650;

/**
 * Published FSRS-6.0 scheduler configured for deterministic day-level intervals:
 * - enable_fuzz: false keeps interval preview labels and scheduled dueAt identical.
 * - enable_short_term: false keeps Again (1d) < Hard (2d) < Good (3d) < Easy (8d) and ensures
 *   spaced mastery (MASTERY_STREAK = 2) reflects multi-day recall rather than same-session taps.
 */
const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: false,
    enable_short_term: false,
    maximum_interval: MAX_STABILITY_DAYS,
  }),
);

export const FSRS_ALGORITHM_VERSION = FSRSVersion;

const RATING_MAP: Record<FsrsRating, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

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

function toTsFsrsCard(card: FsrsCardState, now: number): Card {
  if (card.reps === 0 || card.lastReviewedAt === null) {
    return createEmptyCard(new Date(now));
  }
  const elapsedDays = Math.max(0, (now - card.lastReviewedAt) / DAY_MS);
  const scheduledDays = Math.max(1, Math.round((card.dueAt - card.lastReviewedAt) / DAY_MS));
  return {
    due: new Date(card.dueAt),
    stability: Math.max(MIN_STABILITY_DAYS, Math.min(MAX_STABILITY_DAYS, card.stability)),
    difficulty: Math.max(1, Math.min(10, card.difficulty)),
    elapsed_days: elapsedDays,
    scheduled_days: scheduledDays,
    learning_steps: 0,
    reps: card.reps,
    lapses: card.lapses,
    state: State.Review,
    // ts-fsrs throws on a review dated after `now` (device clock corrected, or a restored backup).
    last_review: new Date(Math.min(card.lastReviewedAt, now)),
  };
}

/**
 * Schedules a card using the published ts-fsrs (FSRS-6.0) algorithm while preserving the
 * existing FsrsCardState IndexedDB and NeuroAtlasBackupV1 schema.
 */
export function scheduleFsrsCard(
  card: FsrsCardState,
  rating: FsrsRating,
  now = Date.now(),
): FsrsCardState {
  const { card: next } = scheduler.next(toTsFsrsCard(card, now), new Date(now), RATING_MAP[rating]);

  // Repeating a card before it is due is practice, not evidence of recall, so it adds no streak.
  const priorStreak = getCorrectStreak(card);
  const wasDue = card.reps === 0 || now >= card.dueAt;
  const correctStreak = rating === 1 ? 0 : rating >= 3 && wasDue ? priorStreak + 1 : priorStreak;

  // Record every Again miss as a lapse (including first-seen misses) to match study UI/test semantics.
  const lapses = rating === 1 ? Math.max(card.lapses + 1, next.lapses) : next.lapses;

  return {
    structureId: card.structureId,
    // Stored unrounded: rounding shifts later intervals away from the published algorithm.
    stability: Math.max(MIN_STABILITY_DAYS, Math.min(MAX_STABILITY_DAYS, next.stability)),
    difficulty: next.difficulty,
    reps: next.reps,
    lapses,
    dueAt: next.due.getTime(),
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
