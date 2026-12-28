import { Capacitor } from '@capacitor/core';
import { LocalDemoAdapter } from './localDemoAdapter';
import { RevenueCatAdapter } from './revenueCatAdapter';
import { StripeAdapter } from './stripeAdapter';
import type { BillingAdapter } from './types';

export type {
  BillingAdapter,
  BillingMode,
  BillingPeriod,
  BillingProduct,
  EntitlementSnapshot,
  EntitlementSource,
  PortalResult,
  PurchaseResult,
} from './types';
export {
  clearCachedEntitlements,
  isSnapshotValidForOffline,
  loadCachedEntitlements,
  saveCachedEntitlements,
} from './cache';
export { DEFAULT_OFFERINGS, LocalDemoAdapter } from './localDemoAdapter';
export { RevenueCatAdapter } from './revenueCatAdapter';
export { StripeAdapter } from './stripeAdapter';

export interface BillingFactoryOptions {
  platform?: 'ios' | 'android' | 'web';
  env?: Partial<ImportMetaEnv>;
  fetchImpl?: typeof fetch;
}

export function createBillingAdapter(options: BillingFactoryOptions = {}): BillingAdapter {
  const platform =
    options.platform ?? (Capacitor.getPlatform() as 'ios' | 'android' | 'web');
  const env: Partial<ImportMetaEnv> =
    options.env ?? (typeof import.meta !== 'undefined' ? import.meta.env ?? {} : {});
  const requestedMode = (env.VITE_BILLING_MODE || 'auto').toLowerCase();

  if (requestedMode === 'local') {
    return new LocalDemoAdapter('Local preview mode forced via VITE_BILLING_MODE=local.');
  }

  const isNative = platform === 'ios' || platform === 'android';
  const rcKey = platform === 'ios' ? env.VITE_REVENUECAT_IOS_KEY : env.VITE_REVENUECAT_ANDROID_KEY;
  const stripeBase = env.VITE_STRIPE_API_BASE?.trim();

  if ((requestedMode === 'revenuecat' || (requestedMode === 'auto' && isNative)) && rcKey) {
    return new RevenueCatAdapter({
      apiKey: rcKey,
      entitlementId: env.VITE_REVENUECAT_ENTITLEMENT_ID || 'pro',
      platform,
    });
  }

  if ((requestedMode === 'stripe' || (requestedMode === 'auto' && !isNative)) && stripeBase) {
    return new StripeAdapter({
      apiBase: stripeBase,
      priceMonthly: env.VITE_STRIPE_PRICE_MONTHLY,
      priceAnnual: env.VITE_STRIPE_PRICE_ANNUAL,
      priceLifetime: env.VITE_STRIPE_PRICE_LIFETIME,
      fetchImpl: options.fetchImpl,
    });
  }

  const reason = isNative
    ? `RevenueCat ${platform.toUpperCase()} SDK key not configured; running in offline Local Preview Mode.`
    : 'Stripe backend URL (VITE_STRIPE_API_BASE) not configured; running in offline Local Preview Mode.';
  return new LocalDemoAdapter(reason);
}

let singletonAdapter: BillingAdapter | null = null;

export function getBillingAdapter(): BillingAdapter {
  if (!singletonAdapter) {
    singletonAdapter = createBillingAdapter();
  }
  return singletonAdapter;
}

export function setBillingAdapterForTests(adapter: BillingAdapter | null): void {
  singletonAdapter = adapter;
}
