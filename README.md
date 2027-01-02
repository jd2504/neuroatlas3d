# NeuroAtlas 3D

Interactive cross-platform 3D neuroanatomy atlas for graduate neuroscience and neuroanatomy coursework (Web/PWA, iOS, and Android via React 19 + TypeScript + Three.js / React Three Fiber + Vite 8 + Vanilla CSS + Zustand + IndexedDB + Capacitor). For education only; not for diagnosis or treatment.

## Highlights

- **179 structures in MNI152 space across 5 Meshopt `.glb` packs (about 2.2 MB)**: 115 from published atlases, 23 outlined on the MNI152 template (not yet expert-validated) and 41 schematic. The inspector shows the source of every shape.
  - `cortex.glb` — **68 Desikan-Killiany parcels** on a 40,962-vertex `fsaverage` surface with baked sulcal shading and smooth region borders, moved from MNI305 to MNI152.
  - `midbrain_brainstem.glb` — **31 structures**: ATAG red nuclei; CerebrA cerebellum, vermis and optic chiasm; template-outlined nigra, peduncles, colliculi, PAG, tegmentum, pons and medulla; 11 schematic cranial nerve pairs.
  - `deep_nuclei.glb` — **48 structures**: 16 ENIGMA subcortical surfaces, **24 THOMAS thalamic labels (12 per side)**, ventricles, hypothalamus, subthalamic nuclei, pituitary, and schematic fornix, pineal and mammillary bodies.
  - `white_matter.glb` — **16 tracts**: template-outlined corpus callosum and internal capsule; schematic anterior commissure, corticospinal tract, arcuate, optic radiation, cingulum and uncinate, fitted to template white matter.
  - `vasculature.glb` — **16 schematic vessels**, fitted to run outside brain tissue.
- **3D Engine & Exploration Tools**: Non-mirrored MNI152 scene space (`+X` patient Left, outward CCW winding, content-hashed `.glb` URLs), render-on-demand (`frameloop="demand"`), Solid → Fresnel Ghost → Hidden layer toggles with adjustable **Ghost Translucency slider** (8%–60%), pass-through & clipped raycasting, single-plane Axial/Coronal/Sagittal slicing with a live **MNI152 mm readout**, cut faces colored by structure, **cortical grey/white matter cut contrast** (lazy-loaded `cortex_caps.glb` from `fsaverage` pial/white shells) & a list of **every structure the plane cuts**, **Atlas / Realistic Tissue / Okabe-Ito Color-Safe** shading modes (Color-Safe free for all tiers), **6 Curated Views** + **IndexedDB Saved 3D Camera Views** (with v1→v2 framing migration), **7 Interactive Neural Circuits**, **Bookmarks & Personal Study Notes**, ranked clinical syndrome search with auto-ghost reveal + Restore view, swipeable 3-detent mobile bottom sheet, and Capacitor native haptics.
- **Study & Spaced Repetition Suite**: 4 study modes (Pin & Identify MC/Free-Text with randomized proximate same-hemisphere distractors, Find on 3D with ungraded Peel layers, Clinical Vignette → Tap Lesion, 3D Flashcards) with anti-leak name hiding, auto-ghosted surroundings for occluded targets, first-tap grading, on-device **`ts-fsrs` (FSRS-6.0)** persistence (IndexedDB), per-layer spaced mastery bars (two spaced correct recalls in a row), Due Now review queue, clinical hints, and session accuracy tracking.
- **Production Readiness (Phase 3)**:
  - **Rolldown Bundle Code-Splitting & Lazy Modals**: `vite.config.ts` splits Three.js, R3F, Meshopt, React, UI, and atlas data cleanly under the 500 kB Vite limit with zero circular static imports; conditional panels (`StudyOverlay`, `ProGateModal`, `FirstRunTutorialModal`, `BackupRestoreModal`) lazy-load and idle-prefetch for offline PWA use.
  - **GitHub Actions CI**: `.github/workflows/ci.yml` runs `oxlint`, Vitest, zero-warning Vite build, `assets-pipeline` strict TypeScript check, and permissive runtime SPDX license auditing on Node 22.
  - **Branded PWA, Offline Fonts & Native Icons/Splash Screens**: `assets-pipeline/build-icons.ts` generates all 37 dark-studio PWA, opaque iOS (`1024×1024` RGB `AppIcon`, `2732×2732` `Splash`, `#0a0e14` `LaunchScreen.storyboard`), and Android adaptive mipmap/splash assets, self-hosted `IBM Plex Sans` & `JetBrains Mono` (`OFL-1.1`), plus `public/sw.js` `v4`, which saves the whole app, fonts, and all models on the first visit.
  - **Production Billing Adapter (`src/lib/billing/`)**: Platform-aware `RevenueCatAdapter` (Capacitor `Purchases` bridge on iOS/Android), backend-verified `StripeAdapter` (Web Checkout + Customer Portal), offline entitlement grace cache, and automatic `LocalDemoAdapter` fallback when unconfigured (see `.env.example`).
  - **First-Run Onboarding & Offline JSON Backup/Restore**: 6-step keyboard-accessible interactive tutorial (`?` / **Guide** button) and SHA-256 checksum-verified `NeuroAtlasBackupV1` JSON export/import with Merge/Replace modes, Free/Pro tier protection, and cross-DB rollback safety.
- **Native Mobile Shells**: Pre-configured Capacitor projects in [`ios/`](./ios) (Swift Package Manager + `@capacitor/haptics`) and [`android/`](./android) (Gradle + `@capacitor/haptics`) synced via `npm run cap:sync`.

## Development Commands

```bash
npm install
npm run build:assets       # Rebuild all 5 Meshopt-compressed .glb packs, manifest.json, cameraFocus, version hash & occlusion map
npm run build:icons        # Regenerate all 37 PWA, iOS, and Android icons & splash screens
npm run build:preview      # Build self-contained 179-structure standalone HTML preview (dist/neuroatlas_3d_preview.html)
npm run typecheck:pipeline # Strict TypeScript check for assets-pipeline/*.ts
npm run dev                # Start Vite dev server on http://localhost:5173
npm test                   # Run Vitest suite (model orientation & winding, quiz logic, assets/PWA, build/CI, billing, backup/restore, FSRS)
npm run build              # Type-check and build production web/PWA bundle (0 warnings)
npm run lint               # Run Oxlint checks (0 warnings, 0 errors)
npm run cap:sync           # Build web assets and sync to Capacitor native iOS/Android shells
```

## Billing Configuration

Copy `.env.example` to `.env.local` and configure public client keys only (never place secret keys in client env files):
- **iOS / Android**: Set `VITE_REVENUECAT_IOS_KEY` and/or `VITE_REVENUECAT_ANDROID_KEY`.
- **Web**: Set `VITE_STRIPE_API_BASE` pointing to your backend implementing `/entitlements`, `/create-checkout-session`, `/verify-session`, and `/create-portal-session`.
- **Local Preview**: Leave unset (or set `VITE_BILLING_MODE=local`) to run in offline Local Preview Mode with the Free/Pro tier preview toggle.

## Licensing & Attribution

NeuroAtlas 3D's source code, original assets, and clinical catalog content are proprietary (**All Rights Reserved** — see [`LICENSE`](./LICENSE)).

All third-party neuroimaging surface templates and shipped runtime dependencies use commercially permissive licenses (**BSD-3-Clause**, **MIT**, **ISC**, **Apache-2.0**, **0BSD**, **OFL-1.1**; zero CC-BY-SA or copyleft runtime libraries). See [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
