# NeuroAtlas 3D

Interactive cross-platform 3D neuroanatomy atlas built for medical, nursing, and neuroscience students (Web/PWA, iOS, and Android via React + TypeScript + Three.js / React Three Fiber + Vite + Capacitor).

## Phase 1 Core Explorer Highlights
- **155 Clinical-Student Structures Across 5 Modular Meshopt `.glb` Packs (1.55 MB total)**:
  - `cortex.glb` — **68 real human `fsaverage5` Desikan-Killiany cortical gyri** (34 Left + 34 Right) with baked per-vertex sulcal ambient occlusion (`COLOR_0`, BSD-3-Clause `nilearn` + `MICA-MNI/ENIGMA`).
  - `midbrain_brainstem.glb` — **31 structures**: midbrain tegmentum, peduncles, superior/inferior colliculi, substantia nigra, red nuclei, PAG, pons, medulla, striated cerebellum, and **all 12 Cranial Nerves (CN I–XII)**.
  - `deep_nuclei.glb` — **24 structures**: **16 real human ENIGMA subcortical meshes** (bilateral thalamus, caudate, putamen, pallidum, hippocampus, amygdala, nucleus accumbens, lateral ventricles) plus 8 midline nuclei & ventricular structures.
  - `white_matter.glb` — **16 white matter tracts**: corpus callosum (genu/body/splenium), anterior commissure, bilateral internal capsule, corticospinal tract, arcuate fasciculus, optic radiation/Meyer loop, cingulum, and uncinate fasciculus.
  - `vasculature.glb` — **16 vessels**: vertebral, basilar, bilateral ICA/ACA/MCA/PComm/PCA, AComm, superior sagittal sinus, and bilateral transverse/sigmoid sinuses.
- **3D Engine & Exploration Tools (Phase 2)**: Render-on-demand (`frameloop="demand"`), Solid → Fresnel Ghost → Hidden layer toggles with adjustable **Ghost Translucency slider** (8%–60%), pass-through raycasting, single-plane Axial/Coronal/Sagittal slicing with live **MNI152 mm plane readout** & clickable **intersected structure chips**, **Atlas / Realistic Tissue / Okabe-Ito Color-Safe** shading modes, **5 Curated Clinical Views** + **IndexedDB Saved 3D Camera Views**, **7 Interactive Neural Circuits** (node-by-node 3D navigation), **Bookmarks & Personal Study Notes**, ranked clinical syndrome search with auto-ghost reveal + Restore view, swipeable 3-detent mobile bottom sheet, Capacitor native haptics, and offline PWA caching.
- **Study & Spaced Repetition Suite**: 4 study modes (Pin & Identify MC/Free-Text, Find on 3D, Clinical Vignette → Tap Lesion, 3D Flashcards) with on-device FSRS persistence (IndexedDB), per-layer mastery bars (two spaced correct recalls in a row), Due Now review queue, clinical hints, session accuracy tracking, and clean Free/Pro entitlement gates.
- **Native Mobile Shells**: Pre-configured Capacitor projects in [`ios/`](./ios) (Swift Package Manager + `@capacitor/haptics`) and [`android/`](./android) (Gradle + `@capacitor/haptics`) synced via `npm run cap:sync`.

## Development Commands

```bash
npm install
npm run build:assets   # Rebuild all 5 Meshopt-compressed .glb packs, manifest.json & cameraFocus presets
npm run dev            # Start Vite dev server on http://localhost:5173
npm test               # Run Vitest suite (catalog/manifest parity, model orientation & winding, quiz logic, search, FSRS)
npm run build          # Type-check and build production web/PWA bundle
npm run lint           # Run Oxlint checks
npm run cap:sync       # Build web assets and sync to Capacitor native iOS/Android shells
```

## Licensing & Attribution
All neuroimaging surface templates are commercially permissive (**BSD 3-Clause**; no CC-BY-SA ShareAlike restrictions). See [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).
