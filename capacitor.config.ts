import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.neuroatlas.app',
  appName: 'NeuroAtlas 3D',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
    preferredContentMode: 'mobile',
    backgroundColor: '#0a0e14',
  },
  android: {
    backgroundColor: '#0a0e14',
  },
};

export default config;
