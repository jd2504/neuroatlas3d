import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { ATLAS_STRUCTURES } from '../src/data/atlasCatalog';
import { CURATED_VIEWS } from '../src/data/curatedViews';
import { NEURAL_PATHWAYS } from '../src/data/pathways';

const MODELS_DIR = path.resolve(process.cwd(), 'public/models');
const OUT_HTML = path.resolve(
  process.argv[2] ?? path.resolve(process.cwd(), 'dist/neuroatlas_3d_preview.html'),
);

interface PackedMeshMeta {
  id: string;
  vCount: number;
  iCount: number;
}

async function packAllGlbPacks(): Promise<{ meta: PackedMeshMeta[]; b64: string; totalTris: number }> {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const packFiles = [
    'cortex.glb',
    'midbrain_brainstem.glb',
    'deep_nuclei.glb',
    'white_matter.glb',
    'vasculature.glb',
  ];

  const meta: PackedMeshMeta[] = [];
  const chunks: Buffer[] = [];
  let totalTris = 0;

  for (const file of packFiles) {
    const doc = await io.readBinary(fs.readFileSync(path.join(MODELS_DIR, file)));
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const prim = mesh.listPrimitives()[0];
      if (!prim) continue;

      const name = node.getName();
      const posAcc = prim.getAttribute('POSITION');
      const normAcc = prim.getAttribute('NORMAL');
      const colAcc = prim.getAttribute('COLOR_0');
      const idxAcc = prim.getIndices();
      if (!posAcc || !normAcc) continue;

      // Apply node's KHR_mesh_quantization TRS matrix to recover exact MNI scene coordinates
      const mat = new THREE.Matrix4().fromArray(node.getWorldMatrix());
      const normalMat = new THREE.Matrix3().getNormalMatrix(mat);
      const v = new THREE.Vector3();
      const n = new THREE.Vector3();

      const vCount = posAcc.getCount();
      const qPos = new Int16Array(vCount * 3);
      const qNrm = new Int8Array(vCount * 3);
      const qAO = new Uint8Array(vCount);

      const posArr = [0, 0, 0];
      const normArr = [0, 0, 0];
      const colArr = [1, 1, 1];

      for (let i = 0; i < vCount; i++) {
        posAcc.getElement(i, posArr);
        v.set(posArr[0], posArr[1], posArr[2]).applyMatrix4(mat);
        qPos[i * 3] = Math.max(-32767, Math.min(32767, Math.round(v.x * 4000)));
        qPos[i * 3 + 1] = Math.max(-32767, Math.min(32767, Math.round(v.y * 4000)));
        qPos[i * 3 + 2] = Math.max(-32767, Math.min(32767, Math.round(v.z * 4000)));

        normAcc.getElement(i, normArr);
        n.set(normArr[0], normArr[1], normArr[2]).applyMatrix3(normalMat).normalize();
        qNrm[i * 3] = Math.max(-127, Math.min(127, Math.round(n.x * 127)));
        qNrm[i * 3 + 1] = Math.max(-127, Math.min(127, Math.round(n.y * 127)));
        qNrm[i * 3 + 2] = Math.max(-127, Math.min(127, Math.round(n.z * 127)));

        if (colAcc) {
          colAcc.getElement(i, colArr);
          qAO[i] = Math.max(0, Math.min(255, Math.round(colArr[0] * 255)));
        } else {
          qAO[i] = 245;
        }
      }

      let qIdx: Uint16Array;
      if (idxAcc) {
        const iCount = idxAcc.getCount();
        qIdx = new Uint16Array(iCount);
        for (let i = 0; i < iCount; i++) qIdx[i] = idxAcc.getScalar(i);
      } else {
        qIdx = new Uint16Array(vCount);
        for (let i = 0; i < vCount; i++) qIdx[i] = i;
      }

      totalTris += qIdx.length / 3;
      meta.push({ id: name, vCount, iCount: qIdx.length });
      chunks.push(
        Buffer.from(qPos.buffer),
        Buffer.from(qNrm.buffer),
        Buffer.from(qAO.buffer),
        Buffer.from(qIdx.buffer),
      );
    }
  }

  const rawBuf = Buffer.concat(chunks);
  const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
  return { meta, b64: gzBuf.toString('base64'), totalTris: Math.round(totalTris) };
}

async function main() {
  const packed = await packAllGlbPacks();

  const compactCatalog = ATLAS_STRUCTURES.map((s) => ({
    id: s.id,
    name: s.name,
    synonyms: s.synonyms,
    layer: s.layer,
    system: s.system,
    hemi: s.hemisphere,
    fma: s.ontologyId,
    color: s.atlasColor,
    tissue: s.tissueColor,
    summary: s.summary,
    fn: s.function,
    blood: s.bloodSupply,
    pathways: s.pathways,
    clinical: s.clinicalCorrelates,
    target: s.cameraFocus.target,
    camPos: s.cameraFocus.position,
  }));

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>NeuroAtlas 3D — 179-Structure Interactive Preview</title>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>
    html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
    canvas { touch-action: none; display: block; width: 100%; height: 100%; }
    .no-scrollbar { scrollbar-width: none; }
    .no-scrollbar::-webkit-scrollbar { display: none; }
    @media (max-width: 767px) {
      #sheetAside {
        position: fixed; left: 0; right: 0; bottom: 0; width: 100%;
        border-radius: 18px 18px 0 0; transition: max-height 200ms ease;
      }
      #sheetAside[data-detent="peek"] { max-height: 24dvh; }
      #sheetAside[data-detent="half"] { max-height: 48dvh; }
      #sheetAside[data-detent="full"] { max-height: 82dvh; }
    }
  </style>
  <script>
    (function () {
      var s = getComputedStyle(document.documentElement);
      if (!s.getPropertyValue('--card').trim()) {
        var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        var vars = dark
          ? { '--background': '#0f172a', '--card': '#1e293b', '--foreground': '#f1f5f9', '--muted-foreground': '#94a3b8', '--border': '#334155', '--primary': '#38bdf8' }
          : { '--background': '#f8fafc', '--card': '#ffffff', '--foreground': '#0f172a', '--muted-foreground': '#64748b', '--border': '#cbd5e1', '--primary': '#0284c7' };
        Object.keys(vars).forEach(function (k) { document.documentElement.style.setProperty(k, vars[k]); });
      }
    })();
  </script>
