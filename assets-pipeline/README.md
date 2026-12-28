# Modular 3D Brain Asset Pipeline

This pipeline produces five lazy-loadable, Meshopt-compressed glTF 2.0 (`.glb`) packs in a unified **MNI152-derived normalized coordinate space** (`+X` patient **Left**, `+Y` Superior, `+Z` Anterior; 1 unit ≈ 100 mm) plus `public/models/manifest.json`:

- `cortex.glb` — Left & Right frontal, parietal, temporal, occipital, and insular cortical meshes
- `midbrain_brainstem.glb` — Midbrain tegmentum, tectum (colliculi), substantia nigra, pons, medulla, cerebellum, CN III
- `deep_nuclei.glb` — Bilateral thalami, hypothalamus/pituitary, hippocampi, amygdalae, caudate, lentiform nucleus, ventricular system
- `white_matter.glb` — Corpus callosum and internal capsule / corticospinal projection tract
- `vasculature.glb` — Circle of Willis, basilar, vertebral, ACA, MCA, and PCA arterial network

## Running the Phase 0 Generator

```bash
npm run build:assets
```

## Swapping in Clinical Neuroimaging / Commercial Meshes (Phase 1+)

The application is strictly decoupled from how meshes are produced. To upgrade any pack using **FreeSurfer / MNI152** surfaces (e.g., Desikan-Killiany / Destrieux + ASEG) or a **commercially licensed Blender sculpt**:

1. Align all structures to MNI152 RAS space, then convert with `mniMmToScene` (`100 mm = 1.0 unit`). It negates X on purpose: swapping only Y and Z would mirror the brain. Faces must wind counter-clockwise seen from outside.
2. Ensure every anatomical mesh is a watertight manifold (required for crisp stencil cross-section caps during 3D slicing) and named to match `AtlasStructure.meshNode` in `src/data/atlasCatalog.ts`.
3. Export each pack as glTF 2.0 `.glb` with Meshopt compression (`EXT_meshopt_compression`) into `public/models/` and regenerate `public/models/manifest.json`.
4. Zero viewport or UI code changes are required.
