import { STRUCTURE_BY_ID } from '../data/atlasCatalog';
import {
  bulkPutUserData,
  loadSavedViews,
  loadStructureNotes,
  replaceAllUserData,
} from './bookmarksDb';
import {
  bulkPutFsrsCards,
  loadAllFsrsCards,
  MAX_STABILITY_DAYS,
  MIN_STABILITY_DAYS,
  replaceAllFsrsCards,
} from './fsrs';
import { getTutorialSeenStatus, markTutorialSeen } from './localPreferences';
import type {
  AnatomicalSystemId,
  FsrsCardState,
  LayerVisibilityMode,
  SavedCameraView,
  ShadingMode,
  SliceAxis,
  StructureNote,
  SubscriptionTier,
} from '../types/anatomy';

export const BACKUP_APP_ID = 'neuroatlas-3d' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB

export interface BackupPreferences {
  shadingMode?: ShadingMode;
  ghostOpacity?: number;
  tutorialCompleted?: boolean;
}

export interface NeuroAtlasBackupData {
  fsrsCards: FsrsCardState[];
  savedViews: SavedCameraView[];
  structureNotes: StructureNote[];
  preferences?: BackupPreferences;
}

export interface NeuroAtlasBackupV1 {
  app: typeof BACKUP_APP_ID;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  checksum: string;
  data: NeuroAtlasBackupData;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  warnings: string[];
  payload?: NeuroAtlasBackupV1;
}

export type BackupRestoreMode = 'merge' | 'replace';

export interface BackupRestoreDeps {
  loadFsrs?: typeof loadAllFsrsCards;
  loadViews?: typeof loadSavedViews;
  loadNotes?: typeof loadStructureNotes;
  replaceFsrs?: typeof replaceAllFsrsCards;
  putFsrs?: typeof bulkPutFsrsCards;
  replaceUserData?: typeof replaceAllUserData;
  putUserData?: typeof bulkPutUserData;
}

