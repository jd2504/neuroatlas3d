# NeuroAtlas 3D

Cross-platform interactive 3D neuroanatomy atlas (Web/PWA, iOS, Android) for medical, nursing, and neuroscience students.

## Stack & Layout

- **Frontend**: React 19, TypeScript, Vite 8 (Rolldown `codeSplitting`), Vanilla CSS (`src/styles/design-system.css`), Zustand 5 (`src/store/useAtlasStore.ts`), `idb`, `lucide-react`.
- **3D Engine**: Three.js `0.188`, `@react-three/fiber`, `@react-three/drei`, `meshoptimizer` (WASM decode), `frameloop="demand"`.
- **Mobile Shells**: Capacitor (`com.neuroatlas.app`, `@capacitor/haptics`) in `ios/` (SwiftPM) and `android/` (Gradle), synced from `dist/`.
- **Tests / Lint**: Vitest (`src/lib/__tests__/`), Oxlint (`.oxlintrc.json`, zero warnings enforced).
- **CI**: `.github/workflows/ci.yml` on Node 22 (`lint --deny-warnings`, `test`, zero-warning build with JS chunks <= 500 kB, `typecheck:pipeline`, permissive SPDX runtime license audit).

Key directories:
- `src/components/viewport/` — `BrainViewport.tsx`, `BrainPackMesh.tsx`, `OrientationGizmo.tsx`
- `src/components/ui/` — `TopBar.tsx`, `LayerControlBar.tsx`, `InspectorPanel.tsx`, lazy-loaded `StudyOverlay.tsx`, `ProGateModal.tsx`, `FirstRunTutorialModal.tsx`, `BackupRestoreModal.tsx`
- `src/data/catalog/` — 6 catalog files (179 structures) aggregated by `src/data/atlasCatalog.ts`
- `src/data/` — `curatedViews.ts` (5 presets), `pathways.ts` (7 circuits), generated `generatedCameraFocus.json`, `generatedModelVersion.json`, `generatedOccludedTargets.json`
- `src/lib/` — `fsrs.ts`, `bookmarksDb.ts`, `backupRestore.ts`, `entitlements.ts`, `sliceUtils.ts`, `clippedRaycast.ts`, `fuzzyMatch.ts`, `studyLogic.ts`, `colorPalettes.ts`, `localPreferences.ts`, `haptics.ts`
- `src/lib/billing/` — `RevenueCatAdapter`, `StripeAdapter`, `LocalDemoAdapter`, `cache.ts` (configured via `.env.example`, public keys only)
- `assets-pipeline/` — `build-packs.ts`, `build-icons.ts`, `build-standalone-preview.ts`, `gifti.ts`, `mesh-checks.ts`, `sources/`
- `public/models/` — 5 Meshopt-compressed `.glb` packs + `manifest.json` (179 meshes, ~187k tris, ~2.2 MB total)
- `public/sw.js` — Service worker (currently `neuroatlas-3d-v4-<build id>`; `assets-pipeline/pwa-precache.ts` adds the file list and build ID at build time)

## Critical Architectural Invariants

1. **Non-mirrored coordinate space (never flip X carelessly)**
   - `assets-pipeline/gifti.ts` `mniMmToScene(xMm, yMm, zMm)` returns `[-xMm / 100, (zMm - 10) / 100, (yMm + 18) / 100]`.
   - Scene axes: `+X` = patient **Left**, `+Y` = Superior, `+Z` = Anterior (1 unit = 100 mm).
   - Negating X makes the mapping a pure rotation (not a reflection). All meshes must keep outward CCW winding (checked by `mesh-checks.ts` and `modelAssets.test.ts`).
   - `sliceOffset` runs in anatomical direction (Right, Superior, Anterior); always pass through `sliceOffsetToScene(axis, offset)` before comparing against scene geometry (only `sagittal` negates).
2. **Model versioning & user data migrations**
   - Model URLs include the content hash from `src/data/generatedModelVersion.json` (see `generatedModelVersion.json`). Rebuild assets via `npm run build:assets` and bump `CACHE_NAME` in `public/sw.js` when shipped models or core assets change.
   - IndexedDB databases:
     - `neuroatlas_study_db` (v1, store `fsrs_cards`)
     - `neuroatlas_user_data_v1` (v2, stores `saved_views`, `structure_notes`); v1 -> v2 migrates pre-fix mirrored saved views via `migrateMirroredView`.
3. **1:1 Manifest-to-Catalog Parity**
   - Every `meshNode` in `public/models/manifest.json` must match an entry in `src/data/atlasCatalog.ts` (179 structures: 68 `cortex`, 31 `midbrain_brainstem`, 48 `deep_nuclei`, 16 `white_matter`, 16 `vasculature`).
4. **Quiz & Study Integrity**
   - Typed answers must never match another structure, a parent region or the wrong side (`fuzzyMatch.ts`; the test compares every pair).
   - Never leak target names before answering (hover, slice panel, etc.).
   - Distractors are randomized from proximate same-hemisphere structures (`fuzzyMatch.ts`).
   - 65 structures in `generatedOccludedTargets.json` auto-ghost surroundings when highlighted.
   - Raycasting must ignore clipped/sliced geometry (`clippedRaycast.ts`).
   - First tap grades once; Reveal counts as a miss; Find/Vignette Peel/Put back actions are ungraded; mastery requires two spaced consecutive correct reviews (`correctStreak`).
