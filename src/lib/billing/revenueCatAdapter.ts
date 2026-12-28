import { Capacitor, registerPlugin } from '@capacitor/core';
import { loadCachedEntitlements, saveCachedEntitlements } from './cache';
import { DEFAULT_OFFERINGS } from './localDemoAdapter';
import type {
  BillingAdapter,
  BillingPeriod,
  BillingProduct,
  EntitlementSnapshot,
  PortalResult,
  PurchaseResult,
} from './types';

interface RevenueCatEntitlementInfo {
  identifier?: string;
  isActive?: boolean;
  expirationDateMillis?: number | null;
}

interface RevenueCatCustomerInfo {
  entitlements?: {
    active?: Record<string, RevenueCatEntitlementInfo>;
  };
  managementURL?: string | null;
}

interface RevenueCatPackage {
  identifier: string;
  packageType?: string;
  product?: {
    identifier?: string;
    title?: string;
    description?: string;
    priceString?: string;
  };
}

interface RevenueCatOfferings {
  current?: {
    availablePackages?: RevenueCatPackage[];
  };
}

export interface RevenueCatPlugin {
  configure(options: { apiKey: string }): Promise<void>;
  getCustomerInfo(): Promise<{ customerInfo: RevenueCatCustomerInfo }>;
  getOfferings(): Promise<{ offerings: RevenueCatOfferings }>;
  purchasePackage(options: { aPackage: unknown }): Promise<{ customerInfo: RevenueCatCustomerInfo }>;
  restorePurchases(): Promise<{ customerInfo: RevenueCatCustomerInfo }>;
}

const NativePurchases = registerPlugin<RevenueCatPlugin>('Purchases');

export interface RevenueCatAdapterConfig {
  apiKey: string;
  entitlementId?: string;
  plugin?: RevenueCatPlugin;
  platform?: 'ios' | 'android' | 'web';
}

function mapPeriod(packageType?: string, id?: string): BillingPeriod {
  const hint = `${packageType ?? ''} ${id ?? ''}`.toLowerCase();
  if (hint.includes('life')) return 'lifetime';
  if (hint.includes('annual') || hint.includes('year')) return 'annual';
  return 'monthly';
}

export class RevenueCatAdapter implements BillingAdapter {
  readonly mode = 'revenuecat' as const;
  readonly providerLabel = 'RevenueCat (App Store / Google Play)';
  readonly canToggleDemoTier = false;

  private readonly apiKey: string;
  private readonly entitlementId: string;
  private readonly plugin: RevenueCatPlugin;
  private readonly platform: 'ios' | 'android' | 'web';
  private configured = false;
  private lastOfferings: BillingProduct[] = [];
  private lastManagementUrl: string | null = null;

  constructor(config: RevenueCatAdapterConfig) {
    this.apiKey = config.apiKey;
    this.entitlementId = config.entitlementId || 'pro';
    this.plugin = config.plugin ?? NativePurchases;
    this.platform =
      config.platform ?? (Capacitor.getPlatform() as 'ios' | 'android' | 'web');
  }

  private async ensureConfigured(): Promise<void> {
    if (this.configured) return;
    await this.plugin.configure({ apiKey: this.apiKey });
    this.configured = true;
  }

  private mapCustomerInfo(info: RevenueCatCustomerInfo | undefined): EntitlementSnapshot {
    const activeMap = info?.entitlements?.active ?? {};
    const activeKeys = Object.keys(activeMap).filter((k) => activeMap[k]?.isActive !== false);
    const activePro = activeMap[this.entitlementId];
    const isPro = Boolean(activePro && activePro.isActive !== false);
    this.lastManagementUrl = info?.managementURL ?? null;

    const snapshot: EntitlementSnapshot = {
      tier: isPro ? 'pro' : 'free',
      mode: 'revenuecat',
      source: 'revenuecat',
      activeEntitlements: activeKeys,
      verifiedAt: Date.now(),
      expiresAt: activePro?.expirationDateMillis ?? null,
      isOfflineFallback: false,
      managementUrl: this.lastManagementUrl,
    };
    saveCachedEntitlements(snapshot);
    return snapshot;
  }

  private offlineFallback(): EntitlementSnapshot {
    const cached = loadCachedEntitlements('revenuecat');
    if (cached) return cached;
    return {
      tier: 'free',
      mode: 'revenuecat',
      source: 'default_free',
      activeEntitlements: [],
      verifiedAt: Date.now(),
      expiresAt: null,
      isOfflineFallback: true,
      managementUrl: null,
    };
  }

  async initialize(): Promise<EntitlementSnapshot> {
    try {
      await this.ensureConfigured();
      return await this.getEntitlements();
    } catch {
      return this.offlineFallback();
    }
  }

  async getOfferings(): Promise<BillingProduct[]> {
    try {
      await this.ensureConfigured();
      const res = await this.plugin.getOfferings();
      const pkgs = res.offerings?.current?.availablePackages ?? [];
      if (pkgs.length === 0) return DEFAULT_OFFERINGS;
      this.lastOfferings = pkgs.map((pkg) => {
        const period = mapPeriod(pkg.packageType, pkg.identifier);
        return {
          id: pkg.product?.identifier || pkg.identifier,
          title: pkg.product?.title || pkg.identifier,
          description: pkg.product?.description || 'Unlock full NeuroAtlas 3D clinical suite.',
          priceLabel: pkg.product?.priceString || '',
          period,
          badge: period === 'annual' ? 'Best Value' : undefined,
          rawPackage: pkg,
        };
      });
      return this.lastOfferings;
    } catch {
      return this.lastOfferings.length > 0 ? this.lastOfferings : DEFAULT_OFFERINGS;
    }
  }

  async getEntitlements(): Promise<EntitlementSnapshot> {
    try {
      await this.ensureConfigured();
      const { customerInfo } = await this.plugin.getCustomerInfo();
      return this.mapCustomerInfo(customerInfo);
    } catch {
      return this.offlineFallback();
    }
  }

  async purchase(productId: string): Promise<PurchaseResult> {
    try {
      await this.ensureConfigured();
      const offerings = this.lastOfferings.length > 0 ? this.lastOfferings : await this.getOfferings();
      const match = offerings.find((p) => p.id === productId);
      if (!match?.rawPackage) {
        return {
          status: 'error',
          errorMessage: `Product "${productId}" is unavailable from the store.`,
        };
      }
      const { customerInfo } = await this.plugin.purchasePackage({ aPackage: match.rawPackage });
      return {
        status: 'purchased',
        entitlements: this.mapCustomerInfo(customerInfo),
      };
    } catch (err) {
      const e = err as { userCancelled?: boolean; code?: string | number; message?: string };
      if (e?.userCancelled || e?.code === '1' || e?.code === 1) {
        return { status: 'cancelled' };
      }
      return {
        status: 'error',
        errorMessage: e?.message || 'Purchase failed. Please try again.',
      };
    }
  }

  async restorePurchases(): Promise<EntitlementSnapshot> {
    await this.ensureConfigured();
    const { customerInfo } = await this.plugin.restorePurchases();
    return this.mapCustomerInfo(customerInfo);
  }

  async openManagementPortal(): Promise<PortalResult> {
    const url =
      this.lastManagementUrl ||
      (this.platform === 'ios'
        ? 'https://apps.apple.com/account/subscriptions'
        : 'https://play.google.com/store/account/subscriptions');
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
      return { opened: true, url };
    }
    return { opened: false, url };
  }
}
