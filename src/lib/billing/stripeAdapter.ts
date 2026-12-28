import { loadCachedEntitlements, saveCachedEntitlements } from './cache';
import { DEFAULT_OFFERINGS } from './localDemoAdapter';
import type {
  BillingAdapter,
  BillingProduct,
  EntitlementSnapshot,
  PortalResult,
  PurchaseResult,
} from './types';

export interface StripeAdapterConfig {
  apiBase: string;
  priceMonthly?: string;
  priceAnnual?: string;
  priceLifetime?: string;
  fetchImpl?: typeof fetch;
}

interface VerifiedStripePayload {
  active?: boolean;
  tier?: 'free' | 'pro';
  activeEntitlements?: string[];
  expiresAt?: number | null;
  managementUrl?: string | null;
  customerToken?: string | null;
}

export class StripeAdapter implements BillingAdapter {
  readonly mode = 'stripe' as const;
  readonly providerLabel = 'Stripe Web Checkout';
  readonly canToggleDemoTier = false;

  private readonly apiBase: string;
  private readonly fetchFn: typeof fetch;
  private readonly offerings: BillingProduct[];
  private customerToken: string | null = null;

  constructor(config: StripeAdapterConfig) {
    this.apiBase = config.apiBase.replace(/\/+$/, '');
    this.fetchFn = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.offerings = DEFAULT_OFFERINGS.map((item) => {
      if (item.period === 'monthly' && config.priceMonthly) {
        return { ...item, id: config.priceMonthly };
      }
      if (item.period === 'annual' && config.priceAnnual) {
        return { ...item, id: config.priceAnnual };
      }
      if (item.period === 'lifetime' && config.priceLifetime) {
        return { ...item, id: config.priceLifetime };
      }
      return item;
    });
  }

  private mapVerifiedPayload(payload: VerifiedStripePayload): EntitlementSnapshot {
    const isPro = payload.tier === 'pro' || payload.active === true;
    if (typeof payload.customerToken === 'string') {
      this.customerToken = payload.customerToken;
    }
    const snapshot: EntitlementSnapshot = {
      tier: isPro ? 'pro' : 'free',
      mode: 'stripe',
      source: 'stripe_verified',
      activeEntitlements: Array.isArray(payload.activeEntitlements)
        ? payload.activeEntitlements
        : isPro
          ? ['pro']
          : [],
      verifiedAt: Date.now(),
      expiresAt: typeof payload.expiresAt === 'number' ? payload.expiresAt : null,
      isOfflineFallback: false,
      managementUrl: typeof payload.managementUrl === 'string' ? payload.managementUrl : null,
      customerToken: this.customerToken,
    };
    saveCachedEntitlements(snapshot);
    return snapshot;
  }

  private offlineFallback(): EntitlementSnapshot {
    const cached = loadCachedEntitlements('stripe');
    if (cached) {
      this.customerToken = cached.customerToken ?? this.customerToken;
      return cached;
    }
    return {
      tier: 'free',
      mode: 'stripe',
      source: 'default_free',
      activeEntitlements: [],
      verifiedAt: Date.now(),
      expiresAt: null,
      isOfflineFallback: true,
      managementUrl: null,
    };
  }

  /**
   * Verifies a Stripe Checkout return session_id strictly through the backend API.
   * Never grants Pro access from raw URL query params alone.
   */
  private extractCheckoutSessionId(): string | null {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('checkout_session_id') || params.get('session_id');
    } catch {
      return null;
    }
  }

  private clearCheckoutQueryParams(): void {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('checkout_session_id');
      url.searchParams.delete('session_id');
      url.searchParams.delete('billing_status');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }

  async initialize(): Promise<EntitlementSnapshot> {
    const cached = loadCachedEntitlements('stripe');
    if (cached?.customerToken) {
      this.customerToken = cached.customerToken;
    }

    const sessionId = this.extractCheckoutSessionId();
    if (sessionId) {
      try {
        const res = await this.fetchFn(`${this.apiBase}/verify-session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ sessionId }),
        });
        this.clearCheckoutQueryParams();
        if (res.ok) {
          const payload = (await res.json()) as VerifiedStripePayload;
          return this.mapVerifiedPayload(payload);
        }
      } catch {
        // Fall through to safe offline/default fallback — never trust unverified URL params
      }
      return this.offlineFallback();
    }

    return this.getEntitlements();
  }

  async getOfferings(): Promise<BillingProduct[]> {
    return this.offerings;
  }

  async getEntitlements(options?: { forceRefresh?: boolean }): Promise<EntitlementSnapshot> {
    if (!options?.forceRefresh) {
      const cached = loadCachedEntitlements('stripe');
      if (cached && !cached.isOfflineFallback) {
        return cached;
      }
    }
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.customerToken) {
        headers['X-Customer-Token'] = this.customerToken;
      }
      const res = await this.fetchFn(`${this.apiBase}/entitlements`, {
        method: 'GET',
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        return this.offlineFallback();
      }
      const payload = (await res.json()) as VerifiedStripePayload;
      return this.mapVerifiedPayload(payload);
    } catch {
      return this.offlineFallback();
    }
  }

  async purchase(productId: string): Promise<PurchaseResult> {
    try {
      const origin =
        typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
      const res = await this.fetchFn(`${this.apiBase}/create-checkout-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          priceId: productId,
          successUrl: origin ? `${origin}/?checkout_session_id={CHECKOUT_SESSION_ID}` : undefined,
          cancelUrl: origin ? `${origin}/?billing_status=cancelled` : undefined,
          customerToken: this.customerToken,
        }),
      });
      if (!res.ok) {
        return {
          status: 'error',
          errorMessage: `Checkout server returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as { url?: string; error?: string };
      if (!data.url) {
        return {
          status: 'error',
          errorMessage: data.error || 'Checkout session URL missing from server response.',
        };
      }
      if (typeof window !== 'undefined' && window.location) {
        window.location.assign(data.url);
      }
      return { status: 'redirected', redirectUrl: data.url };
    } catch (err) {
      return {
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Unable to reach checkout server.',
      };
    }
  }

  async restorePurchases(): Promise<EntitlementSnapshot> {
    return this.getEntitlements({ forceRefresh: true });
  }

  async openManagementPortal(): Promise<PortalResult> {
    try {
      const res = await this.fetchFn(`${this.apiBase}/create-portal-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerToken: this.customerToken,
          returnUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      });
      if (!res.ok) {
        return {
          opened: false,
          errorMessage: `Portal server returned HTTP ${res.status}.`,
        };
      }
      const data = (await res.json()) as { url?: string };
      if (!data.url) {
        return { opened: false, errorMessage: 'Billing portal URL missing.' };
      }
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
      return { opened: true, url: data.url };
    } catch (err) {
      return {
        opened: false,
        errorMessage: err instanceof Error ? err.message : 'Unable to open billing portal.',
      };
    }
  }
}
