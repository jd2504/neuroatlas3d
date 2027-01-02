import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LocalDemoAdapter,
  RevenueCatAdapter,
  StripeAdapter,
  clearCachedEntitlements,
  createBillingAdapter,
  isSnapshotValidForOffline,
  setBillingAdapterForTests,
} from '../billing';
import type { RevenueCatPlugin } from '../billing/revenueCatAdapter';
import { CURATED_VIEWS } from '../../data/curatedViews';
import { useAtlasStore } from '../../store/useAtlasStore';
import type { SavedCameraView } from '../../types/anatomy';

describe('Phase 3 M3 — Production Billing Adapter & Entitlement Gating', () => {
  beforeEach(() => {
    clearCachedEntitlements();
    setBillingAdapterForTests(null);
    useAtlasStore.setState({
      tier: 'pro',
      proGateFeature: null,
      canToggleDemoTier: true,
      shadingMode: 'atlas',
      sliceAxis: 'none',
    });
  });

  it('selects RevenueCat on native iOS/Android, Stripe on web when configured, and LocalDemo otherwise', () => {
    const rcIos = createBillingAdapter({
      platform: 'ios',
      env: { VITE_REVENUECAT_IOS_KEY: 'appl_test_key' },
    });
    expect(rcIos.mode).toBe('revenuecat');
    expect(rcIos.canToggleDemoTier).toBe(false);

    const stripeWeb = createBillingAdapter({
      platform: 'web',
      env: { VITE_STRIPE_API_BASE: 'https://api.neuroatlas.test/billing' },
    });
    expect(stripeWeb.mode).toBe('stripe');
    expect(stripeWeb.canToggleDemoTier).toBe(false);

    const localFallback = createBillingAdapter({ platform: 'web', env: {} });
    expect(localFallback.mode).toBe('local');
    expect(localFallback.canToggleDemoTier).toBe(true);
    expect(localFallback.fallbackReason).toBeTruthy();

    const forcedLocal = createBillingAdapter({
      platform: 'web',
      env: { VITE_BILLING_MODE: 'local', VITE_STRIPE_API_BASE: 'https://api.neuroatlas.test/billing' },
    });
    expect(forcedLocal.mode).toBe('local');
  });

  it('RevenueCatAdapter maps active entitlements, purchases, and restores cleanly', async () => {
    const mockPlugin: RevenueCatPlugin = {
      configure: vi.fn(async () => {}),
      getCustomerInfo: vi.fn(async () => ({
        customerInfo: { entitlements: { active: {} } },
      })),
      getOfferings: vi.fn(async () => ({
        offerings: {
          current: {
            availablePackages: [
              {
                identifier: '$rc_annual',
                packageType: 'ANNUAL',
                product: {
                  identifier: 'na_pro_annual',
                  title: 'NeuroAtlas Pro Annual',
                  description: 'Full access',
                  priceString: '$39.99',
                },
              },
            ],
          },
        },
      })),
      purchasePackage: vi.fn(async () => ({
        customerInfo: {
          entitlements: {
            active: {
              pro: { identifier: 'pro', isActive: true, expirationDateMillis: Date.now() + 86_400_000 },
            },
          },
          managementURL: 'https://apps.apple.com/account/subscriptions',
        },
      })),
      restorePurchases: vi.fn(async () => ({
        customerInfo: {
          entitlements: { active: { pro: { identifier: 'pro', isActive: true } } },
        },
      })),
    };

    const adapter = new RevenueCatAdapter({
      apiKey: 'appl_public_key',
      entitlementId: 'pro',
      plugin: mockPlugin,
      platform: 'ios',
    });

    const initial = await adapter.initialize();
    expect(initial.tier).toBe('free');
    expect(initial.source).toBe('revenuecat');

    const offerings = await adapter.getOfferings();
    expect(offerings).toHaveLength(1);
    expect(offerings[0].id).toBe('na_pro_annual');

    const bought = await adapter.purchase('na_pro_annual');
    expect(bought.status).toBe('purchased');
    expect(bought.entitlements?.tier).toBe('pro');

    const restored = await adapter.restorePurchases();
    expect(restored.tier).toBe('pro');
  });

  it('StripeAdapter verifies checkout session server-side and refuses unverified Free->Pro escalation', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/entitlements')) {
        return new Response(JSON.stringify({ active: false, tier: 'free' }), { status: 200 });
      }
      if (url.endsWith('/create-checkout-session')) {
        return new Response(JSON.stringify({ url: 'https://checkout.stripe.test/cs_123' }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    }) as unknown as typeof fetch;

    const adapter = new StripeAdapter({
      apiBase: 'https://api.neuroatlas.test/billing',
      fetchImpl: fetchMock,
    });
    setBillingAdapterForTests(adapter);

    const snap = await useAtlasStore.getState().hydrateBilling();
    expect(snap.tier).toBe('free');
    expect(useAtlasStore.getState().canToggleDemoTier).toBe(false);

    // Direct setTier('pro') MUST NOT bypass production billing when canToggleDemoTier is false
    useAtlasStore.getState().setTier('pro');
    expect(useAtlasStore.getState().tier).toBe('free');
    expect(useAtlasStore.getState().proGateFeature).toBe('study_suite');

    const checkout = await useAtlasStore.getState().purchaseProduct('price_neuroatlas_pro_annual');
    expect(checkout.status).toBe('redirected');
    expect(checkout.redirectUrl).toBe('https://checkout.stripe.test/cs_123');
  });

  it('enforces offline grace expiration on cached entitlement snapshots', () => {
    const now = Date.now();
    expect(
      isSnapshotValidForOffline(
        {
          tier: 'pro',
          mode: 'revenuecat',
          source: 'cache',
          activeEntitlements: ['pro'],
          verifiedAt: now - 1000,
          expiresAt: now + 60_000,
        },
        now,
      ),
    ).toBe(true);

    // Expired subscription
    expect(
      isSnapshotValidForOffline(
        {
          tier: 'pro',
          mode: 'revenuecat',
          source: 'cache',
          activeEntitlements: ['pro'],
          verifiedAt: now - 1000,
          expiresAt: now - 100,
        },
        now,
      ),
    ).toBe(false);

    // Exceeded 7-day offline grace
    expect(
      isSnapshotValidForOffline(
        {
          tier: 'pro',
          mode: 'stripe',
          source: 'cache',
          activeEntitlements: ['pro'],
          verifiedAt: now - 9 * 24 * 60 * 60 * 1000,
          expiresAt: null,
        },
        now,
      ),
    ).toBe(false);
  });

  it('F8 fix: Free users can toggle Okabe-Ito colorblind shading freely while tissue mode remains Pro-gated', () => {
    setBillingAdapterForTests(new LocalDemoAdapter());
    useAtlasStore.getState().setTier('free');
    expect(useAtlasStore.getState().shadingMode).toBe('atlas');

    // Cycling on Free goes atlas -> colorblind -> atlas without opening Pro gate
    useAtlasStore.getState().toggleShadingMode();
    expect(useAtlasStore.getState().shadingMode).toBe('colorblind');
    expect(useAtlasStore.getState().proGateFeature).toBeNull();

    useAtlasStore.getState().toggleShadingMode();
    expect(useAtlasStore.getState().shadingMode).toBe('atlas');
    expect(useAtlasStore.getState().proGateFeature).toBeNull();

    // Direct request for tissue mode is still gated
    useAtlasStore.getState().setShadingMode('tissue');
    expect(useAtlasStore.getState().shadingMode).toBe('atlas');
    expect(useAtlasStore.getState().proGateFeature).toBe('tissue_mode');
  });

  it('opens views saved before the thalamic nuclei existed with them switched off', () => {
    useAtlasStore.setState({ tier: 'pro' });
    const { thalamic_nuclei: _unused, ...oldSystems } = CURATED_VIEWS[0].systems;
    useAtlasStore.getState().applySavedView({
      ...CURATED_VIEWS[0],
      systems: oldSystems as (typeof CURATED_VIEWS)[0]['systems'],
    });
    expect(useAtlasStore.getState().systems.thalamic_nuclei).toBe(false);
  });

  it('F8 fix: applySavedView enforces tissue_mode and systems_overlays gates on Free tier', () => {
    setBillingAdapterForTests(new LocalDemoAdapter());
    useAtlasStore.getState().setTier('free');

    const baseFreeView: SavedCameraView = {
      id: 'test_view',
      name: 'Cortical Only',
      description: 'Test',
      isBuiltIn: false,
      createdAt: Date.now(),
      camera: { position: [0, 0, 2.5], target: [0, 0, 0] },
      layers: { cortical: 'solid', midbrain: 'hidden', deep: 'hidden' },
      systems: {
        cortex_lobe: true,
        brainstem_cerebellum: false,
        cranial_nerves: false,
        diencephalon: false,
        thalamic_nuclei: false,
        basal_ganglia: false,
        limbic: false,
        ventricles: false,
        white_matter: false,
        vasculature: false,
      },
      hemispheres: { left: true, right: true },
      shadingMode: 'atlas',
      sliceAxis: 'none',
      sliceOffset: 0,
      sliceFlip: false,
      selectedId: null,
    };

    // Tissue view blocked
    useAtlasStore.getState().applySavedView({ ...baseFreeView, shadingMode: 'tissue' });
    expect(useAtlasStore.getState().proGateFeature).toBe('tissue_mode');
    expect(useAtlasStore.getState().shadingMode).toBe('atlas');

    // Systems overlay view blocked
    useAtlasStore.getState().closeProGate();
    useAtlasStore.getState().applySavedView({
      ...baseFreeView,
      systems: { ...baseFreeView.systems, vasculature: true },
    });
    expect(useAtlasStore.getState().proGateFeature).toBe('systems_overlays');
    expect(useAtlasStore.getState().systems.vasculature).toBe(false);

    // Pure Free cortical + colorblind view succeeds
    useAtlasStore.getState().closeProGate();
    useAtlasStore.getState().applySavedView({ ...baseFreeView, shadingMode: 'colorblind' });
    expect(useAtlasStore.getState().proGateFeature).toBeNull();
    expect(useAtlasStore.getState().shadingMode).toBe('colorblind');
  });
});
