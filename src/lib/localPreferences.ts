export type TutorialSeenStatus = 'completed' | 'dismissed';

export const TUTORIAL_SEEN_KEY = 'neuroatlas_tutorial_v1_seen';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getTutorialSeenStatus(): TutorialSeenStatus | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const val = storage.getItem(TUTORIAL_SEEN_KEY);
    if (val === 'completed' || val === 'dismissed') return val;
    return null;
  } catch {
    return null;
  }
}

export function hasSeenTutorial(): boolean {
  return getTutorialSeenStatus() !== null;
}

export function markTutorialSeen(status: TutorialSeenStatus): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(TUTORIAL_SEEN_KEY, status);
  } catch {
    // Graceful no-op in private mode / restricted storage
  }
}

export function resetTutorialSeen(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(TUTORIAL_SEEN_KEY);
  } catch {
    // Graceful no-op
  }
}
