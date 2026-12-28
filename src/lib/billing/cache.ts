import type { BillingMode, EntitlementSnapshot } from './types';

const CACHE_KEY = 'neuroatlas_entitlement_cache_v1';
const MAX_OFFLINE_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days offline grace for verified entitlements

function getSafeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isSnapshotValidForOffline(
  snapshot: EntitlementSnapshot,
  now: number = Date.now(),
): boolean {
  if (snapshot.expiresAt !== null && snapshot.expiresAt <= now) {
    return false;
  }
  if (now - snapshot.verifiedAt > MAX_OFFLINE_GRACE_MS) {
    return false;
  }
  return true;
}

export function loadCachedEntitlements(
  expectedMode?: BillingMode,
  now: number = Date.now(),
): EntitlementSnapshot | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EntitlementSnapshot>;
    if (
      (parsed.tier !== 'free' && parsed.tier !== 'pro') ||
      (parsed.mode !== 'revenuecat' && parsed.mode !== 'stripe' && parsed.mode !== 'local') ||
      typeof parsed.verifiedAt !== 'number' ||
      !Array.isArray(parsed.activeEntitlements)
    ) {
      return null;
    }
    if (expectedMode && parsed.mode !== expectedMode) {
      return null;
    }
    const snapshot: EntitlementSnapshot = {
      tier: parsed.tier,
      mode: parsed.mode,
      source: 'cache',
      activeEntitlements: parsed.activeEntitlements.filter((e): e is string => typeof e === 'string'),
      verifiedAt: parsed.verifiedAt,
      expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : null,
      isOfflineFallback: true,
      managementUrl: typeof parsed.managementUrl === 'string' ? parsed.managementUrl : null,
      customerToken: typeof parsed.customerToken === 'string' ? parsed.customerToken : null,
    };
    if (!isSnapshotValidForOffline(snapshot, now)) {
      return null;
    }
    return snapshot;
  } catch {
    return null;
  }
}

export function saveCachedEntitlements(snapshot: EntitlementSnapshot): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota/private-mode storage failures
  }
}

export function clearCachedEntitlements(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(CACHE_KEY);
  } catch {
    // Ignore storage failures
  }
}