</head>
<body class="bg-[var(--background)] text-[var(--foreground)] antialiased h-full flex flex-col">
  <header class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--card)] shrink-0 z-20">
    <div class="flex items-center gap-2 min-w-0">
      <div class="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--background)] flex items-center justify-center text-xs font-bold text-[var(--primary)]">NA</div>
      <div class="leading-tight">
        <div class="text-sm font-semibold tracking-tight">NeuroAtlas 3D</div>
        <div class="text-xs text-[var(--muted-foreground)] hidden sm:block">179 Structures · 41 Schematic</div>
      </div>
    </div>

    <div class="relative flex-1 max-w-md min-w-[165px]">
      <input
        id="searchInput"
        type="search"
        placeholder="Search gyri, CN I–XII, Weber, Broca, Wallenberg… (/)"
        class="w-full h-8 px-2.5 rounded-lg text-xs bg-[var(--background)] border border-[var(--border)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-[var(--primary)]"
      />
      <div id="searchDropdown" class="hidden absolute left-0 right-0 top-9 rounded-lg border border-[var(--border)] bg-[var(--card)] shadow-lg overflow-hidden z-40"></div>
    </div>

    <div class="flex items-center gap-1.5">
      <button id="restoreBtn" class="hidden h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--primary)] text-[var(--primary)] bg-[var(--background)]">
        Restore view
      </button>
      <button id="shadingBtn" class="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]" title="Cycle Atlas → Realistic Tissue → Color-Safe (T)">
        Atlas
      </button>
      <button id="quizToggleBtn" class="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]">
        Study
      </button>
    </div>
  </header>

  <div class="flex-1 min-h-0 flex flex-col md:flex-row relative overflow-hidden">
    <section class="relative flex-1 min-h-[320px] overflow-hidden bg-[var(--background)]">
      <canvas id="glCanvas"></canvas>

      <div id="loadingBanner" class="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[var(--muted-foreground)]">
        Decoding 179 3D meshes…
      </div>

      <div id="hoverHud" class="hidden pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-medium border border-[var(--border)] bg-[var(--card)] shadow"></div>

      <!-- Orientation Gizmo -->
      <div class="absolute top-3 right-3 p-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow flex flex-col gap-1 z-10">
        <div class="grid grid-cols-3 gap-1">
          <button data-orient="A" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">A</button>
          <button data-orient="P" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">P</button>
          <button data-orient="S" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">S</button>
          <button data-orient="I" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">I</button>
          <button data-orient="L" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">L</button>
          <button data-orient="R" class="w-6 h-6 rounded text-xs font-mono font-semibold bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">R</button>
        </div>
        <button id="resetCamBtn" class="h-6 rounded text-xs font-medium bg-[var(--background)] border border-[var(--border)] hover:border-[var(--primary)]">Reset</button>
      </div>

      <!-- Popovers + Floating Bottom Dock -->
      <div class="absolute bottom-3 left-1/2 -translate-x-1/2 w-[96%] max-w-[680px] flex flex-col items-center gap-2 z-20 pointer-events-none">
        <div id="systemsPopover" class="hidden pointer-events-auto w-full max-w-[460px] p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg space-y-2.5 text-xs">
          <div class="flex items-center justify-between font-semibold">
            <span>Systems, Hemispheres & Ghosting</span>
            <button id="closeSystemsBtn" class="px-1.5 py-0.5 rounded hover:bg-[var(--background)]">✕</button>
          </div>
          <div class="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <span class="text-[var(--muted-foreground)]">Hemispheres</span>
            <div class="flex gap-1.5">
              <button id="hemiLBtn" class="px-2.5 py-1 rounded-md border border-[var(--primary)] text-[var(--primary)] bg-[var(--background)] font-medium">Left On</button>
              <button id="hemiRBtn" class="px-2.5 py-1 rounded-md border border-[var(--primary)] text-[var(--primary)] bg-[var(--background)] font-medium">Right On</button>
            </div>
          </div>
          <div class="space-y-1 pb-2 border-b border-[var(--border)]">
            <div class="flex items-center justify-between text-[var(--muted-foreground)]">
              <span>Ghost Translucency</span>
              <code id="ghostReadout" class="font-mono text-[var(--foreground)]">25%</code>
            </div>
            <input id="ghostSlider" type="range" min="0.08" max="0.60" step="0.02" value="0.25" class="w-full accent-[var(--primary)]" />
          </div>
          <div class="grid grid-cols-2 gap-1.5" id="systemButtons"></div>
        </div>

        <div id="slicePopover" class="hidden pointer-events-auto w-full max-w-[460px] p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg space-y-2.5 text-xs">
          <div class="flex items-center justify-between font-semibold">
            <span>Single-Plane 3D Slicing (approx. MNI)</span>
            <button id="closeSliceBtn" class="px-1.5 py-0.5 rounded hover:bg-[var(--background)]">✕</button>
          </div>
          <div class="flex flex-wrap gap-1.5" id="sliceAxisBtns"></div>
          <div id="sliceSliderWrap" class="hidden space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-[var(--muted-foreground)]">Plane: <code id="sliceReadout" class="font-mono text-[var(--foreground)]">Z = +10 mm</code></span>
              <button id="sliceFlipBtn" class="px-2 py-1 rounded border border-[var(--border)] bg-[var(--background)]">Flip Side</button>
            </div>
            <input id="sliceSlider" type="range" min="-0.72" max="0.72" step="0.01" value="0" class="w-full accent-[var(--primary)]" />
            <div id="sliceHits" class="flex flex-wrap gap-1 max-h-16 overflow-y-auto pt-1 border-t border-[var(--border)]"></div>
          </div>
        </div>

        <div id="viewsPopover" class="hidden pointer-events-auto w-full max-w-[460px] p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg space-y-2 text-xs">
          <div class="flex items-center justify-between font-semibold">
            <span>Curated Clinical 3D Views</span>
            <button id="closeViewsBtn" class="px-1.5 py-0.5 rounded hover:bg-[var(--background)]">✕</button>
          </div>
          <div class="space-y-1.5 max-h-60 overflow-y-auto" id="curatedViewsList"></div>
        </div>

        <div class="pointer-events-auto flex items-center gap-1.5 px-2 py-1.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-lg overflow-x-auto no-scrollbar max-w-full">
          <button data-layer="cortical" class="layer-btn flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--primary)] bg-[var(--background)] whitespace-nowrap">
            <span>Cortical</span><span class="layer-badge font-mono uppercase text-[10px] opacity-80">solid</span>
          </button>
          <button data-layer="midbrain" class="layer-btn flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--primary)] bg-[var(--background)] whitespace-nowrap">
            <span>Midbrain</span><span class="layer-badge font-mono uppercase text-[10px] opacity-80">solid</span>
          </button>
          <button data-layer="deep" class="layer-btn flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--primary)] bg-[var(--background)] whitespace-nowrap">
            <span>Deep</span><span class="layer-badge font-mono uppercase text-[10px] opacity-80">solid</span>
          </button>
          <div class="w-px h-5 bg-[var(--border)] shrink-0"></div>
          <button id="systemsBtn" class="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] whitespace-nowrap">Systems</button>
          <button id="sliceBtn" class="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] whitespace-nowrap">Slice</button>
          <button id="viewsBtn" class="h-8 px-2.5 rounded-lg text-xs font-medium border border-[var(--border)] bg-[var(--background)] whitespace-nowrap">Views</button>
        </div>
      </div>
    </section>

    <aside id="sheetAside" data-detent="half" class="w-full md:w-[372px] border-t md:border-t-0 md:border-l border-[var(--border)] bg-[var(--card)] flex flex-col min-h-0 shrink-0 z-30 shadow-lg md:shadow-none">
      <div id="sheetGrab" class="md:hidden w-full py-2 flex justify-center cursor-ns-resize touch-none border-b border-[var(--border)]/40">
        <span class="w-10 h-1 rounded-full bg-[var(--muted-foreground)]/40"></span>
      </div>
      <div id="inspectorContainer" class="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs"></div>
    </aside>
  </div>

  <script>
    const STRUCTURES = ${JSON.stringify(compactCatalog)};
    const BY_ID = Object.fromEntries(STRUCTURES.map((s) => [s.id, s]));
    const CURATED_VIEWS = ${JSON.stringify(CURATED_VIEWS)};
    const NEURAL_PATHWAYS = ${JSON.stringify(NEURAL_PATHWAYS)};
    const MESH_META = ${JSON.stringify(packed.meta)};
    const MESH_GZ_B64 = "${packed.b64}";

    const SYSTEM_LABELS = {
      cortex_lobe: 'Cortical Gyri',
      brainstem_cerebellum: 'Brainstem & Cerebellum',
      cranial_nerves: 'Cranial Nerves (I–XII)',
      diencephalon: 'Diencephalon',
      thalamic_nuclei: 'Thalamic Nuclei',
      basal_ganglia: 'Basal Ganglia',
      limbic: 'Limbic System',
      ventricles: 'Ventricles',
      white_matter: 'White Matter Tracts',
      vasculature: 'Cerebral Vasculature',
    };
    const OKABE_ITO = {
      cortex_lobe: '#56b4e9', brainstem_cerebellum: '#009e73', cranial_nerves: '#f0e442',
      diencephalon: '#e69f00', thalamic_nuclei: '#f5c26b', basal_ganglia: '#0072b2', limbic: '#cc79a7',
      ventricles: '#88d4f5', white_matter: '#e2e8f0', vasculature: '#d55e00',
    };
    const SYSTEM_OVERLAYS = [
      { id: 'vasculature', label: 'Cerebral Vasculature', note: '16 Circle of Willis & Sinuses' },
      { id: 'white_matter', label: 'White Matter Tracts', note: '16 Callosum, CST & Tracts' },
      { id: 'ventricles', label: 'Ventricles', note: 'Lateral, 3rd & 4th' },
      { id: 'limbic', label: 'Limbic System', note: 'Hippocampus, Amygdala, Fornix' },
      { id: 'basal_ganglia', label: 'Basal Ganglia', note: 'Caudate, Putamen, Pallidum, STN' },
      { id: 'thalamic_nuclei', label: 'Thalamic Nuclei', note: '12 per side (THOMAS atlas)' },
      { id: 'diencephalon', label: 'Diencephalon', note: 'Thalamus, Hypothalamus, Pituitary' },
      { id: 'cranial_nerves', label: 'Cranial Nerves (I–XII)', note: 'All 12 Cranial Nerves' },
      { id: 'brainstem_cerebellum', label: 'Brainstem & Cerebellum', note: 'Midbrain, Pons, Medulla' },
    ];

    const state = {
      layers: { cortical: 'solid', midbrain: 'solid', deep: 'solid' },
      systems: { cortex_lobe: true, brainstem_cerebellum: true, cranial_nerves: true, diencephalon: true, thalamic_nuclei: false, basal_ganglia: true, limbic: true, ventricles: true, white_matter: false, vasculature: false },
      hemi: { left: true, right: true },
      ghostOpacity: 0.25,
      shading: 'atlas',
      sliceAxis: 'none',
      sliceOffset: 0,
      sliceFlip: false,
      selectedId: null,
      hoveredId: null,
      isolatedId: null,
      restoreSnap: null,
      browseLayer: 'cortical',
      browseSystem: 'all',
      quizOpen: false,
      quizFlipped: false,
      quizTargetId: 'L_deep_hippocampus',
      cam: { yaw: 0.74, pitch: 0.28, dist: 3.15, tx: 0, ty: -0.06, tz: 0, gYaw: 0.74, gPitch: 0.28, gDist: 3.15, gTx: 0, gTy: -0.06, gTz: 0 },
    };

    function hexToRgb(hex) {
      const n = parseInt(hex.slice(1), 16);
      return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
    }
    function structColor(s) {
      if (state.shading === 'tissue') return s.tissue;
      if (state.shading === 'colorblind') return OKABE_ITO[s.system];
      return s.color;
    }
    function effectiveMode(s) {
      const m = state.layers[s.layer];
      if (!state.systems[s.system]) return 'hidden';
      if (s.hemi === 'left' && !state.hemi.left) return 'hidden';
      if (s.hemi === 'right' && !state.hemi.right) return 'hidden';
      if (state.isolatedId) return s.id === state.isolatedId ? 'solid' : 'ghost';
      return m;
    }
    function focusPose(camPos, target) {
      const dx = camPos[0] - target[0], dy = camPos[1] - target[1], dz = camPos[2] - target[2];
      const dist = Math.max(1.0, Math.min(4.8, Math.hypot(dx, dy, dz)));
      state.cam.gYaw = Math.atan2(dx, dz);
      state.cam.gPitch = Math.max(-1.38, Math.min(1.38, Math.asin(Math.max(-1, Math.min(1, dy / dist)))));
      state.cam.gDist = dist;
      state.cam.gTx = target[0]; state.cam.gTy = target[1]; state.cam.gTz = target[2];
    }
    function formatMni(axis, off) {
      if (axis === 'axial') { const z = Math.round(off * 100 + 10); return \`Z = \${z >= 0 ? '+' : ''}\${z} mm (approx. MNI)\`; }
      if (axis === 'coronal') { const y = Math.round(off * 100 - 18); return \`Y = \${y >= 0 ? '+' : ''}\${y} mm (approx. MNI)\`; }
      if (axis === 'sagittal') { const x = Math.round(off * 100); return \`X = \${x >= 0 ? '+' : ''}\${x} mm (approx. MNI)\`; }
      return 'Off';
    }

    // =========================================================================
    // WEBGL1 ENGINE RENDERING THE SHIPPED MESHES
    // =========================================================================
    const canvas = document.getElementById('glCanvas');
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true });

    const VS = \`
      attribute vec3 aPos;
      attribute vec3 aNrm;
      attribute float aAO;
      uniform mat4 uProj;
      uniform mat4 uView;
      varying vec3 vPos;
      varying vec3 vNrm;
      varying float vAO;
      void main() {
        vPos = aPos;
        vNrm = aNrm;
        vAO = aAO;
        gl_Position = uProj * uView * vec4(aPos, 1.0);
      }
    \`;
    const FS = \`
      precision mediump float;
      uniform vec3 uColor;
      uniform vec3 uCamPos;
      uniform vec3 uEmissive;
      uniform float uGhost;
      uniform float uGhostOpacity;
      uniform float uUseClip;
      uniform vec3 uClipNrm;
      uniform float uClipConst;
      uniform float uPickMode;
      varying vec3 vPos;
      varying vec3 vNrm;
      varying float vAO;
      void main() {
        if (uUseClip > 0.5 && dot(vPos, uClipNrm) + uClipConst < 0.0) discard;
        if (uPickMode > 0.5) { gl_FragColor = vec4(uColor, 1.0); return; }
        vec3 N = normalize(vNrm);
        vec3 V = normalize(uCamPos - vPos);
        if (uGhost > 0.5) {
          float fres = pow(1.0 - abs(dot(N, V)), 2.2);
          vec3 rim = mix(uColor, vec3(0.76, 0.92, 0.98), 0.52);
          gl_FragColor = vec4(rim, clamp(0.045 + fres * uGhostOpacity * 1.95, 0.035, 0.52));
          return;
        }
        if (!gl_FrontFacing) {
          vec3 Nback = -N;
          float db = max(dot(Nback, normalize(vec3(2.4, 3.2, 2.8))), 0.0);
          gl_FragColor = vec4(mix(uColor * vAO, vec3(0.24, 0.30, 0.38), 0.45) * (0.45 + 0.55 * db), 1.0);
          return;
        }
        vec3 L1 = normalize(vec3(3.2, 4.0, 3.6));
        vec3 L2 = normalize(vec3(-3.6, 1.8, -2.5));
        vec3 L3 = normalize(vec3(0.4, -3.0, 1.5));
        float d1 = max(dot(N, L1), 0.0);
        float d2 = max(dot(N, L2), 0.0);
        float d3 = max(dot(N, L3), 0.0);
        vec3 H = normalize(L1 + V);
        float spec = pow(max(dot(N, H), 0.0), 26.0) * 0.14;
        // Hemisphere ambient + 3-point medical studio lighting multiplied by baked AO (sulcal AO on fsaverage5)
        vec3 lit = uColor * vAO * (0.30 + 0.72 * d1 + 0.34 * d2 + 0.18 * d3) + vec3(spec) * vAO + uEmissive;
        gl_FragColor = vec4(lit, 1.0);
      }
    \`;

    function compile(t, s) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; }
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const loc = {
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNrm: gl.getAttribLocation(prog, 'aNrm'),
      aAO: gl.getAttribLocation(prog, 'aAO'),
      uProj: gl.getUniformLocation(prog, 'uProj'),
      uView: gl.getUniformLocation(prog, 'uView'),
      uColor: gl.getUniformLocation(prog, 'uColor'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uEmissive: gl.getUniformLocation(prog, 'uEmissive'),
      uGhost: gl.getUniformLocation(prog, 'uGhost'),
      uGhostOpacity: gl.getUniformLocation(prog, 'uGhostOpacity'),
      uUseClip: gl.getUniformLocation(prog, 'uUseClip'),
      uClipNrm: gl.getUniformLocation(prog, 'uClipNrm'),
      uClipConst: gl.getUniformLocation(prog, 'uClipConst'),
      uPickMode: gl.getUniformLocation(prog, 'uPickMode'),
    };

    let gpuMeshes = [];
    const pickFbo = gl.createFramebuffer(), pickTex = gl.createTexture(), pickDepth = gl.createRenderbuffer();

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        gl.bindTexture(gl.TEXTURE_2D, pickTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindRenderbuffer(gl.RENDERBUFFER, pickDepth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pickFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pickTex, 0);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, pickDepth);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    }

    function mat4Perspective(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    }
    function mat4LookAt(eye, tgt) {
      let zx = eye[0] - tgt[0], zy = eye[1] - tgt[1], zz = eye[2] - tgt[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = zz, xy = 0, xz = -zx;
      l = Math.hypot(xx, xy, xz);
      if (l < 1e-5) { xx = 1; xy = 0; xz = 0; } else { xx /= l; xz /= l; }
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1,
      ]);
    }

    function drawMesh(m) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo); gl.enableVertexAttribArray(loc.aPos); gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nbo); gl.enableVertexAttribArray(loc.aNrm); gl.vertexAttribPointer(loc.aNrm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.abo); gl.enableVertexAttribArray(loc.aAO); gl.vertexAttribPointer(loc.aAO, 1, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }

    function render(forPick = false) {
      if (gpuMeshes.length === 0) return;
      resize();
      const c = state.cam, cp = Math.cos(c.pitch);
      const eye = [c.tx + c.dist * cp * Math.sin(c.yaw), c.ty + c.dist * Math.sin(c.pitch), c.tz + c.dist * cp * Math.cos(c.yaw)];
      const proj = mat4Perspective(0.66, canvas.width / canvas.height, 0.08, 30);
      const view = mat4LookAt(eye, [c.tx, c.ty, c.tz]);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      if (forPick) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pickFbo);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      } else {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        const isLight = document.documentElement.classList.contains('light');
        gl.clearColor(isLight ? 0.94 : 0.039, isLight ? 0.96 : 0.055, isLight ? 0.98 : 0.078, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      }

      gl.uniformMatrix4fv(loc.uProj, false, proj);
      gl.uniformMatrix4fv(loc.uView, false, view);
      gl.uniform3f(loc.uCamPos, eye[0], eye[1], eye[2]);
      gl.uniform1f(loc.uGhostOpacity, state.ghostOpacity);
      if (state.sliceAxis === 'none') gl.uniform1f(loc.uUseClip, 0);
      else {
        gl.uniform1f(loc.uUseClip, 1);
        const s = state.sliceFlip ? -1 : 1;
        const n = state.sliceAxis === 'axial' ? [0, -s, 0] : state.sliceAxis === 'coronal' ? [0, 0, -s] : [s, 0, 0];
        gl.uniform3f(loc.uClipNrm, n[0], n[1], n[2]);
        gl.uniform1f(loc.uClipConst, s * state.sliceOffset);
      }

      gl.disable(gl.BLEND); gl.uniform1f(loc.uGhost, 0); gl.uniform1f(loc.uPickMode, forPick ? 1 : 0);
      for (const m of gpuMeshes) {
        if (effectiveMode(m.structure) !== 'solid') continue;
        if (forPick) gl.uniform3f(loc.uColor, m.pickId / 255, 0, 0);
        else {
          const rgb = hexToRgb(structColor(m.structure));
          gl.uniform3f(loc.uColor, rgb[0], rgb[1], rgb[2]);
          const pinned = state.quizOpen && state.quizTargetId === m.structure.id;
          const sel = state.selectedId === m.structure.id, hov = state.hoveredId === m.structure.id;
          if (pinned) gl.uniform3f(loc.uEmissive, 0.12, 0.45, 0.38);
          else if (sel) gl.uniform3f(loc.uEmissive, 0.12, 0.28, 0.42);
          else if (hov) gl.uniform3f(loc.uEmissive, 0.10, 0.12, 0.16);
          else gl.uniform3f(loc.uEmissive, 0, 0, 0);
        }
        drawMesh(m);
      }
      if (forPick) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }

      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(loc.uGhost, 1); gl.uniform3f(loc.uEmissive, 0, 0, 0);
      for (const m of gpuMeshes) {
        if (effectiveMode(m.structure) !== 'ghost') continue;
        const rgb = hexToRgb(structColor(m.structure));
        gl.uniform3f(loc.uColor, rgb[0], rgb[1], rgb[2]);
        drawMesh(m);
      }
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    function pickAt(clientX, clientY) {
      if (gpuMeshes.length === 0) return null;
      render(true);
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / Math.max(1, rect.width);
      const x = Math.floor((clientX - rect.left) * dpr);
      const y = Math.floor((rect.height - (clientY - rect.top)) * dpr);
      const px = new Uint8Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pickFbo);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const hit = gpuMeshes.find((m) => m.pickId === px[0]);
      return hit ? hit.structure.id : null;
    }

    let rafId = null;
    function requestFrame() {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const c = state.cam;
        const dy = c.gYaw - c.yaw, dp = c.gPitch - c.pitch, dd = c.gDist - c.dist;
        const dtx = c.gTx - c.tx, dty = c.gTy - c.ty, dtz = c.gTz - c.tz;
        c.yaw += dy * 0.16; c.pitch += dp * 0.16; c.dist += dd * 0.16;
        c.tx += dtx * 0.16; c.ty += dty * 0.16; c.tz += dtz * 0.16;
        render(false);
        if (Math.abs(dy) + Math.abs(dp) + Math.abs(dd) + Math.abs(dtx) + Math.abs(dty) + Math.abs(dtz) > 0.002) requestFrame();
      });
    }

    async function decodeEmbeddedMeshes() {
      const binStr = atob(MESH_GZ_B64);
      const gzBytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) gzBytes[i] = binStr.charCodeAt(i);
      const stream = new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      const bytes = new Uint8Array(buf);

      let offset = 0;
      const loaded = [];
      for (let mIdx = 0; mIdx < MESH_META.length; mIdx++) {
        const { id, vCount, iCount } = MESH_META[mIdx];
        const posLen = vCount * 3;
        const qPos = new Int16Array(buf.slice(offset, offset + posLen * 2)); offset += posLen * 2;
        const qNrm = new Int8Array(buf.slice(offset, offset + posLen)); offset += posLen;
        const qAO = new Uint8Array(buf.slice(offset, offset + vCount)); offset += vCount;
        const qIdx = new Uint16Array(buf.slice(offset, offset + iCount * 2)); offset += iCount * 2;

        const structure = BY_ID[id];
        if (!structure) continue;

        const pos = new Float32Array(posLen);
        const nrm = new Float32Array(posLen);
        const ao = new Float32Array(vCount);
        for (let i = 0; i < posLen; i++) { pos[i] = qPos[i] / 4000; nrm[i] = qNrm[i] / 127; }
        for (let i = 0; i < vCount; i++) ao[i] = qAO[i] / 255;

        const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
        const nbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, nbo); gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
        const abo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, abo); gl.bufferData(gl.ARRAY_BUFFER, ao, gl.STATIC_DRAW);
        const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, qIdx, gl.STATIC_DRAW);
        loaded.push({ structure, pickId: loaded.length + 1, vbo, nbo, abo, ibo, count: iCount });
      }
      gpuMeshes = loaded;
      document.getElementById('loadingBanner').classList.add('hidden');
      requestFrame();
    }

    // Pointer / Touch Controls
    let dragging = false, moved = false, lastX = 0, lastY = 0, lastPinch = 0;
    const ptrs = new Map();
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY; }
      else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; lastPinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastPinch > 0) { state.cam.gDist = Math.max(0.85, Math.min(4.8, state.cam.gDist * (lastPinch / Math.max(10, d)))); requestFrame(); }
        lastPinch = d; moved = true; return;
      }
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        state.cam.gYaw -= dx * 0.008;
        state.cam.gPitch = Math.max(-1.42, Math.min(1.42, state.cam.gPitch + dy * 0.008));
        lastX = e.clientX; lastY = e.clientY; requestFrame();
      } else {
        const hitId = pickAt(e.clientX, e.clientY);
        if (hitId !== state.hoveredId) {
          state.hoveredId = hitId;
          const hud = document.getElementById('hoverHud');
          if (hitId) { const s = BY_ID[hitId]; hud.textContent = \`\${s.name} · \${s.layer}\`; hud.classList.remove('hidden'); canvas.style.cursor = 'pointer'; }
          else { hud.classList.add('hidden'); canvas.style.cursor = 'grab'; }
          requestFrame();
        }
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      ptrs.delete(e.pointerId);
      if (dragging && !moved && ptrs.size === 0) {
        const hitId = pickAt(e.clientX, e.clientY);
        state.selectedId = hitId; state.quizOpen = false;
        renderUI(); requestFrame();
      }
      if (ptrs.size === 0) dragging = false;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      state.cam.gDist = Math.max(0.85, Math.min(4.8, state.cam.gDist + e.deltaY * 0.0018));
      requestFrame();
    }, { passive: false });

    // Swipeable mobile bottom sheet
    const sheetAside = document.getElementById('sheetAside'), sheetGrab = document.getElementById('sheetGrab');
    let grabY = null;
    sheetGrab.addEventListener('pointerdown', (e) => { grabY = e.clientY; sheetGrab.setPointerCapture(e.pointerId); });
    sheetGrab.addEventListener('pointerup', (e) => {
      if (grabY === null) return;
      const dy = e.clientY - grabY; grabY = null;
      const cur = sheetAside.dataset.detent || 'half';
      if (dy < -30) sheetAside.dataset.detent = cur === 'peek' ? 'half' : 'full';
      else if (dy > 30) sheetAside.dataset.detent = cur === 'full' ? 'half' : 'peek';
      else sheetAside.dataset.detent = cur === 'full' ? 'half' : 'full';
    });

    // UI Logic
    const NEXT_MODE = { solid: 'ghost', ghost: 'hidden', hidden: 'solid' };
    const NEXT_SHADE = { atlas: 'tissue', tissue: 'colorblind', colorblind: 'atlas' };

    function saveSnap() {
      if (!state.restoreSnap) state.restoreSnap = { layers: { ...state.layers }, systems: { ...state.systems }, hemi: { ...state.hemi }, isolatedId: state.isolatedId };
    }

    function revealStructure(id) {
      const s = BY_ID[id]; if (!s) return;
      saveSnap();
      if (s.layer !== 'cortical' && state.layers.cortical === 'solid') state.layers.cortical = 'ghost';
      state.layers[s.layer] = 'solid'; state.systems[s.system] = true;
      if (s.hemi === 'left') state.hemi.left = true;
      if (s.hemi === 'right') state.hemi.right = true;
      state.isolatedId = null; state.selectedId = id; state.quizOpen = false;
      focusPose(s.camPos, s.target);
      renderUI(); requestFrame();
    }

    function searchClinical(raw) {
      const q = raw.trim().toLowerCase(); if (!q) return [];
      const out = [];
      for (const s of STRUCTURES) {
        const nl = s.name.toLowerCase();
        let score = 0, reason = '';
        if (nl === q) score = 120;
        else if (nl.startsWith(q)) score = 100;
        else if (nl.includes(q)) score = 82;
        else {
          const syn = s.synonyms.find((x) => x.toLowerCase().includes(q));
          if (syn) { score = 72; reason = syn; }
          else if (s.clinical.toLowerCase().includes(q)) { score = 52; reason = 'Clinical syndrome match'; }
          else if (s.blood.toLowerCase().includes(q)) { score = 44; reason = 'Vascular supply match'; }
        }
        if (score > 0) out.push({ s, score, reason });
      }
      return out.sort((a, b) => b.score - a.score).slice(0, 8);
    }

    function renderUI() {
      document.querySelectorAll('.layer-btn').forEach((btn) => {
        const l = btn.dataset.layer, m = state.layers[l];
        btn.querySelector('.layer-badge').textContent = m;
        btn.style.opacity = m === 'hidden' ? '0.5' : '1';
      });
      document.getElementById('restoreBtn').classList.toggle('hidden', !state.restoreSnap);
      document.getElementById('shadingBtn').textContent = state.shading === 'tissue' ? 'Tissue' : state.shading === 'colorblind' ? 'Color-Safe' : 'Atlas';
      document.getElementById('hemiLBtn').textContent = \`Left \${state.hemi.left ? 'On' : 'Off'}\`;
      document.getElementById('hemiRBtn').textContent = \`Right \${state.hemi.right ? 'On' : 'Off'}\`;
      document.getElementById('sliceBtn').textContent = state.sliceAxis === 'none' ? 'Slice' : state.sliceAxis;
      document.getElementById('ghostReadout').textContent = \`\${Math.round(state.ghostOpacity * 100)}%\`;

      const sysWrap = document.getElementById('systemButtons');
      sysWrap.innerHTML = SYSTEM_OVERLAYS.map((sys) => {
        const on = state.systems[sys.id];
        return \`<button data-sys="\${sys.id}" class="px-2.5 py-1.5 rounded-lg text-left border \${on ? 'border-[var(--primary)]' : 'border-[var(--border)]'} bg-[var(--background)]">
          <div class="font-semibold \${on ? 'text-[var(--primary)]' : ''}">\${sys.label}</div>
          <div class="text-[10.5px] text-[var(--muted-foreground)]">\${sys.note}</div>
        </button>\`;
      }).join('');
      sysWrap.querySelectorAll('button').forEach((b) => {
        b.onclick = () => {
          const id = b.dataset.sys;
          state.systems[id] = !state.systems[id];
          if (state.systems[id] && state.layers.deep === 'hidden' && ['white_matter','vasculature','ventricles','limbic','basal_ganglia','diencephalon','thalamic_nuclei'].includes(id)) state.layers.deep = 'solid';
          renderUI(); requestFrame();
        };
      });

      const axisWrap = document.getElementById('sliceAxisBtns');
      axisWrap.innerHTML = ['none', 'axial', 'coronal', 'sagittal'].map((ax) => \`<button data-ax="\${ax}" class="px-2.5 py-1 rounded-md border \${state.sliceAxis === ax ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'} bg-[var(--background)] capitalize">\${ax === 'none' ? 'Off' : ax}</button>\`).join('');
      axisWrap.querySelectorAll('button').forEach((b) => {
        b.onclick = () => { state.sliceAxis = b.dataset.ax; state.sliceOffset = 0; document.getElementById('sliceSlider').value = 0; renderUI(); requestFrame(); };
      });
      document.getElementById('sliceSliderWrap').classList.toggle('hidden', state.sliceAxis === 'none');
      document.getElementById('sliceReadout').textContent = formatMni(state.sliceAxis, state.sliceOffset);
      if (state.sliceAxis !== 'none') {
        const axIdx = state.sliceAxis === 'sagittal' ? 0 : state.sliceAxis === 'axial' ? 1 : 2;
        const scenePos = state.sliceAxis === 'sagittal' ? -state.sliceOffset : state.sliceOffset;
        const near = STRUCTURES.filter((s) => state.layers[s.layer] !== 'hidden' && state.systems[s.system])
          .map((s) => ({ s, d: Math.abs(s.target[axIdx] - scenePos) }))
          .filter((x) => x.d <= 0.095).sort((a, b) => a.d - b.d).slice(0, 7);
        const hitsEl = document.getElementById('sliceHits');
        hitsEl.innerHTML = near.map(({ s }) => \`<button data-pick="\${s.id}" class="px-2 py-0.5 rounded text-[11px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]">\${s.name}</button>\`).join('');
        hitsEl.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => revealStructure(b.dataset.pick); });
      }

      const viewsWrap = document.getElementById('curatedViewsList');
      viewsWrap.innerHTML = CURATED_VIEWS.map((v) => \`<button data-view="\${v.id}" class="w-full px-2.5 py-2 rounded-lg text-left border border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)]">
        <div class="font-semibold">\${v.name}</div>
        <div class="text-[11px] text-[var(--muted-foreground)]">\${v.description}</div>
      </button>\`).join('');
      viewsWrap.querySelectorAll('[data-view]').forEach((b) => {
        b.onclick = () => {
          const v = CURATED_VIEWS.find((x) => x.id === b.dataset.view); if (!v) return;
          saveSnap();
          state.layers = { ...v.layers }; state.systems = { ...v.systems }; state.hemi = { ...v.hemispheres };
          state.sliceAxis = v.sliceAxis; state.sliceOffset = v.sliceOffset; state.sliceFlip = v.sliceFlip;
          state.isolatedId = null; state.selectedId = v.selectedId; state.quizOpen = false;
          focusPose(v.camera.position, v.camera.target);
          document.getElementById('viewsPopover').classList.add('hidden');
          renderUI(); requestFrame();
        };
      });

      const panel = document.getElementById('inspectorContainer');
      if (state.quizOpen) {
        const t = BY_ID[state.quizTargetId];
        panel.innerHTML = \`
          <div class="flex items-center justify-between pb-2 border-b border-[var(--border)]">
            <span class="font-semibold text-sm">3D Flashcards (179 Structures)</span>
            <button id="exitQuizBtn" class="px-2 py-0.5 rounded border border-[var(--border)]">Close</button>
          </div>
          \${!state.quizFlipped ? \`
            <p class="text-[var(--muted-foreground)] leading-relaxed">Identify the highlighted real 3D structure, its arterial supply, and classic clinical lesion syndrome.</p>
            <button id="flipCardBtn" class="w-full h-9 rounded-lg font-semibold bg-[var(--primary)] text-[var(--primary-foreground)]">Flip Card</button>
          \` : \`
            <div class="space-y-2">
              <div class="text-base font-semibold">\${t.name}</div>
              <p><span class="text-[var(--muted-foreground)]">Function:</span> \${t.fn}</p>
              <p><span class="text-[var(--muted-foreground)]">Blood supply:</span> \${t.blood}</p>
              <p><span class="text-[var(--muted-foreground)]">Clinical:</span> \${t.clinical}</p>
              <div class="grid grid-cols-4 gap-1.5 pt-2">
                <button data-next="1" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-medium">Again<div class="text-[10px] text-[var(--muted-foreground)]">&lt;15m</div></button>
                <button data-next="2" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-medium">Hard<div class="text-[10px] text-[var(--muted-foreground)]">1d</div></button>
                <button data-next="3" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-medium">Good<div class="text-[10px] text-[var(--muted-foreground)]">3d</div></button>
                <button data-next="4" class="py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] font-medium">Easy<div class="text-[10px] text-[var(--muted-foreground)]">6d</div></button>
              </div>
            </div>
          \`}
        \`;
        panel.querySelector('#exitQuizBtn').onclick = () => { state.quizOpen = false; renderUI(); requestFrame(); };
        const flip = panel.querySelector('#flipCardBtn');
        if (flip) flip.onclick = () => { state.quizFlipped = true; renderUI(); };
        panel.querySelectorAll('[data-next]').forEach((b) => {
          b.onclick = () => {
            const idx = (STRUCTURES.findIndex((s) => s.id === state.quizTargetId) + 7) % STRUCTURES.length;
            startFlashcard(STRUCTURES[idx].id);
          };
        });
        return;
      }

      if (state.selectedId && BY_ID[state.selectedId]) {
        const s = BY_ID[state.selectedId];
        const circuits = NEURAL_PATHWAYS.filter((p) => p.nodes.includes(s.id));
        panel.innerHTML = \`
          <div class="flex items-start justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div>
              <div class="flex items-center flex-wrap gap-1.5 text-[11px] text-[var(--muted-foreground)]">
                <span class="w-2.5 h-2.5 rounded-full inline-block" style="background:\${s.color}"></span>
                <span class="capitalize">\${s.layer}</span> / <span>\${SYSTEM_LABELS[s.system]}</span>
                <code class="font-mono px-1 rounded bg-[var(--background)]">\${s.fma}</code>
              </div>
              <h2 class="text-base font-semibold mt-0.5">\${s.name}</h2>
              <p class="text-[11px] text-[var(--muted-foreground)] mt-0.5">\${s.synonyms.join(' · ')}</p>
            </div>
            <button id="clearSelBtn" class="px-2 py-0.5 rounded border border-[var(--border)]">✕</button>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            <button id="focusSelBtn" class="h-8 rounded-lg border border-[var(--border)] bg-[var(--background)] font-medium">Focus</button>
            <button id="isoSelBtn" class="h-8 rounded-lg border \${state.isolatedId === s.id ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'} bg-[var(--background)] font-medium">\${state.isolatedId === s.id ? 'Un-isolate' : 'Isolate'}</button>
            <button id="cardSelBtn" class="h-8 rounded-lg border border-[var(--primary)] text-[var(--primary)] bg-[var(--background)] font-medium">Card</button>
          </div>
          <p class="leading-relaxed">\${s.summary}</p>
          <div class="pt-2 border-t border-[var(--border)]"><div class="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)] font-semibold mb-1">Primary Function</div><p class="leading-relaxed">\${s.fn}</p></div>
          <div class="pt-2 border-t border-[var(--border)]"><div class="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)] font-semibold mb-1">Blood Supply</div><p class="leading-relaxed">\${s.blood}</p></div>
          <div class="pt-2 border-t border-[var(--border)]"><div class="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)] font-semibold mb-1">Key Pathways</div><p class="leading-relaxed">\${s.pathways}</p></div>
          \${circuits.length ? \`<div class="pt-2 border-t border-[var(--border)] space-y-2"><div class="text-[11px] uppercase tracking-wide text-[var(--muted-foreground)] font-semibold">Interactive Neural Circuits</div>\${circuits.map((c) => \`<div class="p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] space-y-1.5"><div class="font-semibold text-[11px]">\${c.name}</div><div class="flex flex-wrap items-center gap-1">\${c.nodes.map((nid, i) => { const ns = BY_ID[nid]; return ns ? \`<button data-pick="\${nid}" class="px-1.5 py-0.5 rounded text-[11px] border \${nid === s.id ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)]'}">\${ns.name.replace(/ \\(Left\\)| \\(Right\\)/g, '')}</button>\${i < c.nodes.length - 1 ? '<span class="opacity-50">→</span>' : ''}\` : ''; }).join('')}</div></div>\`).join('')}</div>\` : ''}
          <div class="p-2.5 rounded-lg border border-[var(--primary)]/40 bg-[var(--background)]"><div class="text-[11px] uppercase tracking-wide text-[var(--primary)] font-semibold mb-1">High-Yield Clinical Correlates</div><p class="leading-relaxed">\${s.clinical}</p></div>
        \`;
        panel.querySelector('#clearSelBtn').onclick = () => { state.selectedId = null; renderUI(); requestFrame(); };
        panel.querySelector('#focusSelBtn').onclick = () => { focusPose(s.camPos, s.target); requestFrame(); };
        panel.querySelector('#isoSelBtn').onclick = () => { saveSnap(); state.isolatedId = state.isolatedId === s.id ? null : s.id; renderUI(); requestFrame(); };
        panel.querySelector('#cardSelBtn').onclick = () => startFlashcard(s.id);
        panel.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => revealStructure(b.dataset.pick); });
      } else {
        const layerItems = STRUCTURES.filter((s) => s.layer === state.browseLayer);
        const availSystems = [...new Set(layerItems.map((s) => s.system))];
        const shown = state.browseSystem === 'all' ? layerItems : layerItems.filter((s) => s.system === state.browseSystem);
        panel.innerHTML = \`
          <div>
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold">Anatomical Index</h2>
              <span class="font-mono text-[11px] px-2 py-0.5 rounded-full bg-[var(--background)] text-[var(--muted-foreground)]">\${shown.length} shown</span>
            </div>
            <p class="text-[var(--muted-foreground)] mt-0.5">138 atlas or template shapes + 41 schematic shapes. Tap any structure or open Views.</p>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            \${['cortical', 'midbrain', 'deep'].map((l) => \`<button data-blayer="\${l}" class="h-8 rounded-lg capitalize font-medium border \${state.browseLayer === l ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--muted-foreground)]'} bg-[var(--background)]">\${l}</button>\`).join('')}
          </div>
          \${availSystems.length > 1 ? \`<div class="flex flex-wrap gap-1 pt-1"><button data-bsys="all" class="px-2 py-0.5 rounded text-[11px] border \${state.browseSystem === 'all' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--muted-foreground)]'} bg-[var(--background)]">All</button>\${availSystems.map((sys) => \`<button data-bsys="\${sys}" class="px-2 py-0.5 rounded text-[11px] border \${state.browseSystem === sys ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--muted-foreground)]'} bg-[var(--background)]">\${SYSTEM_LABELS[sys]}</button>\`).join('')}</div>\` : ''}
          <div class="space-y-1 pt-1">
            \${shown.map((s) => \`<button data-pick="\${s.id}" class="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left hover:bg-[var(--background)] border border-transparent hover:border-[var(--border)]"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:\${s.color}"></span><span class="flex-1 min-w-0"><div class="font-medium truncate">\${s.name}</div><div class="text-[11px] text-[var(--muted-foreground)]">\${SYSTEM_LABELS[s.system]}</div></span></button>\`).join('')}
          </div>
        \`;
        panel.querySelectorAll('[data-blayer]').forEach((b) => { b.onclick = () => { state.browseLayer = b.dataset.blayer; state.browseSystem = 'all'; renderUI(); }; });
        panel.querySelectorAll('[data-bsys]').forEach((b) => { b.onclick = () => { state.browseSystem = b.dataset.bsys; renderUI(); }; });
        panel.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => revealStructure(b.dataset.pick); });
      }
    }

    function startFlashcard(id) {
      saveSnap();
      const s = BY_ID[id];
      if (s.layer !== 'cortical' && state.layers.cortical === 'solid') state.layers.cortical = 'ghost';
      state.layers[s.layer] = 'solid'; state.systems[s.system] = true;
      state.quizOpen = true; state.quizFlipped = false; state.quizTargetId = id; state.selectedId = null;
      focusPose(s.camPos, s.target);
      renderUI(); requestFrame();
    }

    document.querySelectorAll('.layer-btn').forEach((btn) => {
      btn.onclick = () => { state.layers[btn.dataset.layer] = NEXT_MODE[state.layers[btn.dataset.layer]]; state.isolatedId = null; renderUI(); requestFrame(); };
    });
    document.getElementById('shadingBtn').onclick = () => { state.shading = NEXT_SHADE[state.shading]; renderUI(); requestFrame(); };
    document.getElementById('quizToggleBtn').onclick = () => { if (state.quizOpen) { state.quizOpen = false; renderUI(); requestFrame(); } else { startFlashcard(state.selectedId || 'L_deep_hippocampus'); } };
    document.getElementById('restoreBtn').onclick = () => {
      if (!state.restoreSnap) return;
      state.layers = state.restoreSnap.layers; state.systems = state.restoreSnap.systems; state.hemi = state.restoreSnap.hemi; state.isolatedId = state.restoreSnap.isolatedId;
      state.restoreSnap = null;
      state.cam.gYaw = 0.74; state.cam.gPitch = 0.28; state.cam.gDist = 3.15; state.cam.gTx = 0; state.cam.gTy = -0.06; state.cam.gTz = 0;
      renderUI(); requestFrame();
    };
    const popIds = ['systemsPopover', 'slicePopover', 'viewsPopover'];
    function togglePop(id) { popIds.forEach((p) => { const el = document.getElementById(p); el.classList.toggle('hidden', p !== id ? true : !el.classList.contains('hidden')); }); }
    document.getElementById('systemsBtn').onclick = () => togglePop('systemsPopover');
    document.getElementById('sliceBtn').onclick = () => togglePop('slicePopover');
    document.getElementById('viewsBtn').onclick = () => togglePop('viewsPopover');
    document.getElementById('closeSystemsBtn').onclick = () => document.getElementById('systemsPopover').classList.add('hidden');
    document.getElementById('closeSliceBtn').onclick = () => document.getElementById('slicePopover').classList.add('hidden');
    document.getElementById('closeViewsBtn').onclick = () => document.getElementById('viewsPopover').classList.add('hidden');
    document.getElementById('hemiLBtn').onclick = () => { state.hemi.left = !state.hemi.left; renderUI(); requestFrame(); };
    document.getElementById('hemiRBtn').onclick = () => { state.hemi.right = !state.hemi.right; renderUI(); requestFrame(); };
    document.getElementById('ghostSlider').oninput = (e) => { state.ghostOpacity = parseFloat(e.target.value); document.getElementById('ghostReadout').textContent = \`\${Math.round(state.ghostOpacity * 100)}%\`; requestFrame(); };
    document.getElementById('sliceSlider').oninput = (e) => { state.sliceOffset = parseFloat(e.target.value); renderUI(); requestFrame(); };
    document.getElementById('sliceFlipBtn').onclick = () => { state.sliceFlip = !state.sliceFlip; requestFrame(); };

    const ORIENTS = { A: [0, 0.05], P: [Math.PI, 0.05], S: [0, 1.32], I: [0, -1.32], L: [Math.PI / 2, 0.05], R: [-Math.PI / 2, 0.05] };
    document.querySelectorAll('[data-orient]').forEach((b) => {
      b.onclick = () => { const [y, p] = ORIENTS[b.dataset.orient]; state.cam.gYaw = y; state.cam.gPitch = p; state.cam.gDist = 2.85; state.cam.gTx = 0; state.cam.gTy = -0.05; state.cam.gTz = 0; requestFrame(); };
    });
    document.getElementById('resetCamBtn').onclick = () => {
      state.layers = { cortical: 'solid', midbrain: 'solid', deep: 'solid' }; state.hemi = { left: true, right: true };
      state.isolatedId = null; state.sliceAxis = 'none'; state.restoreSnap = null;
      state.cam.gYaw = 0.74; state.cam.gPitch = 0.28; state.cam.gDist = 3.15; state.cam.gTx = 0; state.cam.gTy = -0.06; state.cam.gTz = 0;
      renderUI(); requestFrame();
    };

    const searchInput = document.getElementById('searchInput'), searchDropdown = document.getElementById('searchDropdown');
    searchInput.addEventListener('input', () => {
      const hits = searchClinical(searchInput.value);
      if (!searchInput.value.trim()) { searchDropdown.classList.add('hidden'); return; }
      searchDropdown.innerHTML = hits.length
        ? hits.map(({ s, reason }) => \`<button data-hit="\${s.id}" class="w-full flex items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[var(--background)] border-b border-[var(--border)] last:border-b-0"><span class="w-2.5 h-2.5 rounded-full shrink-0" style="background:\${s.color}"></span><span class="min-w-0 flex-1"><div class="font-medium truncate">\${s.name}</div><div class="text-[11px] text-[var(--muted-foreground)]">\${s.layer} · \${SYSTEM_LABELS[s.system]}\${reason ? ' · ' + reason : ''}</div></span></button>\`).join('')
        : '<div class="px-3 py-2 text-xs text-[var(--muted-foreground)]">No matching structures or syndromes found.</div>';
      searchDropdown.classList.remove('hidden');
      searchDropdown.querySelectorAll('[data-hit]').forEach((b) => {
        b.onmousedown = (e) => { e.preventDefault(); revealStructure(b.dataset.hit); searchInput.value = ''; searchDropdown.classList.add('hidden'); };
      });
    });
    searchInput.addEventListener('blur', () => setTimeout(() => searchDropdown.classList.add('hidden'), 150));

    window.addEventListener('keydown', (e) => {
      if (document.activeElement === searchInput) return;
      if (e.key === '/') { e.preventDefault(); searchInput.focus(); }
      else if (e.key === '1') { state.layers.cortical = NEXT_MODE[state.layers.cortical]; renderUI(); requestFrame(); }
      else if (e.key === '2') { state.layers.midbrain = NEXT_MODE[state.layers.midbrain]; renderUI(); requestFrame(); }
      else if (e.key === '3') { state.layers.deep = NEXT_MODE[state.layers.deep]; renderUI(); requestFrame(); }
      else if (e.key === 't' || e.key === 'T') { state.shading = NEXT_SHADE[state.shading]; renderUI(); requestFrame(); }
      else if (e.key === 'r' || e.key === 'R') { document.getElementById('resetCamBtn').click(); }
    });
    window.addEventListener('resize', () => requestFrame());
    window.addEventListener('themechange', () => requestFrame());

    renderUI();
    decodeEmbeddedMeshes();
  </script>
</body>
</html>
`;

  fs.mkdirSync(path.dirname(OUT_HTML), { recursive: true });
  fs.writeFileSync(OUT_HTML, html, 'utf8');
  console.log(
    `Built self-contained preview (179 structures): ${OUT_HTML}\n` +
      `  • ${packed.meta.length} meshes | ${packed.totalTris} triangles | ${(
        Buffer.byteLength(html, 'utf8') / 1024
      ).toFixed(1)} KB total HTML`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
