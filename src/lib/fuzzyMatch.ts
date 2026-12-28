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
}

/**
 * Evaluates a free-text anatomical answer against a structure's primary name
 * and synonyms with typo tolerance and optional laterality forgiveness.
 */
export function evaluateAnatomyAnswer(
  userInput: string,
  structure: AtlasStructure,
): FuzzyMatchResult {
  const normalizedInput = normalizeAnatomyText(userInput);
  if (normalizedInput.length < 2) {
    return { isCorrect: false, matchedLabel: structure.name, similarity: 0 };
  }

  const candidates = [structure.name, ...structure.synonyms];
  let bestSimilarity = 0;
  let bestLabel = structure.name;

  for (const rawCandidate of candidates) {
    const normCand = normalizeAnatomyText(rawCandidate);
    const variants = [normCand, stripLaterality(normCand)].filter((v) => v.length >= 2);
    const inputVariants = [normalizedInput, stripLaterality(normalizedInput)].filter(
      (v) => v.length >= 2,
    );

    for (const cand of variants) {
      for (const inp of inputVariants) {
        if (inp === cand) {
          return { isCorrect: true, matchedLabel: rawCandidate, similarity: 1 };
        }
        const maxLen = Math.max(inp.length, cand.length);
        const dist = levenshteinDistance(inp, cand);
        const sim = 1 - dist / maxLen;
        if (sim > bestSimilarity) {
          bestSimilarity = sim;
          bestLabel = rawCandidate;
        }
      }
    }

    // Token subset check for multi-word names (e.g., "pons" for "Pons Varolii")
    const candTokens = stripLaterality(normCand)
      .split(' ')
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
    const inpTokens = stripLaterality(normalizedInput)
      .split(' ')
      .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
    if (
      candTokens.length > 0 &&
      inpTokens.length === candTokens.length &&
      candTokens.every((ct) =>
        inpTokens.some((it) => levenshteinDistance(it, ct) <= (ct.length >= 6 ? 2 : 1)),
      )
    ) {
      return { isCorrect: true, matchedLabel: rawCandidate, similarity: 0.92 };
    }
  }

  const threshold = normalizedInput.length <= 5 ? 0.8 : 0.78;
  return {
    isCorrect: bestSimilarity >= threshold,
    matchedLabel: bestLabel,
    similarity: Number(bestSimilarity.toFixed(2)),
  };
}

/**
 * Generates smart multiple-choice distractors prioritizing structures from the
 * same anatomical system or primary layer so quizzes feel medically authentic.
 */
export function generateSmartDistractors(
  target: AtlasStructure,
  catalog: AtlasStructure[],
  count = 3,
): AtlasStructure[] {
  const targetBase = stripLaterality(normalizeAnatomyText(target.name));
  const pool = catalog.filter((s) => {
    if (s.id === target.id) return false;
    // Avoid picking contralateral twin as a confusing distractor unless needed
    return stripLaterality(normalizeAnatomyText(s.name)) !== targetBase;
  });

  const sameSystem = pool.filter((s) => s.system === target.system);
  const sameLayer = pool.filter(
    (s) => s.layer === target.layer && s.system !== target.system,
  );
  const others = pool.filter((s) => s.layer !== target.layer);

  const ordered = [...sameSystem, ...sameLayer, ...others];
  return ordered.slice(0, count);
}
