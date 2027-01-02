# Third-Party Licenses & Attributions

NeuroAtlas 3D uses only commercially permissive (non-copyleft, non-ShareAlike) neuroimaging datasets, fonts, and open-source runtime libraries.

## 1. Neuroimaging Surface Templates

### Nilearn `fsaverage5` Cortical Surfaces & Sulcal Maps
- **Source**: https://github.com/nilearn/nilearn (`nilearn/datasets/data/fsaverage5`)
- **License**: BSD-3-Clause (https://github.com/nilearn/nilearn/blob/main/LICENSE)
- **Files used**: `pial_left.gii.gz`, `pial_right.gii.gz`, `white_left.gii.gz`, `white_right.gii.gz`, `sulc_left.gii.gz`, `sulc_right.gii.gz`
- **Citations**:
  - Nilearn contributors, *Nilearn*, DOI: `10.5281/zenodo.8397156`; paper DOI: `10.3389/fninf.2014.00014` (*Frontiers in Neuroinformatics*, 2014).
  - Fischl, B., Sereno, M.I., Tootell, R.B.H., & Dale, A.M. (1999). *High-resolution intersubject averaging and a coordinate system for the cortical surface.* Human Brain Mapping, 8(4), 272–284. https://doi.org/10.1002/(SICI)1097-0193(1999)8:4<272::AID-HBM10>3.0.CO;2-4

Verbatim `nilearn/nilearn` `LICENSE`:

```text
Copyright (c) The nilearn developers.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.
3. Neither the name of the University nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE REGENTS AND CONTRIBUTORS ``AS IS'' AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE REGENTS OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
SUCH DAMAGE.
```

### MICA-MNI ENIGMA Toolbox Parcellations & Subcortical Surfaces
- **Source**: https://github.com/MICA-MNI/ENIGMA (`enigmatoolbox/datasets/parcellations` and `enigmatoolbox/datasets/surfaces`)
- **License**: BSD-3-Clause (https://github.com/MICA-MNI/ENIGMA/blob/master/LICENSE)
- **Files used**: `aparc_fsa5.csv`, `aparc_aseg_fsa5_with_sctx.csv` (`enigmatoolbox/datasets/parcellations`), `sctx_lh.gii`, `sctx_rh.gii`, `fsa_lh.gii`, `fsa_rh.gii`, `fsa_sphere_lh.gii`, `fsa_sphere_rh.gii` (`enigmatoolbox/datasets/surfaces`). The four `fsa` files (fsaverage white surface and sphere) are not redistributed; `assets-pipeline/derive_fine_cortex.py` uses them to build `sources/derived/cortex_41k.json.gz`
- **Citations**:
  - Larivière, S., Paquola, C., Park, By., Royer, J., Wang, Y., Benkarim, O., Vos de Wael, R., Valk, S., Thomopoulos, S.I., Kirschner, M., Lewis, L.B., Evans, A.C., Sisodiya, S.M., McDonald, C.R., Thompson, P.T., & Bernhardt, B.C. (2021). *The ENIGMA Toolbox: multiscale neural contextualization of multisite neuroimaging datasets.* Nature Methods, 18, 698–700. https://doi.org/10.1038/s41592-021-01186-4
  - Desikan, R.S., Ségonne, F., Fischl, B., et al. (2006). *An automated labeling system for subdividing the human cerebral cortex on MRI scans into gyral based regions of interest.* NeuroImage, 31(3), 968–980. https://doi.org/10.1016/j.neuroimage.2006.01.021

Verbatim `MICA-MNI/ENIGMA` `LICENSE`:

```text
BSD 3-Clause License

Copyright (c) 2020, saratheriver
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

Both BSD-3-Clause licenses permit commercial redistribution and derivative 3D mesh optimization without copyleft or ShareAlike obligations, subject to retaining the copyright notices and license disclaimers above.

### Upstream FreeSurfer Provenance Note
Both `nilearn`'s `fsaverage5` surface/sulcal files (`Fischl et al., 1999`) and `MICA-MNI/ENIGMA`'s Desikan-Killiany parcellations and subcortical surfaces (`Desikan et al., 2006`, derived from `aparc+aseg.mgz`) originate from FreeSurfer. The same applies to `fsa_{lh,rh}.gii` and `fsa_sphere_{lh,rh}.gii` in ENIGMA. Neither upstream repository reproduces FreeSurfer's license file; applicability of the FreeSurfer Software License Agreement v1.0 (Part B) should be reviewed by the project owner or legal counsel prior to commercial or App Store release.

### Volumetric atlases and template used for derived surfaces
`assets-pipeline/derive_atlas_geometry.py` turns these volumes into the surfaces in `assets-pipeline/sources/derived/` (thresholded, smoothed, simplified and in places subdivided by us). The volumes themselves are not shipped. Copies and licence files were taken from https://github.com/data-others/atlas; SHA-256 hashes are in `sources/derived/report.json`.

| Source | Used for | Licence |
|--------|----------|---------|
| THOMAS thalamic atlas: Saranathan et al. (2021), *Sci Data* 8:275, https://doi.org/10.1038/s41597-021-01062-y | 24 thalamic, habenular and mammillothalamic surfaces | CC0 1.0 |
| ATAG 7T basal ganglia atlas: Keuken et al. (2014), *NeuroImage*; Copyright (c) 2014 University of Amsterdam and Max Planck Institute for Human Cognitive and Brain Sciences. The copy used is shifted 3 mm in y to match ICBM152 space. | Red nucleus; seed for the substantia nigra | CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) |
| CerebrA: Manera et al. (2020), *Sci Data* 7:237 | Cerebellum, vermis, third and fourth ventricles, optic chiasm; limits for brainstem, hypothalamus and internal capsule | MNI/McGill notice below |
| ICBM152 2009b nonlinear asymmetric T1w and T2w averages: Fonov et al. (2011), *NeuroImage* | Brainstem, nigra, subthalamic nucleus, callosum, capsule and pituitary outlines; tissue distance fields | MNI/McGill notice below |

```text
Copyright (C) 1993-2004 Louis Collins, McConnell Brain Imaging Centre, Montreal
Neurological Institute, McGill University. Permission to use, copy, modify, and
distribute this software and its documentation for any purpose and without fee is
hereby granted, provided that the above copyright notice appear in all copies. The
authors and McGill University make no representations about the suitability of this
software for any purpose. It is provided "as is" without express or implied warranty.
The authors are not responsible for any data loss, equipment damage, property loss, or
injury to subjects or patients resulting from the use or misuse of this software package.
```

Reviewed and **not** used because their terms conflict with this project's licence rule: SUIT cerebellar atlas (CC BY-NC 3.0), Julich-Brain (CC BY-NC-SA 4.0), HCP1065 tractography (CC BY-SA 4.0), HCPex (GPL-3.0), PD25 (CC BY-NC-SA 3.0). The Allen Human Reference Atlas has its own terms and was not used.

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
| `ts-fsrs` | MIT | Published FSRS-6.0 spaced-repetition scheduler (`src/lib/fsrs.ts`) |
| `lucide-react` | ISC | UI icons |
| `@capacitor/core`, `@capacitor/ios`, `@capacitor/android`, `@capacitor/haptics` | MIT | Cross-platform native mobile shells & haptics |
| `webgl-constants` (transitive via `@react-three/drei`) | MIT | WebGL constant definitions (verified from `node_modules/webgl-constants/LICENSE`, `Copyright (c) 2019 Tim van Scherpenzeel`; lockfile omits `license` field) |

Additional non-MIT/ISC transitive runtime dependencies present in `package-lock.json` (77 total non-dev packages; all verified commercially permissive in CI):
- **Apache-2.0**: `@dimforge/rapier3d-compat`, `@mediapipe/tasks-vision`, `draco3d`, `hls.js`, `promise-worker-transferable`
- **BSD-3-Clause**: `ieee754`
- **0BSD**: `tslib`
- **OFL-1.1**: `@fontsource/ibm-plex-sans`, `@fontsource/jetbrains-mono`

## 3. Fonts

- **IBM Plex Sans** (`@fontsource/ibm-plex-sans`, weights 400/500/600/700, `latin` + `latin-ext`) & **JetBrains Mono** (`@fontsource/jetbrains-mono`, weights 400/500, `latin` + `latin-ext`), self-hosted as local WOFF2 assets and precached offline by `dist/sw.js` — **SIL Open Font License 1.1 (OFL-1.1)** (commercially permissive). The verbatim copyright notices and license texts ship with the app as [`licenses/ibm-plex-sans-OFL.txt`](./public/licenses/ibm-plex-sans-OFL.txt) and [`licenses/jetbrains-mono-OFL.txt`](./public/licenses/jetbrains-mono-OFL.txt).

## 4. Build-Time Asset Pipeline Tools (Not Shipped in Client Bundle)

- `sharp` (**Apache-2.0**): Build-time rasterization of SVG emblems into PWA, iOS, and Android PNG icons and splash screens (`assets-pipeline/build-icons.ts`).
- `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` (**MIT**): Build-time Meshopt `.glb` pack compilation (`assets-pipeline/build-packs.ts`).
