import { ATLAS_STRUCTURES } from '../data/atlasCatalog';
import type { AtlasStructure } from '../types/anatomy';

const STOP_WORDS = new Set(['the', 'of', 'and', 'area', 'region', 'gland']);

export function normalizeAnatomyText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[()[\],.;:/_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLaterality(text: string): string {
  return text
    .replace(/\b(left|right|bilateral|sinister|dexter|l|r)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export interface FuzzyMatchResult {
  isCorrect: boolean;
  matchedLabel: string;
  similarity: number;
  reason?: 'too_general' | 'wrong_side' | 'other_structure' | 'no_match';
}

const words = (text: string) =>
  text.split(' ').filter((t) => t && !STOP_WORDS.has(t)).sort().join(' ');

/** Name and synonyms without side words. Names like "Precentral Gyrus (M1)" also match on either part. */
function labelsOf(structure: AtlasStructure): string[] {
  const raw = [structure.name, ...structure.synonyms];
  const split = raw.flatMap((r) => [
    r,
    r.replace(/\([^)]*\)/g, ' '),
    ...[...r.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]),
    ...r.split(/ [\u2014/&] /),
  ]);
  return [...new Set(split.map((r) => stripLaterality(normalizeAnatomyText(r))).filter((l) => l.length >= 2))];
}

const structureKey = (s: AtlasStructure) => stripLaterality(normalizeAnatomyText(s.name));

/** Every accepted label in the atlas, with the structures (ignoring side) that carry it. */
const LABEL_OWNERS = (() => {
  const owners = new Map<string, Set<string>>();
  for (const s of ATLAS_STRUCTURES) {
    for (const label of labelsOf(s)) {
      if (!owners.has(label)) owners.set(label, new Set());
      owners.get(label)!.add(structureKey(s));
    }
  }
  return owners;
})();

/** More slips than this are never accepted, so longer length gaps need no comparison. */
const MAX_TYPOS = 3;
const SORTED_WORDS = new Map([...LABEL_OWNERS.keys()].map((label) => [label, words(label)]));

/** Edit distance ignoring word order, or Infinity when it must exceed MAX_TYPOS. */
function typoDistance(answer: string, answerWords: string, label: string): number {
  const labelWords = SORTED_WORDS.get(label)!;
  const near = (a: string, b: string) =>
    Math.abs(a.length - b.length) <= MAX_TYPOS ? levenshteinDistance(a, b) : Infinity;
  return Math.min(near(answer, label), near(answerWords, labelWords));
}

/** Roughly one slip per six letters; short names and abbreviations must be exact. */
const allowedTypos = (label: string) => (label.length < 5 ? 0 : Math.min(MAX_TYPOS, Math.ceil(label.length / 6)));

function statedSide(text: string): 'left' | 'right' | null {
  const left = /\b(left|l|sinister)\b/.test(text);
  const right = /\b(right|r|dexter)\b/.test(text);
  return left === right ? null : left ? 'left' : 'right';
}

/**
 * Grades a typed answer. Small typos and a missing side are accepted. An answer is wrong when it
 * names another structure at least as closely ("superior" for "inferior" colliculus), names a group
 * the target merely belongs to ("frontal lobe"), or states the wrong side.
 */
export function evaluateAnatomyAnswer(
  userInput: string,
  structure: AtlasStructure,
): FuzzyMatchResult {
  const typed = normalizeAnatomyText(userInput);
  const answer = stripLaterality(typed);
  const fail = (reason: FuzzyMatchResult['reason'], similarity = 0): FuzzyMatchResult => ({
    isCorrect: false,
    matchedLabel: structure.name,
    similarity,
    reason,
  });
  if (answer.length < 2) return fail('no_match');

  const answerWords = words(answer);
  const own = new Set(labelsOf(structure));
  const key = structureKey(structure);
  let ownDistance = Infinity;
  let ownLabel = structure.name;
  let otherDistance = Infinity;
  for (const [label, owners] of LABEL_OWNERS) {
    const d = typoDistance(answer, answerWords, label);
    if (own.has(label) && (d < ownDistance || (d === ownDistance && owners.size === 1))) {
      ownDistance = d;
      ownLabel = label;
    }
    if (!owners.has(key)) otherDistance = Math.min(otherDistance, d);
  }

  if (ownDistance === Infinity) return fail('no_match');
  const similarity = Number(Math.max(0, 1 - ownDistance / Math.max(answer.length, ownLabel.length)).toFixed(2));
  if (ownDistance > allowedTypos(ownLabel)) return fail('no_match', similarity);
  if (otherDistance <= ownDistance) return fail('other_structure', similarity);
  if ((LABEL_OWNERS.get(ownLabel)?.size ?? 1) > 1) return fail('too_general', similarity);

  const side = statedSide(typed);
  if (side && structure.hemisphere !== 'midline' && side !== structure.hemisphere) {
    return fail('wrong_side', similarity);
  }
  return { isCorrect: true, matchedLabel: ownLabel, similarity };
}

/** Smallest pool the wrong answers are drawn from, so choices vary between questions. */
const MIN_DISTRACTOR_POOL = 8;

function shuffled<T>(items: T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks wrong answers at random from the structures closest to the target, preferring its own
 * system and then its layer. Options never include the target's left/right twin, and never sit on
 * the opposite side, so laterality cannot give the answer away.
 */
export function generateSmartDistractors(
  target: AtlasStructure,
  catalog: AtlasStructure[],
  count = 3,
  random: () => number = Math.random,
): AtlasStructure[] {
  const baseName = (s: AtlasStructure) => stripLaterality(normalizeAnatomyText(s.name));
  const distance = (s: AtlasStructure) =>
    Math.hypot(...s.cameraFocus.target.map((v, i) => v - target.cameraFocus.target[i]));
  const side = target.hemisphere === 'midline' ? 'left' : target.hemisphere;

  const usable = catalog
    .filter((s) => s.id !== target.id && baseName(s) !== baseName(target))
    .filter((s) => s.hemisphere === 'midline' || s.hemisphere === side)
    .sort((a, b) => distance(a) - distance(b));

  const sameSystem = usable.filter((s) => s.system === target.system);
  const sameLayer = usable.filter((s) => s.layer === target.layer && s.system !== target.system);
  const others = usable.filter((s) => s.layer !== target.layer);

  const poolSize = Math.max(MIN_DISTRACTOR_POOL, count);
  const pool = [...sameSystem, ...sameLayer, ...others].slice(0, poolSize);
  return shuffled(pool, random).slice(0, count);
}
