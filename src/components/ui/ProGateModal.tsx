import { Check, ExternalLink, Lock, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import { PRO_FEATURES } from '../../lib/entitlements';
import { useAtlasStore } from '../../store/useAtlasStore';

const MODE_BADGE_LABELS: Record<'revenuecat' | 'stripe' | 'local', string> = {
  revenuecat: 'RevenueCat · Native Store',
  stripe: 'Stripe · Web Checkout',
  local: 'Local Preview Mode',
};

export function ProGateModal() {
  const proGateFeature = useAtlasStore((s) => s.proGateFeature);
  const closeProGate = useAtlasStore((s) => s.closeProGate);
  const tier = useAtlasStore((s) => s.tier);
  const setTier = useAtlasStore((s) => s.setTier);
  const billingMode = useAtlasStore((s) => s.billingMode);
  const billingProviderLabel = useAtlasStore((s) => s.billingProviderLabel);
  const canToggleDemoTier = useAtlasStore((s) => s.canToggleDemoTier);
  const billingFallbackReason = useAtlasStore((s) => s.billingFallbackReason);
  const billingLoading = useAtlasStore((s) => s.billingLoading);
  const billingError = useAtlasStore((s) => s.billingError);
  const billingOfferings = useAtlasStore((s) => s.billingOfferings);
  const entitlementsSnapshot = useAtlasStore((s) => s.entitlementsSnapshot);
  const purchaseProduct = useAtlasStore((s) => s.purchaseProduct);
  const restorePurchases = useAtlasStore((s) => s.restorePurchases);
  const openBillingPortal = useAtlasStore((s) => s.openBillingPortal);

  if (!proGateFeature) return null;
  const info = PRO_FEATURES[proGateFeature];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeProGate();
      }}
    >
      <div className="pro-gate-modal pro-gate-modal--wide">
        <div className="pro-gate-header">
          <span className="pro-gate-icon">
            {tier === 'pro' ? <ShieldCheck size={16} /> : <Lock size={16} />}
          </span>
          <div className="pro-gate-heading">
            <h2 id="pro-gate-title">
              {tier === 'pro' ? 'NeuroAtlas Pro Active' : 'Unlock NeuroAtlas Pro'}
            </h2>
            <span className="billing-mode-badge" data-mode={billingMode}>
              {MODE_BADGE_LABELS[billingMode]}
            </span>
          </div>
          <button
            type="button"
            className="icon-clear-btn"
            aria-label="Close upgrade modal"
            onClick={closeProGate}
          >
            <X size={16} />
          </button>
        </div>

        <div className="pro-gate-body">
          <h3>{info.title}</h3>
          <p>{info.description}</p>

          <ul className="pro-benefits-list">
            <li>
              <Check size={13} /> Midbrain, Brainstem, Cerebellum &amp; all 12 Cranial Nerves
            </li>
            <li>
              <Check size={13} /> Deep Subcortical ENIGMA Meshes, White Matter &amp; Vasculature
            </li>
            <li>
              <Check size={13} /> Real-Time MNI152 3D Slicing, Tissue Exam Mode &amp; FSRS Study Deck
            </li>
          </ul>

          {tier !== 'pro' && billingOfferings.length > 0 && (
            <div className="billing-offerings-grid" role="group" aria-label="Subscription plans">
              {billingOfferings.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  className={`billing-plan-card ${product.period === 'annual' ? 'billing-plan-card--featured' : ''}`}
                  disabled={billingLoading}
                  onClick={() => void purchaseProduct(product.id)}
                >
                  <div className="billing-plan-top">
                    <span className="billing-plan-title">{product.title}</span>
                    {product.badge && <span className="billing-plan-badge">{product.badge}</span>}
                  </div>
                  <div className="billing-plan-price">{product.priceLabel}</div>
                  <div className="billing-plan-desc">{product.description}</div>
                </button>
              ))}
            </div>
          )}

          {entitlementsSnapshot?.isOfflineFallback && (
            <p className="billing-status-note">
              Offline entitlement cache active ({billingProviderLabel}). Connect to verify latest status.
            </p>
          )}

          {billingFallbackReason && (
            <p className="pro-gate-stub-note">{billingFallbackReason}</p>
          )}

          {billingError && (
            <div className="billing-error-banner" role="alert">
              {billingError}
            </div>
          )}
        </div>

        <div className="pro-gate-actions pro-gate-actions--wrap">
          <div className="pro-gate-secondary-row">
            <button
              type="button"
              id="restore-purchases-btn"
              className="secondary-btn"
              disabled={billingLoading}
              onClick={() => void restorePurchases()}
            >
              <RefreshCw size={13} /> Restore Purchases
            </button>

            {billingMode !== 'local' && (
              <button
                type="button"
                id="manage-subscription-btn"
                className="secondary-btn"
                disabled={billingLoading}
                onClick={() => void openBillingPortal()}
              >
                <ExternalLink size={13} /> Manage Subscription
              </button>
            )}
          </div>

          <div className="pro-gate-primary-row">
            <button type="button" className="secondary-btn" onClick={closeProGate}>
              {tier === 'pro' ? 'Close' : 'Stay on Free (Cortical)'}
            </button>

            {canToggleDemoTier && tier !== 'pro' && (
              <button
                type="button"
                id="unlock-pro-preview-btn"
                className="primary-btn"
                disabled={billingLoading}
                onClick={() => setTier('pro')}
              >
                <Sparkles size={14} /> Enable Pro Preview
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
