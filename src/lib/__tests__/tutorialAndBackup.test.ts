import { describe, expect, it, vi } from 'vitest';
import {
  MAX_BACKUP_BYTES,
  applyBackupImport,
  computeBackupChecksum,
  createBackupPayload,
  parseAndValidateBackup,
  serializeBackup,
} from '../backupRestore';
import { createInitialCard, scheduleFsrsCard } from '../fsrs';
import {
  getTutorialSeenStatus,
  hasSeenTutorial,
  markTutorialSeen,
  resetTutorialSeen,
} from '../localPreferences';
import type { FsrsCardState, SavedCameraView, StructureNote } from '../../types/anatomy';

function makeView(id: string, createdAt: number, isBuiltIn = false): SavedCameraView {
  return {
    id,
    name: `View ${id}`,
    description: 'Saved test view',
    isBuiltIn,
    createdAt,
    camera: { position: [-2.0, 0.5, 2.2], target: [0, 0, 0] },
    layers: { cortical: 'ghost', midbrain: 'solid', deep: 'solid' },
    systems: {
      cortex_lobe: true,
      brainstem_cerebellum: true,
      cranial_nerves: true,
      diencephalon: true,
      thalamic_nuclei: false,
      basal_ganglia: true,
      limbic: true,
      ventricles: true,
      white_matter: false,
      vasculature: false,
    },
    hemispheres: { left: true, right: true },
    shadingMode: 'atlas',
    sliceAxis: 'none',
    sliceOffset: 0,
    sliceFlip: false,
    selectedId: 'L_deep_hippocampus',
  };
}