export interface BackupRestoreSummary {
  mode: BackupRestoreMode;
  fsrsCards: Record<string, FsrsCardState>;
  savedViews: SavedCameraView[];
  structureNotes: Record<string, StructureNote>;
  appliedPreferences: BackupPreferences;
  warnings: string[];
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_LAYER_MODES = new Set<LayerVisibilityMode>(['solid', 'ghost', 'hidden']);
const VALID_SHADING_MODES = new Set<ShadingMode>(['atlas', 'tissue', 'colorblind']);
const VALID_SLICE_AXES = new Set<SliceAxis>(['none', 'axial', 'coronal', 'sagittal']);
const ALL_SYSTEM_KEYS: AnatomicalSystemId[] = [
  'cortex_lobe',
  'brainstem_cerebellum',
  'cranial_nerves',
  'diencephalon',
  'thalamic_nuclei',
  'basal_ganglia',
  'limbic',
  'ventricles',
  'white_matter',
  'vasculature',
];

/**
 * Pure-TS synchronous SHA-256 hex digest (works on non-HTTPS LAN & Node Vitest without WebCrypto).
 */
export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = H[0];
    let b = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H, (n) => n.toString(16).padStart(8, '0')).join('');
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  const entries = keys
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify((value as Record<string, unknown>)[k])}`);
  return `{${entries.join(',')}}`;
}

export function computeBackupChecksum(data: NeuroAtlasBackupData): string {
  return `sha256:${sha256Hex(canonicalStringify(data))}`;
}

export function createBackupPayload(params: {
  fsrsCards: Record<string, FsrsCardState>;
  savedViews: SavedCameraView[];
  structureNotes: Record<string, StructureNote>;
  shadingMode: ShadingMode;
  ghostOpacity: number;
}): NeuroAtlasBackupV1 {
  const data: NeuroAtlasBackupData = {
    fsrsCards: Object.values(params.fsrsCards).sort((a, b) =>
      a.structureId.localeCompare(b.structureId),
    ),
    savedViews: params.savedViews
      .filter((v) => !v.isBuiltIn)
      .sort((a, b) => a.id.localeCompare(b.id)),
    structureNotes: Object.values(params.structureNotes).sort((a, b) =>
      a.structureId.localeCompare(b.structureId),
    ),
    preferences: {
      shadingMode: params.shadingMode,
      ghostOpacity: Number(Math.min(0.65, Math.max(0.06, params.ghostOpacity)).toFixed(2)),
      tutorialCompleted: getTutorialSeenStatus() === 'completed',
    },
  };

  return {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    checksum: computeBackupChecksum(data),
    data,
  };
}

export function serializeBackup(payload: NeuroAtlasBackupV1): string {
  return JSON.stringify(payload, null, 2);
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isFiniteVec3(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function containsPrototypePollution(raw: string): boolean {
  // Fast check on raw JSON keys (handles escaped or unescaped "__proto__", "constructor", "prototype")
  return /"(?:__proto__|constructor|prototype)"\s*:/i.test(raw);
}

function walkForForbiddenKeys(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => walkForForbiddenKeys(item));
  }
  if (isPlainRecord(value)) {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (walkForForbiddenKeys(value[key])) return true;
    }
  }
  return false;
}

export function parseAndValidateBackup(rawJson: string): BackupValidationResult {
  const byteSize = new TextEncoder().encode(rawJson).length;
  if (byteSize === 0) {
    return { valid: false, error: 'Backup JSON is empty.', warnings: [] };
  }
  if (byteSize > MAX_BACKUP_BYTES) {
    return {
      valid: false,
      error: `Backup exceeds the 5 MB safety limit (${(byteSize / (1024 * 1024)).toFixed(2)} MB).`,
      warnings: [],
    };
  }
  if (containsPrototypePollution(rawJson)) {
    return {
      valid: false,
      error: 'Backup rejected: contains disallowed prototype-polluting keys.',
      warnings: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, error: 'Malformed JSON file. Please check the backup contents.', warnings: [] };
  }

  if (!isPlainRecord(parsed) || walkForForbiddenKeys(parsed)) {
    return { valid: false, error: 'Backup root must be a valid JSON object.', warnings: [] };
  }

  if (parsed.app !== BACKUP_APP_ID) {
    return {
      valid: false,
      error: `Unsupported backup source "${String(parsed.app ?? 'unknown')}". Expected "${BACKUP_APP_ID}".`,
      warnings: [],
    };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion)}). Only v1 is supported.`,
      warnings: [],
    };
  }

  if (typeof parsed.checksum !== 'string' || !parsed.checksum.startsWith('sha256:')) {
    return { valid: false, error: 'Backup checksum is missing or invalid.', warnings: [] };
  }

  if (!isPlainRecord(parsed.data)) {
    return { valid: false, error: 'Backup "data" section is missing.', warnings: [] };
  }

  const rawData = parsed.data as unknown as NeuroAtlasBackupData;
  const expectedChecksum = computeBackupChecksum(rawData);
  if (parsed.checksum !== expectedChecksum) {
    return {
      valid: false,
      error: 'Backup checksum verification failed. File may have been modified or corrupted.',
      warnings: [],
    };
  }

  const warnings: string[] = [];

  if (!Array.isArray(rawData.fsrsCards) || !Array.isArray(rawData.savedViews) || !Array.isArray(rawData.structureNotes)) {
    return {
      valid: false,
      error: 'Backup arrays (fsrsCards, savedViews, structureNotes) must be valid lists.',
      warnings: [],
    };
  }

  // Validate FSRS cards
  const validCards: FsrsCardState[] = [];
  for (const item of rawData.fsrsCards) {
    if (!isPlainRecord(item) || typeof item.structureId !== 'string') {
      warnings.push('Skipped malformed FSRS card entry.');
      continue;
    }
    if (!STRUCTURE_BY_ID[item.structureId]) {
      warnings.push(`Skipped FSRS card for unknown structure "${item.structureId}".`);
      continue;
    }
    if (
      typeof item.stability !== 'number' ||
      !Number.isFinite(item.stability) ||
      typeof item.difficulty !== 'number' ||
      !Number.isFinite(item.difficulty) ||
      typeof item.reps !== 'number' ||
      typeof item.lapses !== 'number' ||
      typeof item.dueAt !== 'number'
    ) {
      warnings.push(`Skipped invalid FSRS metrics for "${item.structureId}".`);
      continue;
    }
    validCards.push({
      structureId: item.structureId,
      stability: Math.max(MIN_STABILITY_DAYS, Math.min(MAX_STABILITY_DAYS, item.stability)),
      difficulty: Math.max(1, Math.min(10, item.difficulty)),
      reps: Math.max(0, Math.floor(item.reps)),
      lapses: Math.max(0, Math.floor(item.lapses)),
      dueAt: item.dueAt,
      lastReviewedAt: typeof item.lastReviewedAt === 'number' ? item.lastReviewedAt : null,
      ...(typeof item.correctStreak === 'number' && Number.isFinite(item.correctStreak)
        ? { correctStreak: Math.max(0, Math.floor(item.correctStreak)) }
        : {}),
    });
  }

  // Validate Saved Views
  const validViews: SavedCameraView[] = [];
  for (const item of rawData.savedViews) {
    if (!isPlainRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
      warnings.push('Skipped malformed saved view entry.');
      continue;
    }
    if (item.isBuiltIn === true) {
      warnings.push(`Skipped built-in curated view "${item.name}".`);
      continue;
    }
    if (
      !isPlainRecord(item.camera) ||
      !isFiniteVec3(item.camera.position) ||
      !isFiniteVec3(item.camera.target) ||
      !isPlainRecord(item.layers) ||
      !VALID_LAYER_MODES.has(item.layers.cortical as LayerVisibilityMode) ||
      !VALID_LAYER_MODES.has(item.layers.midbrain as LayerVisibilityMode) ||
      !VALID_LAYER_MODES.has(item.layers.deep as LayerVisibilityMode) ||
      !isPlainRecord(item.systems) ||
      !isPlainRecord(item.hemispheres) ||
      !VALID_SLICE_AXES.has(item.sliceAxis as SliceAxis)
    ) {
      warnings.push(`Skipped invalid saved view "${item.name}".`);
      continue;
    }
    const cleanSystems = Object.fromEntries(
      ALL_SYSTEM_KEYS.map((k) => [k, Boolean((item.systems as Record<string, unknown>)[k])]),
    ) as Record<AnatomicalSystemId, boolean>;
    const cleanSelectedId =
      typeof item.selectedId === 'string' && STRUCTURE_BY_ID[item.selectedId]
        ? item.selectedId
        : null;
    validViews.push({
      id: item.id,
      name: item.name.slice(0, 120),
      description: typeof item.description === 'string' ? item.description.slice(0, 300) : '',
      isBuiltIn: false,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      camera: {
        position: [...item.camera.position],
        target: [...item.camera.target],
      },
      layers: {
        cortical: item.layers.cortical as LayerVisibilityMode,
        midbrain: item.layers.midbrain as LayerVisibilityMode,
        deep: item.layers.deep as LayerVisibilityMode,
      },
      systems: cleanSystems,
      hemispheres: {
        left: Boolean(item.hemispheres.left),
        right: Boolean(item.hemispheres.right),
      },
      shadingMode: VALID_SHADING_MODES.has(item.shadingMode as ShadingMode)
        ? (item.shadingMode as ShadingMode)
        : undefined,
      sliceAxis: item.sliceAxis as SliceAxis,
      sliceOffset:
        typeof item.sliceOffset === 'number' && Number.isFinite(item.sliceOffset)
          ? Math.max(-0.75, Math.min(0.75, item.sliceOffset))
          : 0,
      sliceFlip: Boolean(item.sliceFlip),
      selectedId: cleanSelectedId,
    });
  }

  // Validate Structure Notes
  const validNotes: StructureNote[] = [];
  for (const item of rawData.structureNotes) {
    if (!isPlainRecord(item) || typeof item.structureId !== 'string') {
      warnings.push('Skipped malformed note entry.');
      continue;
    }
    if (!STRUCTURE_BY_ID[item.structureId]) {
      warnings.push(`Skipped note for unknown structure "${item.structureId}".`);
      continue;
    }
    validNotes.push({
      structureId: item.structureId,
      bookmarked: Boolean(item.bookmarked),
      note: typeof item.note === 'string' ? item.note.slice(0, 4000) : '',
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    });
  }

  // Validate optional preferences (NEVER read tier from backup!)
  const cleanPrefs: BackupPreferences = {};
  if (isPlainRecord(rawData.preferences)) {
    if (VALID_SHADING_MODES.has(rawData.preferences.shadingMode as ShadingMode)) {
      cleanPrefs.shadingMode = rawData.preferences.shadingMode as ShadingMode;
    }
    if (
      typeof rawData.preferences.ghostOpacity === 'number' &&
      Number.isFinite(rawData.preferences.ghostOpacity)
    ) {
      cleanPrefs.ghostOpacity = Math.min(0.65, Math.max(0.06, rawData.preferences.ghostOpacity));
    }
    if (typeof rawData.preferences.tutorialCompleted === 'boolean') {
      cleanPrefs.tutorialCompleted = rawData.preferences.tutorialCompleted;
    }
  }

  return {
    valid: true,
    warnings,
    payload: {
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      checksum: parsed.checksum,
      data: {
        fsrsCards: validCards,
        savedViews: validViews,
        structureNotes: validNotes,
        preferences: cleanPrefs,
      },
    },
  };
}

