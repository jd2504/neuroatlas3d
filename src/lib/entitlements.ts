import type { FeatureKey, SubscriptionTier } from '../types/anatomy';

export interface FeatureGateInfo {
  key: FeatureKey;
  title: string;
  description: string;
}

export const PRO_FEATURES: Record<FeatureKey, FeatureGateInfo> = {
  layer_midbrain: {
    key: 'layer_midbrain',
    title: 'Midbrain & Brainstem Layer',
    description:
      'Inspect midbrain tectum, substantia nigra, pons, medulla, cerebellum, and brainstem clinical syndromes.',
  },
  layer_deep: {
    key: 'layer_deep',
    title: 'Deep Subcortical Atlas',
    description:
      'Explore thalamus, hypothalamus, hippocampus, amygdala, basal ganglia, and ventricular anatomy.',
  },
  systems_overlays: {
    key: 'systems_overlays',
    title: 'Systems Overlays',
    description:
      'Toggle white matter tracts, Circle of Willis vasculature, ventricles, and cranial nerves independently.',
  },
  slicing_planes: {
    key: 'slicing_planes',
    title: '3D Slicing Planes',
    description:
      'Cut real-time axial, coronal, and sagittal cross-sections with solid stencil caps and flip-side controls.',
  },
  tissue_mode: {
    key: 'tissue_mode',
    title: 'Realistic Tissue Exam Mode',
    description:
      'Remove atlas color hints to test spatial recognition on realistic anatomical tissue shading.',
  },
  study_suite: {
    key: 'study_suite',
    title: 'Interactive Quiz & FSRS Flashcards',
    description:
      'Unlock Pin & Identify, Find on 3D Model, Clinical Vignettes, and on-device FSRS spaced repetition.',
  },
};

/**
 * Clean RevenueCat (Capacitor) / Stripe (Web) entitlement boundary stub.
 * Free tier gets Cortical layer + basic 3D explorer; Pro unlocks full suite.
 */
export function hasFeatureAccess(
  tier: SubscriptionTier,
  feature: FeatureKey,
): boolean {
  if (tier === 'pro') return true;
  // All FeatureKey entries represent Pro-gated capabilities; Cortical + basic explorer remain Free.
  return !(feature in PRO_FEATURES);
}
