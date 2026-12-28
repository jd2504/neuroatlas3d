/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BILLING_MODE?: 'auto' | 'revenuecat' | 'stripe' | 'local';
  readonly VITE_REVENUECAT_IOS_KEY?: string;
  readonly VITE_REVENUECAT_ANDROID_KEY?: string;
  readonly VITE_REVENUECAT_ENTITLEMENT_ID?: string;
  readonly VITE_STRIPE_API_BASE?: string;
  readonly VITE_STRIPE_PUBLISHABLE_KEY?: string;
  readonly VITE_STRIPE_PRICE_MONTHLY?: string;
  readonly VITE_STRIPE_PRICE_ANNUAL?: string;
  readonly VITE_STRIPE_PRICE_LIFETIME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
