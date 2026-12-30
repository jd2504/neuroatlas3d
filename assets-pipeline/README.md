# NeuroAtlas 3D Asset Pipeline

Reproducible TypeScript scripts for compiling 3D neuroimaging meshes in a unified **mixed MNI305 (`fsaverage5`) / approximate MNI-normalized coordinate space** (`+X` patient **Left**, `+Y` Superior, `+Z` Anterior; 1 unit ≈ 100 mm), generating branded PWA/native icons & splash screens, and bundling the self-contained interactive preview.

## Scripts

| Script | Command | Output |
|--------|---------|--------|
| `build-packs.ts` | `npm run build:assets` | Compiles BSD-3-Clause `fsaverage5` (MNI305) + ENIGMA `sctx` GIFTI sources (`assets-pipeline/sources/`) plus 71 schematic shapes into 5 Meshopt-compressed `.glb` packs in `public/models/`, `public/models/manifest.json`, `src/data/generatedCameraFocus.json`, `src/data/generatedModelVersion.json`, and `src/data/generatedOccludedTargets.json`. |
| `build-icons.ts` | `npm run build:icons` | Uses Apache-2.0 `sharp` to rasterize dark-studio (`#0a0e14` / `#2dd4bf` / `#38bdf8`) emblems into 37 PWA (`public/icons/`), iOS (`AppIcon` 1024×1024 opaque RGB + `Splash` 2732×2732), and Android (`mipmap-*` + 11 `drawable*/splash.png`) assets. |
| `build-standalone-preview.ts` | `npm run build:preview` | Quantizes and gzips all 155 compiled `.glb` meshes into a single self-contained WebGL HTML file (`dist/neuroatlas_3d_preview.html` by default, or pass a custom output path via `NEUROATLAS_PREVIEW_OUT`). |
| `gifti.ts` | *(library)* | Parses ASCII / Base64 / `GZipBase64Binary` (gzip & zlib) GIFTI `.gii` / `.gii.gz` neuroimaging files and converts approximate MNI coordinates to non-mirrored Three.js Y-up scene space (`+X` patient Left). |
| `mesh-checks.ts` | *(library)* | Decodes shipped `.glb` packs to check outward signed volumes and compute ray-occluded quiz targets. |

## Type Checking

```bash
npm run typecheck:pipeline
```

## Swapping in Clinical Neuroimaging / Commercial Meshes

The application is strictly decoupled from how meshes are produced. To upgrade any pack using **FreeSurfer (`fsaverage` / MNI305) or MNI152** surfaces (e.g., Desikan-Killiany / Destrieux + ASEG) or a **commercially licensed Blender sculpt**:

1. Align all structures to MNI RAS millimeter space (noting the ~few-mm offset between MNI305 and MNI152), then convert with `mniMmToScene` (`100 mm = 1.0 unit`). It negates X on purpose: swapping only Y and Z would mirror the brain. Faces must wind counter-clockwise seen from outside.
2. Ensure every anatomical mesh is a watertight manifold (required for crisp stencil cross-section caps during 3D slicing) and named to match `AtlasStructure.meshNode` in `src/data/atlasCatalog.ts`.
3. Export each pack as glTF 2.0 `.glb` with Meshopt compression (`EXT_meshopt_compression`) into `public/models/` and regenerate `public/models/manifest.json`, `generatedModelVersion.json`, and `generatedOccludedTargets.json`.
4. Zero viewport or UI code changes are required.