describe('Phase 3 M4 — First-Run Tutorial & Offline JSON Backup/Restore', () => {
  it('safely persists and resets tutorial completion state in localPreferences', () => {
    resetTutorialSeen();
    expect(hasSeenTutorial()).toBe(false);
    expect(getTutorialSeenStatus()).toBeNull();

    // Node environment without window.localStorage should not throw
    expect(() => markTutorialSeen('completed')).not.toThrow();
  });

  it('round-trips a checksum-verified NeuroAtlasBackupV1 envelope cleanly', () => {
    const first = scheduleFsrsCard(createInitialCard('L_deep_hippocampus', 1000), 3, 1000);
    const card = scheduleFsrsCard(first, 3, first.dueAt);
    expect(card.correctStreak).toBe(2);
    const view = makeView('user_view_1', 2000);
    const note: StructureNote = {
      structureId: 'L_deep_hippocampus',
      bookmarked: true,
      note: 'Papez circuit memory consolidation hub',
      updatedAt: 3000,
    };

    const payload = createBackupPayload({
      fsrsCards: { [card.structureId]: card },
      savedViews: [view, makeView('builtin_view', 1500, true)],
      structureNotes: { [note.structureId]: note },
      shadingMode: 'tissue',
      ghostOpacity: 0.3,
    });

    // Built-in views excluded from export
    expect(payload.data.savedViews).toHaveLength(1);
    expect(payload.checksum.startsWith('sha256:')).toBe(true);

    const raw = serializeBackup(payload);
    const parsed = parseAndValidateBackup(raw);
    expect(parsed.valid).toBe(true);
    expect(parsed.warnings).toHaveLength(0);
    expect(parsed.payload?.data.fsrsCards).toHaveLength(1);
    expect(parsed.payload?.data.fsrsCards[0].correctStreak).toBe(2);
    expect(parsed.payload?.data.savedViews).toHaveLength(1);
    expect(parsed.payload?.data.structureNotes[0].note).toContain('Papez');
  });

  it('rejects tampered checksums, prototype-polluting keys, wrong schema, and oversized payloads', () => {
    const payload = createBackupPayload({
      fsrsCards: {},
      savedViews: [],
      structureNotes: {},
      shadingMode: 'atlas',
      ghostOpacity: 0.25,
    });

    // Tampered data with original checksum
    const tampered = serializeBackup(payload).replace('"ghostOpacity": 0.25', '"ghostOpacity": 0.5');
    expect(parseAndValidateBackup(tampered).valid).toBe(false);

    // Prototype pollution
    const polluted = `{"app":"neuroatlas-3d","schemaVersion":1,"checksum":"sha256:00","data":{"__proto__":{"isAdmin":true}}}`;
    const pollutedRes = parseAndValidateBackup(polluted);
    expect(pollutedRes.valid).toBe(false);
    expect(pollutedRes.error).toMatch(/prototype/i);

    // Unsupported schema version
    const wrongVer = JSON.stringify({ ...payload, schemaVersion: 99 });
    expect(parseAndValidateBackup(wrongVer).valid).toBe(false);

    // Oversized (> 5 MB)
    const huge = ' '.repeat(MAX_BACKUP_BYTES + 16);
    expect(parseAndValidateBackup(huge).valid).toBe(false);
  });

  it('filters unknown structureIds and isBuiltIn views with clear warnings', () => {
    const badData = {
      fsrsCards: [
        createInitialCard('L_deep_hippocampus', 1000),
        createInitialCard('NON_EXISTENT_STRUCTURE_999', 1000),
      ],
      savedViews: [makeView('builtin_hack', 1000, true), makeView('valid_user_view', 2000, false)],
      structureNotes: [
        { structureId: 'UNKNOWN_NODE', bookmarked: true, note: 'ignore me', updatedAt: 1000 },
      ],
      preferences: { shadingMode: 'tissue' as const, ghostOpacity: 0.4 },
    };

    const envelope = {
      app: 'neuroatlas-3d' as const,
      schemaVersion: 1 as const,
      exportedAt: new Date().toISOString(),
      checksum: computeBackupChecksum(badData),
      data: badData,
    };

    const res = parseAndValidateBackup(JSON.stringify(envelope));
    expect(res.valid).toBe(true);
    expect(res.payload?.data.fsrsCards).toHaveLength(1);
    expect(res.payload?.data.savedViews).toHaveLength(1);
    expect(res.payload?.data.structureNotes).toHaveLength(0);
    expect(res.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('supports Merge vs Replace, protects Free tier from Tissue shading, and rolls back DB 1 if DB 2 fails', async () => {
    let dbFsrs: Record<string, FsrsCardState> = {
      L_deep_hippocampus: scheduleFsrsCard(createInitialCard('L_deep_hippocampus', 5000), 4, 5000),
    };
    let dbViews: SavedCameraView[] = [makeView('existing_view', 1000)];
    let dbNotes: Record<string, StructureNote> = {
      L_deep_hippocampus: {
        structureId: 'L_deep_hippocampus',
        bookmarked: true,
        note: 'Existing newer note',
        updatedAt: 9000,
      },
    };

    const deps = {
      loadFsrs: async () => ({ ...dbFsrs }),
      loadViews: async () => [...dbViews],
      loadNotes: async () => ({ ...dbNotes }),
      replaceFsrs: async (cards: FsrsCardState[]) => {
        dbFsrs = Object.fromEntries(cards.map((c) => [c.structureId, c]));
      },
      putFsrs: async (cards: FsrsCardState[]) => {
        for (const c of cards) dbFsrs[c.structureId] = c;
      },
      replaceUserData: async (views: SavedCameraView[], notes: StructureNote[]) => {
        dbViews = [...views];
        dbNotes = Object.fromEntries(notes.map((n) => [n.structureId, n]));
      },
      putUserData: async (views: SavedCameraView[], notes: StructureNote[]) => {
        const map = new Map(dbViews.map((v) => [v.id, v]));
        for (const v of views) map.set(v.id, v);
        dbViews = Array.from(map.values());
        for (const n of notes) dbNotes[n.structureId] = n;
      },
    };

    const incomingBackup = createBackupPayload({
      fsrsCards: {
        L_deep_hippocampus: scheduleFsrsCard(createInitialCard('L_deep_hippocampus', 1000), 1, 1000),
        L_deep_amygdala: scheduleFsrsCard(createInitialCard('L_deep_amygdala', 6000), 3, 6000),
      },
      savedViews: [makeView('imported_view', 4000)],
      structureNotes: {
        L_deep_hippocampus: {
          structureId: 'L_deep_hippocampus',
          bookmarked: false,
          note: 'Older note should not overwrite in merge',
          updatedAt: 2000,
        },
      },
      shadingMode: 'tissue',
      ghostOpacity: 0.35,
    });

    // 1. Merge on Free tier: keeps newer local hippocampus card/note, adds amygdala & imported_view, downgrades tissue -> atlas
    const merged = await applyBackupImport(incomingBackup, 'merge', 'free', deps);
    expect(merged.fsrsCards.L_deep_hippocampus.lastReviewedAt).toBe(5000);
    expect(merged.fsrsCards.L_deep_amygdala).toBeDefined();
    expect(merged.savedViews.map((v) => v.id)).toEqual(['imported_view', 'existing_view']);
    expect(merged.structureNotes.L_deep_hippocampus.note).toBe('Existing newer note');
    expect(merged.appliedPreferences.shadingMode).toBe('atlas');
    expect(merged.warnings.some((w) => /Free tier/i.test(w))).toBe(true);

    // 2. Cross-DB rollback test: fail DB 2 during Replace and verify DB 1 is restored to pre-commit snapshot
    const snapshotBeforeFailure = { ...dbFsrs };
    const failingDeps = {
      ...deps,
      replaceUserData: vi.fn(async () => {
        throw new Error('Simulated QuotaExceededError on DB 2');
      }),
    };

    await expect(
      applyBackupImport(incomingBackup, 'replace', 'pro', failingDeps),
    ).rejects.toThrow(/QuotaExceededError/);

    // DB 1 was rolled back cleanly
    expect(dbFsrs).toEqual(snapshotBeforeFailure);
  });
});
