import { openDB, type IDBPDatabase } from 'idb';
import type { SavedCameraView, StructureNote } from '../types/anatomy';

const DB_NAME = 'neuroatlas_user_data_v1';
const DB_VERSION = 2;
const STORE_VIEWS = 'saved_views';
const STORE_NOTES = 'structure_notes';

/** Views saved before v2 were framed on the mirrored model; negating X keeps the same framing. */
export function migrateMirroredView(view: SavedCameraView): SavedCameraView {
  const flip = ([x, y, z]: [number, number, number]): [number, number, number] => [-x, y, z];
  return {
    ...view,
    camera: { position: flip(view.camera.position), target: flip(view.camera.target) },
  };
}

let userDbPromise: Promise<IDBPDatabase> | null = null;

function getUserDb(): Promise<IDBPDatabase> {
  if (!userDbPromise) {
    userDbPromise = openDB(DB_NAME, DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains(STORE_VIEWS)) {
          db.createObjectStore(STORE_VIEWS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_NOTES)) {
          db.createObjectStore(STORE_NOTES, { keyPath: 'structureId' });
        }
        if (oldVersion === 1) {
          const store = tx.objectStore(STORE_VIEWS);
          for (const view of (await store.getAll()) as SavedCameraView[]) {
            await store.put(migrateMirroredView(view));
          }
        }
      },
    });
  }
  return userDbPromise;
}

export async function loadSavedViews(): Promise<SavedCameraView[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await getUserDb();
    const list = (await db.getAll(STORE_VIEWS)) as SavedCameraView[];
    return list.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function putSavedView(view: SavedCameraView): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getUserDb();
    await db.put(STORE_VIEWS, view);
  } catch {
    // Graceful no-op in restricted storage environments
  }
}

export async function deleteSavedView(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getUserDb();
    await db.delete(STORE_VIEWS, id);
  } catch {
    // Graceful no-op
  }
}

export async function loadStructureNotes(): Promise<Record<string, StructureNote>> {
  if (typeof indexedDB === 'undefined') return {};
  try {
    const db = await getUserDb();
    const all = (await db.getAll(STORE_NOTES)) as StructureNote[];
    return Object.fromEntries(all.map((n) => [n.structureId, n]));
  } catch {
    return {};
  }
}

export async function putStructureNote(entry: StructureNote): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getUserDb();
    await db.put(STORE_NOTES, entry);
  } catch {
    // Graceful no-op
  }
}

export async function replaceAllUserData(
  views: SavedCameraView[],
  notes: StructureNote[],
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getUserDb();
  const tx = db.transaction([STORE_VIEWS, STORE_NOTES], 'readwrite');
  const viewStore = tx.objectStore(STORE_VIEWS);
  const noteStore = tx.objectStore(STORE_NOTES);
  await viewStore.clear();
  await noteStore.clear();
  for (const view of views) {
    await viewStore.put(view);
  }
  for (const note of notes) {
    await noteStore.put(note);
  }
  await tx.done;
}

export async function bulkPutUserData(
  views: SavedCameraView[],
  notes: StructureNote[],
): Promise<void> {
  if (typeof indexedDB === 'undefined' || (views.length === 0 && notes.length === 0)) return;
  const db = await getUserDb();
  const tx = db.transaction([STORE_VIEWS, STORE_NOTES], 'readwrite');
  const viewStore = tx.objectStore(STORE_VIEWS);
  const noteStore = tx.objectStore(STORE_NOTES);
  for (const view of views) {
    await viewStore.put(view);
  }
  for (const note of notes) {
    await noteStore.put(note);
  }
  await tx.done;
}
