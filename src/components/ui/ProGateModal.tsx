import { Lock, Sparkles, X } from 'lucide-react';
import { PRO_FEATURES } from '../../lib/entitlements';
import { useAtlasStore } from '../../store/useAtlasStore';

export function ProGateModal() {
  const proGateFeature = useAtlasStore((s) => s.proGateFeature);
  const closeProGate = useAtlasStore((s) => s.closeProGate);
  const setTier = useAtlasStore((s) => s.setTier);

  if (!proGateFeature) return null;
  const info = PRO_FEATURES[proGateFeature];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pro-gate-title">
      <div className="pro-gate-modal">
        <div className="pro-gate-header">
          <span className="pro-gate-icon">
            <Lock size={16} />
          </span>
          <h2 id="pro-gate-title">NeuroAtlas Pro Feature</h2>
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
          <p className="pro-gate-stub-note">
            Phase 0 entitlement hook ready for RevenueCat (iOS/Android Capacitor) and Stripe (Web).
            Switch back to Pro preview below to test all gated modules.
          </p>
        </div>

        <div className="pro-gate-actions">
          <button type="button" className="secondary-btn" onClick={closeProGate}>
            Stay on Free (Cortical)
          </button>
          <button
            type="button"
            id="unlock-pro-preview-btn"
            className="primary-btn"
            onClick={() => setTier('pro')}
          >
            <Sparkles size={14} /> Enable Pro Preview
          </button>
        </div>
      </div>
    </div>
  );
}