5. **Entitlements & Billing**
   - Okabe-Ito Color-Safe shading is **free** for all tiers; Realistic Tissue (`tissue_mode`), `layer_midbrain`, `layer_deep`, `systems_overlays`, `slicing_planes`, and `study_suite` are Pro-gated.
   - `applySavedView` must enforce feature gates.
   - Never place secret keys in `VITE_*` env vars. Never allow demo tier escalation when `canToggleDemoTier` is false (production billing mode).
6. **Build, Bundle, Git Hygiene & License Constraints**
   - Keep `vite.config.ts` Rolldown `codeSplitting` groups acyclic with every JS chunk <= 500 kB and zero Vite build warnings.
   - Lazy-load conditional modals/overlays (`React.lazy` + `Suspense`) with online idle prefetch.
   - Runtime dependencies and neuroimaging datasets must remain commercially permissive (`BSD-3-Clause`, `MIT`, `ISC`, `Apache-2.0`, `0BSD`, `OFL-1.1`); no GPL/LGPL/AGPL/MPL/CC-BY-SA runtime packages.
   - Keep `.agents/` in `.gitignore` (asserted by `src/lib/__tests__/buildAndCi.test.ts`).

## Known Open Issues / Technical Debt

- **License & Pre-Release Notices**: Root `LICENSE` is **Proprietary (All Rights Reserved)** (`Copyright (c) 2026 Joel Deerwester`). All datasets and runtime dependencies remain strictly permissive (`THIRD_PARTY_LICENSES.md`). Verbatim BSD-3-Clause notices from `nilearn` and `MICA-MNI/ENIGMA` are complete (PR #9); before commercial/App Store release, review FreeSurfer Part B applicability, transitive JS license text packaging, and repo visibility (`jd2504/neuroatlas3d` is currently public).
- **Geometry sources**: `src/data/generatedGeometrySource.json` marks each shape `atlas` (115), `template` (23, outlined by `assets-pipeline/derive_atlas_geometry.py`, not expert-validated) or `schematic` (41). Schematic vessels, nerves and tracts are fitted to the template by `fitCentreLine`; `modelAssets.test.ts` checks that placement.
- **Cortical surface**: 40,962 vertices per hemisphere from `derive_fine_cortex.py`. fsaverage5 vertices stay at their published positions; points between them take their curvature from the full-resolution white surface, so the added pial detail is estimated. Labels are still fsaverage5; `fine-cortex.ts` splits triangles so region borders are smooth. Never use ENIGMA's `fsa6_*` files: they are a neonatal brain.
- **Coordinate space**: everything is MNI152 mm. fsaverage-space surfaces must go through `mni305ToMni152` before `mniMmToScene`.
- **Clinical content audit**: The original 155 structures were audited in PR #10, with 119 unique FMA IDs verified live via EMBL-EBI OLS4 API, verified StatPearls citations added, clinical/synonym errors fixed, venous sinus UI labels fixed, and quiz anti-leak guards enforced. The 24 thalamic entries added in PR #11 have checked FMA IDs and cited sources, but have not had that content audit. Independent medical-faculty sign-off and replacing combined-mesh entries (e.g., aqueduct + 4th ventricle, bilateral STN) remain optional future polish.
- **Slice fidelity**: the slice list is exact (mesh extents), closed structures get cut faces in their own color, and solid cortical hemispheres render grey/white matter cut contrast via lazy-loaded `public/models/cortex_caps.glb` (`fsaverage` pial/white shells, `CortexCutCaps.tsx`; outlines computed in `src/lib/crossSection.ts`). Hidden or ghosted nuclei, ventricles and brainstem leave a gap there instead of reading as white matter, and taps select the cut face itself (`src/lib/cutFaces.ts`).
- **FSRS scheduler**: `src/lib/fsrs.ts` uses published `ts-fsrs` (`FSRS-6.0`, MIT, deterministic day-level scheduling) with full `FsrsCardState` backward compatibility.
- **Offline fonts**: `IBM Plex Sans` and `JetBrains Mono` are self-hosted via `@fontsource/*` (`OFL-1.1`) and precached offline in `dist/sw.js` (no external Google Fonts requests).
- **Native QA gap**: iOS and Android shells and real-device v1->v2 saved-view migration have not yet been verified on physical devices.

## Common Commands

- `npm run dev` — Vite dev server (`http://localhost:5173`)
- `npm run lint -- --deny-warnings` — Oxlint (must be 0 warnings, 0 errors)
- `npm test` — Vitest unit tests (8 test files in `src/lib/__tests__/`)
- `npm run build` — `tsc -b && vite build` (must emit 0 warnings, chunks <= 500 kB)
- `npm run typecheck:pipeline` — Strict TS check on `assets-pipeline/*.ts`
- `npm run build:assets` — Rebuild GLBs, manifest, camera focus, version hash, occlusion map
- `npm run build:icons` — Regenerate 37 PWA, iOS, and Android icon/splash assets
- `npm run build:preview` — Build standalone HTML preview (`dist/neuroatlas_3d_preview.html`)
- `npm run cap:sync` — Build web bundle and sync Capacitor `ios/` & `android/`
