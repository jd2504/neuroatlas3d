# NeuroAtlas 3D

Interactive cross-platform 3D neuroanatomy atlas built for medical, nursing, and neuroscience students (Web, iOS, and Android via React + TypeScript + Three.js / React Three Fiber + Capacitor).

## Key Capabilities (Phase 0 Foundation)
- **Modular 3D Brain Packs (`public/models/*.glb`)**: Five MNI152-aligned, Meshopt-compressed glTF 2.0 packs (`cortex`, `midbrain_brainstem`, `deep_nuclei`, `white_matter`, `vasculature`) loaded on demand via `public/models/manifest.json`.
- **Layer & Systems Exploration**: Solid → Fresnel Ghost → Hidden cycling for Cortical, Midbrain/Brainstem, and Deep Subcortical layers, plus L/R hemisphere toggles and independent system overlays.
- **Pass-Through Raycasting & 3D Slicing**: Pointer taps pass cleanly through ghosted cortical layers to select deeper structures beneath; single-plane Axial, Coronal, and Sagittal slicing with solid stencil cross-section caps and Flip Side.
- **Clinical-Student Inspector & Study Suite**: Structured anatomical metadata (function, blood supply, pathways, clinical lesion correlates), Color-Coded Atlas vs. Realistic Tissue shading, search with auto-reveal + Restore view, and 4 study modes backed by on-device FSRS spaced repetition (IndexedDB).

## Local Development

```bash
npm install
npm run build:assets   # Regenerate Meshopt-compressed .glb packs & manifest.json
npm run dev            # Start Vite dev server on http://localhost:5173
npm test               # Run Vitest unit suite
npm run build          # Type-check and build production web bundle
npm run lint           # Run Oxlint checks
```

## Asset Swapping (Phase 1+)
See [`assets-pipeline/README.md`](./assets-pipeline/README.md) for instructions on swapping in FreeSurfer/MNI152 or commercially licensed Blender-exported `.glb` packs while preserving the `manifest.json` node contract.
