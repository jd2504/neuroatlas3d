import path from 'node:path';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';
import { writePrecache } from './assets-pipeline/pwa-precache.ts';

function pwaPrecache(): Plugin {
  let root = '';
  let outDir = '';
  return {
    name: 'pwa-precache',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      writePrecache(outDir, path.resolve(root, 'src/data/generatedModelVersion.json'));
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pwaPrecache()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-meshopt',
              test: /node_modules[\\/]meshoptimizer[\\/]/,
              priority: 38,
            },
            {
              name: 'vendor-three-loaders',
              test: /node_modules[\\/](three[\\/]examples|three-stdlib)[\\/]/,
              priority: 36,
            },
            {
              name: 'vendor-three-core',
              test: /node_modules[\\/]three[\\/]build[\\/]three\.core\.js/,
              priority: 34,
            },
            {
              name: 'vendor-three-render',
              test: /node_modules[\\/]three[\\/]/,
              priority: 32,
            },
            {
              name: 'vendor-r3f',
              test: /node_modules[\\/](@react-three|react-reconciler|zustand|its-fine|react-use-measure|suspend-react|use-sync-external-store)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-ui',
              test: /node_modules[\\/](lucide-react|idb)[\\/]/,
              priority: 20,
            },
            {
              name: 'atlas-data',
              test: /src[\\/]data[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor-misc',
              test: /node_modules[\\/](?!@capacitor[\\/])/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
