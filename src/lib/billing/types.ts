import type { SubscriptionTier } from '../../types/anatomy';

export type BillingMode = 'revenuecat' | 'stripe' | 'local';
export type BillingPeriod = 'monthly' | 'annual' | 'lifetime';
export type EntitlementSource =
  | 'revenuecat'
  | 'stripe_verified'
  | 'cache'
  | 'local_demo'
  | 'default_free';

export interface BillingProduct {
  id: string;
  title: string;
  description: string;
  priceLabel: string;
  period: BillingPeriod;
  badge?: string;
  rawPackage?: unknown;
}

export interface EntitlementSnapshot {
  tier: SubscriptionTier;
  mode: BillingMode;
  source: EntitlementSource;
  activeEntitlements: string[];
  verifiedAt: number;
  expiresAt: number | null;
  isOfflineFallback?: boolean;
  managementUrl?: string | null;
  customerToken?: string | null;
}

export interface PurchaseResult {
  status: 'purchased' | 'redirected' | 'cancelled' | 'error';
  entitlements?: EntitlementSnapshot;
  redirectUrl?: string;
  errorMessage?: string;
}

export interface PortalResult {
  opened: boolean;
  url?: string;
  errorMessage?: string;
}

export interface BillingAdapter {
  readonly mode: BillingMode;
  readonly providerLabel: string;
  readonly canToggleDemoTier: boolean;
  readonly fallbackReason?: string;

  initialize(): Promise<EntitlementSnapshot>;
  getOfferings(): Promise<BillingProduct[]>;
  getEntitlements(options?: { forceRefresh?: boolean }): Promise<EntitlementSnapshot>;
  purchase(productId: string): Promise<PurchaseResult>;
  restorePurchases(): Promise<EntitlementSnapshot>;
  openManagementPortal(): Promise<PortalResult>;
  setDemoTier?(tier: SubscriptionTier): Promise<EntitlementSnapshot>;
}
