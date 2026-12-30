import type { SubscriptionTier } from '../../types/anatomy';
import { loadCachedEntitlements, saveCachedEntitlements } from './cache';
import type {
  BillingAdapter,
  BillingProduct,
  EntitlementSnapshot,
  PortalResult,
  PurchaseResult,
} from './types';

export const DEFAULT_OFFERINGS: BillingProduct[] = [
  {
    id: 'neuroatlas_pro_monthly',
    title: 'Pro Monthly',
    description: 'Full 179-structure atlas, 3D slicing, tissue exam mode, and FSRS flashcards.',
    priceLabel: '$6.99 / mo',
    period: 'monthly',
  },
  {
    id: 'neuroatlas_pro_annual',
    title: 'Pro Annual',
    description: 'Best value for medical, nursing, and neuroscience rotations.',
    priceLabel: '$39.99 / yr',
    period: 'annual',
    badge: 'Save 52%',
  },
  {
    id: 'neuroatlas_pro_lifetime',
    title: 'Pro Lifetime',
    description: 'One-time purchase with all offline brain packs and study tools forever.',
    priceLabel: '$79.99 once',
    period: 'lifetime',
  },
];

export class LocalDemoAdapter implements BillingAdapter {
  readonly mode = 'local' as const;
  readonly providerLabel = 'Local Preview Mode';
  readonly canToggleDemoTier = true;
  readonly fallbackReason?: string;

  private currentTier: SubscriptionTier = 'pro';

  constructor(fallbackReason?: string) {
    this.fallbackReason = fallbackReason;
  }

  private buildSnapshot(tier: SubscriptionTier): EntitlementSnapshot {
    const snap: EntitlementSnapshot = {
      tier,
      mode: 'local',
      source: 'local_demo',
      activeEntitlements: tier === 'pro' ? ['pro'] : [],
      verifiedAt: Date.now(),
      expiresAt: null,
      isOfflineFallback: false,
      managementUrl: null,
    };
    saveCachedEntitlements(snap);
    return snap;
  }

  async initialize(): Promise<EntitlementSnapshot> {
    const cached = loadCachedEntitlements('local');
    if (cached) {
      this.currentTier = cached.tier;
      return { ...cached, source: 'local_demo', isOfflineFallback: false };
    }
    return this.buildSnapshot(this.currentTier);
  }

  async getOfferings(): Promise<BillingProduct[]> {
    return DEFAULT_OFFERINGS;
  }

  async getEntitlements(): Promise<EntitlementSnapshot> {
    return this.buildSnapshot(this.currentTier);
  }

  async purchase(_productId: string): Promise<PurchaseResult> {
    this.currentTier = 'pro';
    return {
      status: 'purchased',
      entitlements: this.buildSnapshot('pro'),
    };
  }

  async restorePurchases(): Promise<EntitlementSnapshot> {
    return this.buildSnapshot(this.currentTier);
  }

  async openManagementPortal(): Promise<PortalResult> {
    return {
      opened: false,
      errorMessage: 'Subscription management portal requires RevenueCat or Stripe configuration.',
    };
  }

  async setDemoTier(tier: SubscriptionTier): Promise<EntitlementSnapshot> {
    this.currentTier = tier;
    return this.buildSnapshot(tier);
  }
}