/**
 * Applies a validated backup across both IndexedDB databases with cross-DB rollback protection.
 */
export async function applyBackupImport(
  payload: NeuroAtlasBackupV1,
  mode: BackupRestoreMode,
  currentTier: SubscriptionTier,
  deps: BackupRestoreDeps = {},
): Promise<BackupRestoreSummary> {
  const loadFsrs = deps.loadFsrs ?? loadAllFsrsCards;
  const loadViews = deps.loadViews ?? loadSavedViews;
  const loadNotes = deps.loadNotes ?? loadStructureNotes;
  const replaceFsrs = deps.replaceFsrs ?? replaceAllFsrsCards;
  const putFsrs = deps.putFsrs ?? bulkPutFsrsCards;
  const replaceUser = deps.replaceUserData ?? replaceAllUserData;
  const putUser = deps.putUserData ?? bulkPutUserData;

  const warnings: string[] = [];

  // Snapshot both DBs before writing so DB 1 can roll back if DB 2 fails
  const [prevFsrsMap, prevViews, prevNotesMap] = await Promise.all([
    loadFsrs(),
    loadViews(),
    loadNotes(),
  ]);

  let nextFsrsMap: Record<string, FsrsCardState>;
  let nextViews: SavedCameraView[];
  let nextNotesMap: Record<string, StructureNote>;

  if (mode === 'replace') {
    nextFsrsMap = Object.fromEntries(payload.data.fsrsCards.map((c) => [c.structureId, c]));
    nextViews = [...payload.data.savedViews].sort((a, b) => b.createdAt - a.createdAt);
    nextNotesMap = Object.fromEntries(payload.data.structureNotes.map((n) => [n.structureId, n]));

    await replaceFsrs(Object.values(nextFsrsMap));
    try {
      await replaceUser(nextViews, Object.values(nextNotesMap));
    } catch (err) {
      // Cross-DB rollback of DB 1
      await replaceFsrs(Object.values(prevFsrsMap));
      throw err;
    }
  } else {
    // Merge: prefer more recently reviewed FSRS card, newer structure note, union saved views by ID
    nextFsrsMap = { ...prevFsrsMap };
    const cardsToPut: FsrsCardState[] = [];
    for (const incoming of payload.data.fsrsCards) {
      const existing = nextFsrsMap[incoming.structureId];
      if (
        !existing ||
        (incoming.lastReviewedAt ?? 0) >= (existing.lastReviewedAt ?? 0)
      ) {
        nextFsrsMap[incoming.structureId] = incoming;
        cardsToPut.push(incoming);
      }
    }

    const viewById = new Map<string, SavedCameraView>(prevViews.map((v) => [v.id, v]));
    const viewsToPut: SavedCameraView[] = [];
    for (const incoming of payload.data.savedViews) {
      const existing = viewById.get(incoming.id);
      if (!existing || incoming.createdAt >= existing.createdAt) {
        viewById.set(incoming.id, incoming);
        viewsToPut.push(incoming);
      }
    }
    nextViews = Array.from(viewById.values()).sort((a, b) => b.createdAt - a.createdAt);

    nextNotesMap = { ...prevNotesMap };
    const notesToPut: StructureNote[] = [];
    for (const incoming of payload.data.structureNotes) {
      const existing = nextNotesMap[incoming.structureId];
      if (!existing || incoming.updatedAt >= existing.updatedAt) {
        nextNotesMap[incoming.structureId] = incoming;
        notesToPut.push(incoming);
      }
    }

    await putFsrs(cardsToPut);
    try {
      await putUser(viewsToPut, notesToPut);
    } catch (err) {
      // Cross-DB rollback of DB 1 to exact pre-commit state
      await replaceFsrs(Object.values(prevFsrsMap));
      throw err;
    }
  }

  // Apply safe preferences while strictly enforcing current tier
  const rawPrefs = payload.data.preferences ?? {};
  const appliedPreferences: BackupPreferences = {};
  if (rawPrefs.shadingMode) {
    if (rawPrefs.shadingMode === 'tissue' && currentTier === 'free') {
      appliedPreferences.shadingMode = 'atlas';
      warnings.push('Downgraded imported Realistic Tissue shading to Atlas for Free tier.');
    } else {
      appliedPreferences.shadingMode = rawPrefs.shadingMode;
    }
  }
  if (typeof rawPrefs.ghostOpacity === 'number') {
    appliedPreferences.ghostOpacity = Math.min(0.65, Math.max(0.06, rawPrefs.ghostOpacity));
  }
  if (rawPrefs.tutorialCompleted === true) {
    appliedPreferences.tutorialCompleted = true;
    markTutorialSeen('completed');
  }

  return {
    mode,
    fsrsCards: nextFsrsMap,
    savedViews: nextViews,
    structureNotes: nextNotesMap,
    appliedPreferences,
    warnings,
  };
}
