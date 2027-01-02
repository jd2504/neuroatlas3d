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

let prevRow = new Uint16Array(64);
let currRow = new Uint16Array(64);

/** Edit distance, or Infinity as soon as it is certain to exceed `limit`. */
export function levenshteinDistance(a: string, b: string, limit = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return Infinity;
  if (b.length >= prevRow.length) {
    prevRow = new Uint16Array(b.length * 2);
    currRow = new Uint16Array(b.length * 2);
  }
  for (let j = 0; j <= b.length; j++) prevRow[j] = j;

  for (let i = 1; i <= a.length; i++) {
    const ch = a.charCodeAt(i - 1);
    let best = i;
    currRow[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = ch === b.charCodeAt(j - 1) ? 0 : 1;
      const d = Math.min(prevRow[j] + 1, currRow[j - 1] + 1, prevRow[j - 1] + cost);
      currRow[j] = d;
      if (d < best) best = d;
    }
    if (best > limit) return Infinity;
    [prevRow, currRow] = [currRow, prevRow];
  }
  const distance = prevRow[b.length];
  return distance > limit ? Infinity : distance;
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

/** More slips than this are never accepted. */
const MAX_TYPOS = 3;

const LABELS = [...LABEL_OWNERS].map(([label, owners]) => ({ label, owners, sorted: words(label) }));

interface NearLabel {
  label: string;
  owners: Set<string>;
  distance: number;
}

let lastScan: { answer: string; near: NearLabel[] } | null = null;

/** Labels within MAX_TYPOS of the answer, ignoring word order. Does not depend on the target. */
function labelsNear(answer: string): NearLabel[] {
  if (lastScan?.answer === answer) return lastScan.near;
  const sorted = words(answer);
  const near: NearLabel[] = [];
  for (const { label, owners, sorted: labelSorted } of LABELS) {
    const distance = Math.min(
      levenshteinDistance(answer, label, MAX_TYPOS),
      levenshteinDistance(sorted, labelSorted, MAX_TYPOS),
    );
    if (distance <= MAX_TYPOS) near.push({ label, owners, distance });
  }
  lastScan = { answer, near };
  return near;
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

  const key = structureKey(structure);
  let ownDistance = Infinity;
  let ownLabel = structure.name;
  let otherDistance = Infinity;
  for (const { label, owners, distance } of labelsNear(answer)) {
    if (!owners.has(key)) {
      otherDistance = Math.min(otherDistance, distance);
    } else if (distance < ownDistance || (distance === ownDistance && owners.size === 1)) {
      ownDistance = distance;
      ownLabel = label;
    }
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
