# Third-Party Licenses & Attributions

NeuroAtlas 3D uses only commercially permissive (non-copyleft, non-ShareAlike) neuroimaging datasets, fonts, and open-source runtime libraries.

## 1. Neuroimaging Surface Templates

### Nilearn `fsaverage5` Cortical Surfaces & Sulcal Maps
- **Source**: https://github.com/nilearn/nilearn (`nilearn/datasets/data/fsaverage5`)
- **License**: BSD-3-Clause
- **Files used**: `pial_left.gii.gz`, `pial_right.gii.gz`, `sulc_left.gii.gz`, `sulc_right.gii.gz`

### MICA-MNI ENIGMA Toolbox Parcellations & Subcortical Surfaces
- **Source**: https://github.com/MICA-MNI/ENIGMA (`enigmatoolbox/datasets`)
- **License**: BSD-3-Clause
- **Files used**: `aparc_fsa5.csv`, `aparc_aseg_fsa5_with_sctx.csv`, `sctx_lh.gii`, `sctx_rh.gii`

Both BSD-3-Clause licenses permit commercial redistribution and derivative 3D mesh optimization without copyleft or ShareAlike obligations, subject to retaining copyright notice and license disclaimer.

## 2. Shipped Runtime Libraries

All direct and transitive production runtime dependencies (`dependencies` in `package.json`) are audited in CI (`.github/workflows/ci.yml` and `src/lib/__tests__/buildAndCi.test.ts`) to ensure zero GPL/LGPL/AGPL/MPL/CC-BY-SA packages ship in the client bundle:

| Package | License | Purpose |
|---------|---------|---------|
| `react`, `react-dom` | MIT | UI component runtime |
| `three` | MIT | WebGL 3D rendering engine |
| `@react-three/fiber`, `@react-three/drei` | MIT | Declarative Three.js React renderer & helpers |
| `meshoptimizer` | MIT | WebAssembly Meshopt geometry decompression |
| `zustand` | MIT | Client state management |
| `idb` | ISC | IndexedDB persistence (FSRS cards, saved views, notes) |
| `lucide-react` | ISC | UI icons |
| `@capacitor/core`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/haptics` | MIT | Cross-platform native mobile shells & haptics |
| `webgl-constants` (transitive via `@react-three/drei`) | 0BSD / MIT | WebGL constant definitions |

## 3. Fonts

- **IBM Plex Sans** & **JetBrains Mono** (loaded via Google Fonts in `index.html`) — **SIL Open Font License 1.1 (OFL-1.1)** (commercially permissive).

## 4. Build-Time Asset Pipeline Tools (Not Shipped in Client Bundle)

- `sharp` (**Apache-2.0**): Build-time rasterization of SVG emblems into PWA, iOS, and Android PNG icons and splash screens (`assets-pipeline/build-icons.ts`).
- `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` (**MIT**): Build-time Meshopt `.glb` pack compilation (`assets-pipeline/build-packs.ts`).
