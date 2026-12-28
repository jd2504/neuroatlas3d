import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

/**
 * Native tactile feedback via Capacitor Haptics on iOS & Android;
 * gracefully no-ops on Web browsers.
 */
export async function triggerSelectionHaptic(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.selectionChanged();
  } catch {
    // Ignore unsupported device haptic errors
  }
}

export async function triggerLightImpact(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore unsupported device haptic errors
  }
}
