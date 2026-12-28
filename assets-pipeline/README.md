# NeuroAtlas 3D Asset Pipeline

Reproducible TypeScript scripts for compiling 3D neuroimaging meshes, generating branded PWA/native icons & splash screens, and bundling the self-contained interactive preview.

## Scripts

| Script | Command | Output |
|--------|---------|--------|
| `build-packs.ts` | `npm run build:assets` | Compiles BSD-3-Clause `fsaverage5` + ENIGMA GIFTI sources (`assets-pipeline/sources/`) into 5 Meshopt-compressed `.glb` packs in `public/models/`, `public/models/manifest.json`, and `src/data/generatedCameraFocus.json`. |
| `build-icons.ts` | `npm run build:icons` | Uses Apache-2.0 `sharp` to rasterize dark-studio (`#0a0e14` / `#2dd4bf` / `#38bdf8`) emblems into 37 PWA (`public/icons/`), iOS (`AppIcon` 1024×1024 opaque RGB + `Splash` 2732×2732), and Android (`mipmap-*` + 11 `drawable*/splash.png`) assets. |
| `build-standalone-preview.ts` | `npm run build:preview` | Quantizes and gzips all 155 compiled `.glb` meshes into a single self-contained WebGL HTML file (`dist/neuroatlas_3d_preview.html` by default, or pass a custom output path via `NEUROATLAS_PREVIEW_OUT`). |
| `gifti.ts` | *(library)* | Parses ASCII / Base64 / `GZipBase64Binary` (gzip & zlib) GIFTI `.gii` / `.gii.gz` neuroimaging files and converts MNI152 coordinates to Three.js Y-up RAS scene space. |

## Type Checking

```bash
npm run typecheck:pipeline
```
