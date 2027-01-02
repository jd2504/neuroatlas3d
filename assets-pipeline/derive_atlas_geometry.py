#!/usr/bin/env python3
"""Derives brain geometry in MNI152 (2009 nonlinear asymmetric) space from permissively licensed volumes.

Run only when a source volume or a rule below changes; the outputs are committed, so
`npm run build:assets` needs neither Python nor the volumes.

    pip install nibabel scipy scikit-image fast-simplification
    python assets-pipeline/derive_atlas_geometry.py <dir holding the source volumes>

Source volumes (https://github.com/data-others/atlas, folder human/; licences in THIRD_PARTY_LICENSES.md):
  THOMAS.nii.gz              thalamic nuclei                       CC0
  ATAG_basal_ganglia.nii.gz  red nucleus (7T, 30 subjects)         CC BY 3.0
  CerebrA.nii.gz             cerebellum, brainstem, ventricles     MNI/McGill permissive
  human_T1w / human_T2w      ICBM152 2009b 0.5 mm averages         MNI/McGill permissive

Outputs in assets-pipeline/sources/derived/:
  meshes.json.gz   closed surfaces in MNI152 mm, quantized to 0.01 mm
  fields.json.gz   signed distance (mm x 4, int8, 2 mm grid) to brain tissue and to white matter
  report.json      source hashes, volumes and centroids

Two kinds of result, listed in PROVENANCE:
  atlas     the published label, unchanged apart from surface smoothing
  template  outlined by us on the MNI template; internal divisions are planes placed on landmarks.
            These have NOT been validated by a neuroanatomist.
"""
import base64, gzip, hashlib, json, sys
from pathlib import Path

import nibabel as nib
import numpy as np
import fast_simplification
from scipy import ndimage as ndi
from skimage import measure

SRC = Path(sys.argv[1])
HERE = Path(__file__).resolve().parent
OUT = HERE / 'sources' / 'derived'
OUT.mkdir(parents=True, exist_ok=True)

# FreeSurfer's published MNI305 -> MNI152 transform (surfer.nmr.mgh.harvard.edu/fswiki/CoordinateSystems)
M305 = np.array([[0.9975, -0.0073, 0.0176, -0.0429],
                 [0.0146, 1.0009, -0.0024, 1.5496],
                 [-0.0130, -0.0093, 0.9971, 1.1840]])


def load(name):
    im = nib.load(SRC / f'{name}.nii.gz')
    return np.asarray(im.dataobj).squeeze(), im.affine


T1_FULL, AFF_FULL = load('human_T1w')
# every derived structure lies in this block, which keeps memory near 2 GB
BLOCK = tuple(slice(int((lo - o) * 2), int((hi - o) * 2)) for lo, hi, o in zip((-60, -102, -72), (60, 45, 40), AFF_FULL[:3, 3]))
AFF = AFF_FULL.copy(); AFF[:3, 3] += [b.start * 0.5 for b in BLOCK]
T1 = T1_FULL[BLOCK].astype('f4')
T2 = load('human_T2w')[0][BLOCK].astype('f4')
SHAPE = T1.shape


def axes(shape, aff):
    return [np.broadcast_to((np.arange(shape[k], dtype='f4') * aff[k, k] + aff[k, 3]).reshape([-1 if j == k else 1 for j in range(3)]), shape)
            for k in range(3)]


X, Y, Z = axes(SHAPE, AFF)


def resample(vol, aff, shape=SHAPE, to=AFF):
    """Nearest-neighbour label lookup on another axis-aligned grid."""
    out = vol
    for k in range(3):
        i = np.rint((np.arange(shape[k]) * to[k, k] + to[k, 3] - aff[k, 3]) / aff[k, k]).astype(int)
        ok = (i >= 0) & (i < vol.shape[k])
        out = np.take(out, np.clip(i, 0, vol.shape[k] - 1), axis=k)
        out = out * ok.reshape([-1 if j == k else 1 for j in range(3)])
    return out.astype('i2')


CER = resample(*load('CerebrA'))
ATAG = resample(*load('ATAG_basal_ganglia'))
THO = np.rint(load('THOMAS')[0][BLOCK]).astype('i2')
assert THO.shape == SHAPE


def largest(mask, seed=None):
    lab, n = ndi.label(mask)
    if n == 0:
        return mask
    if seed is not None:
        i = tuple(int(round((s - AFF[k, 3]) / AFF[k, k])) for k, s in enumerate(seed))
        if lab[i]:
            return lab == lab[i]
    sizes = np.bincount(lab.ravel()); sizes[0] = 0
    return lab == sizes.argmax()


def isin(vol, *k):
    return np.isin(vol, k)


masks, prov, budget = {}, {}, {}


def add(name, mask, kind, tris, note, parts=1):
    if parts == 1:
        mask = largest(mask)
    masks[name], prov[name], budget[name] = mask, {'kind': kind, 'note': note}, tris


# ---- tissue thresholds: midpoints between CSF and parenchyma measured on the template itself
wm_ref = float(np.median(T1[isin(CER, 90, 39)]))
csf_ref = float(np.median(T1[ndi.binary_erosion(isin(CER, 92, 41), iterations=3)]))
TISSUE = T1 > (wm_ref + csf_ref) / 2

# ---- thalamic nuclei (THOMAS)
for k, n in enumerate(['av', 'va', 'vla', 'vlp', 'vpl', 'pulvinar', 'lgn', 'mgn', 'cm', 'md', 'habenula', 'mtt']):
    for s, side in enumerate('LR'):
        add(f'{side}_thal_{n}', THO == 2 * k + 1 + s, 'atlas', 500, 'THOMAS thalamic atlas (Saranathan et al. 2021)')

# ---- cerebellum: CerebrA labels, with fissures from the T1 template
for side, g, w in (('L', 97, 90), ('R', 46, 39)):
    add(f'{side}_cerebellum', isin(CER, g, w) & TISSUE, 'atlas', 9000, 'CerebrA cerebellum (Manera et al. 2020)')
add('M_cerebellum_vermis', isin(CER, 101, 53, 71, 50, 2, 20) & TISSUE, 'atlas', 4000, 'CerebrA vermal lobules I-X (Manera et al. 2020)')

# ---- ventricles and optic chiasm
add('M_deep_third_ventricle', isin(CER, 80, 29), 'atlas', 1200, 'CerebrA third ventricle (Manera et al. 2020)')
add('M_cn2_optic', isin(CER, 68, 17), 'atlas', 1500, 'CerebrA optic chiasm with adjoining nerve and tract (Manera et al. 2020)')

# ---- midbrain, pons and medulla outline
region = isin(CER, 62, 11) | (isin(CER, 77, 26) & (Z < -3) & (Y < -6)) | isin(CER, 88, 37)
stem = largest(ndi.binary_dilation(region, iterations=2) & TISSUE & ~isin(CER, 97, 90, 46, 39, 101, 53, 71, 50, 2, 20, 91, 40, 69, 18, 99, 48)
               & (THO == 0) & (Z < -2) & (Z > -70), seed=(0, -25, -30))
stem = ndi.binary_opening(stem, iterations=1)
# junction planes, read from the midsagittal template and tilted with the brainstem axis
midbrain = stem & (Z >= -21 - 0.1 * (Y + 15))
medulla = stem & (Z < -49 - 0.33 * (Y + 27))
pons = stem & ~midbrain & ~medulla
# upper limit runs from the posterior commissure (y -26, z -2) down to the mammillary level (y -9, z -11)
midbrain &= (Y < -7) & (np.abs(X) < 19) & (Z < -2 - 0.53 * np.maximum(Y + 26, 0))

# aqueduct centre line, from the CSF minimum of T1 on the midline
aq_y = {}
for z in np.arange(-19, -3.9, 0.5):
    k = int(round((z - AFF[2, 3]) / AFF[2, 2])); xs = slice(int((-1 - AFF[0, 3]) * 2), int((1 - AFF[0, 3]) * 2) + 1)
    guess = np.interp(z, [-19, -12, -7, -4], [-36, -33, -30, -28])   # read from the midsagittal template
    ys = np.arange(guess - 2, guess + 2.1, 0.5); js = np.rint((ys - AFF[1, 3]) * 2).astype(int)
    prof = T1[xs][:, js, k].mean(0)
    aq_y[round(z, 1)] = float(ys[prof.argmin()])
zs = np.array(sorted(aq_y)); fit = np.polyfit(zs, [aq_y[z] for z in zs], 2)
AQ = np.polyval(fit, np.clip(Z, -19, -4))
raq = np.hypot(X, Y - AQ)

for side, sgn, lab in (('L', -1, 1), ('R', 1, 2)):
    add(f'{side}_mb_red_nucleus', ATAG == lab, 'atlas', 700, 'ATAG 7T red nucleus (Keuken et al. 2014)')

# substantia nigra and subthalamic nucleus: iron makes both dark on T2
rn = ndi.binary_dilation(isin(ATAG, 1, 2), iterations=3)
teg_ref = float(np.median(T2[midbrain & (np.abs(X) < 8) & (Y < -22) & (Y > -28) & (raq > 5)]))
for side, sgn in (('L', -1), ('R', 1)):
    ax = X * sgn
    box = (ax > 4) & (ax < 18) & (Y > -24) & (Y < -5) & ~rn
    zone = box & (Z >= -18) & (Z <= -9) & midbrain
    # stay within 3 mm of the expert 7T label: the medial crus next to it is nearly as dark on T2
    zone &= ndi.distance_transform_edt(ATAG != (3 if sgn < 0 else 4)) * 0.5 <= 3.0
    core = float(np.percentile(T2[zone], 3))
    thr = core + 0.55 * (teg_ref - core)
    add(f'{side}_mb_substantia_nigra', ndi.binary_opening(zone & (T2 < thr), iterations=1), 'template', 1100,
        'ATAG 7T core label (Keuken et al. 2014) grown up to 3 mm along the T2-dark band of the MNI152 template; upper limit set at z = -9')
stn = np.zeros(SHAPE, bool)
for sgn in (-1, 1):
    ax = X * sgn
    zone = (ax > 7.5) & (ax < 16) & (Y > -18.5) & (Y < -8) & (Z > -9) & (Z < -3.5) & ~rn
    # published centre near (12, -13, -7); keep the T2-dark voxels in an ellipsoid around it
    e = ((ax - 11.8) / 4.6) ** 2 + ((Y + 13) / 4.2) ** 2 + ((Z + 6.6) / 3.2) ** 2 < 1
    m = largest(zone & e & (T2 < float(np.percentile(T2[zone & e], 62))))
    stn |= m
add('M_deep_subthalamic', stn, 'template', 1000, 'Outlined on the T2-dark region of the MNI152 2009b template beside the ATAG core', parts=2)

nuclei = masks['L_mb_substantia_nigra'] | masks['R_mb_substantia_nigra'] | isin(ATAG, 1, 2) | stn
tectum = midbrain & (Y < AQ - 0.8) & (np.abs(X) < 9.5)
approx = 'Outline from the MNI152 template; internal boundary is a landmark plane'
for side, sgn in (('L', -1), ('R', 1)):
    ax = X * sgn
    add(f'{side}_mb_sup_colliculus', tectum & (ax > 0.4) & (Z > -9.5), 'template', 700, approx)
    add(f'{side}_mb_inf_colliculus', tectum & (ax > 0.4) & (Z <= -9.5), 'template', 700, approx)
pag = midbrain & (raq < 4.2) & (raq > 0.9) & ~tectum & TISSUE & (Z > -19) & (Z < -4)
add('M_mb_pag', pag, 'template', 900, 'Tissue within about 4 mm of the cerebral aqueduct on the MNI152 template')
crus = np.zeros(SHAPE, bool)
for side, sgn in (('L', -1), ('R', 1)):
    ax = X * sgn
    sn = masks[f'{side}_mb_substantia_nigra']; p = np.stack([ax[sn], Y[sn]], 1); c = p.mean(0)
    w, v = np.linalg.eigh(np.cov((p - c).T)); normal = v[:, 0]
    normal = normal if normal[0] > 0 else -normal            # points laterally, away from the tegmentum
    m = midbrain & ~nuclei & ((ax - c[0]) * normal[0] + (Y - c[1]) * normal[1] > 0) & (ax > 4) & (Y > -27)
    crus |= m
    add(f'{side}_mb_peduncle', m, 'template', 1400, approx)
add('M_mb_tegmentum', midbrain & ~tectum & ~pag & ~crus & ~nuclei & (raq > 0.9), 'template', 2200, approx)

# basis pontis is the bright oval on midsagittal T1; its back edge was read off every 5 mm
back = np.interp(Z, [-50, -45, -40, -35, -30, -25, -20], [-29, -33, -35, -34, -30.5, -26.5, -23])
add('M_bs_pons_ventral', pons & (Y > back), 'template', 2600, approx)
add('M_bs_pons_tegmentum', pons & (Y <= back), 'template', 1800, approx)
mid = np.zeros(SHAPE[2])
for k in range(SHAPE[2]):
    yy = Y[:, :, k][medulla[:, :, k]]
    mid[k] = np.percentile(yy, 50) if yy.size else np.nan
mid = np.interp(np.arange(len(mid)), np.flatnonzero(~np.isnan(mid)), mid[~np.isnan(mid)])
mid = ndi.gaussian_filter1d(mid, 4)
add('M_bs_medulla_pyramids', medulla & (Y > mid[None, None, :]), 'template', 1600, approx)
add('M_bs_medulla_dorsal', medulla & (Y <= mid[None, None, :]), 'template', 1600, approx)

add('M_deep_fourth_ventricle', isin(CER, 88, 37) & (Z < -14) | ((raq < 1.3) & (Z >= -19) & (Z < -4)), 'template', 1500,
    'CerebrA fourth ventricle (Manera et al. 2020) joined to an aqueduct following the T1 template')

# ---- corpus callosum: bright white matter across the midline on T1, split by position along its length
wmthr = csf_ref + 0.80 * (wm_ref - csf_ref)
cc = (T1 > wmthr) & (np.abs(X) <= 7) & (Z > 3) & (Y > -47) & (Y < 40)
cc = largest(ndi.binary_opening(cc & ~isin(CER, 91, 40, 100, 49) & (THO == 0), iterations=2), seed=(0, -5, 26))
y0, y1 = Y[cc].min(), Y[cc].max(); L = y1 - y0
cc_note = 'Outlined on T1 white matter of the MNI152 template within 7 mm of the midline; divided by length (anterior sixth-plus, middle, posterior fifth)'
add('M_wm_cc_genu', cc & (Y > y1 - L * 0.22), 'template', 1200, cc_note)
add('M_wm_cc_splenium', cc & (Y < y0 + L * 0.20), 'template', 1200, cc_note)
add('M_wm_cc_body', cc & (Y <= y1 - L * 0.22) & (Y >= y0 + L * 0.20), 'template', 1600, cc_note)

# ---- internal capsule: T1 white matter squeezed between the caudate/thalamus and the lentiform nucleus
for side, sgn, med, lat in (('L', -1, (91, 100), (72, 78)), ('R', 1, (40, 49), (21, 27))):
    d_med = ndi.distance_transform_edt(~isin(CER, *med)) * 0.5
    d_lat = ndi.distance_transform_edt(~isin(CER, *lat)) * 0.5
    ic = (T1 > csf_ref + 0.86 * (wm_ref - csf_ref)) & (d_med > 0) & (d_lat > 0) & (d_med < 7) & (d_lat < 7) & (d_med + d_lat < 11)
    ic &= (THO == 0) & (X * sgn > 8) & (Z > -5) & (Z < 20) & (Y > -30) & (Y < 24)
    add(f'{side}_wm_internal_capsule', ndi.binary_opening(ic, iterations=1), 'template', 1800,
        'MNI152 T1 white matter lying between the CerebrA caudate/thalamus and putamen/pallidum labels')

# ---- pituitary: bright on T1 in the sella
pit = (np.abs(X) < 8) & (Y > -6) & (Y < 9) & (Z > -38) & (Z < -26)
pthr = np.percentile(T1[pit], 50) + 0.45 * (T1[pit].max() - np.percentile(T1[pit], 50))
add('M_deep_pituitary', pit & (T1 > pthr), 'template', 700, 'Outlined on the sellar signal of the MNI152 T1 template')

# ---- hypothalamus: anterior part of the CerebrA ventral diencephalon beside the third ventricle
add('M_deep_hypothalamus', isin(CER, 77, 26) & TISSUE
    & (((np.abs(X) - 3.2) / 4.2) ** 2 + ((Y + 3.5) / 7) ** 2 + ((Z + 8) / 7.5) ** 2 < 1), 'template', 900,
    'Medial anterior part of the CerebrA ventral diencephalon; its lateral and posterior limits are approximate', parts=2)

if '--check' in sys.argv:      # contour sheet for eyeballing the outlines against the template
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    ext = [X.min(), X.max(), Y.min(), Y.max()]; fig, a = plt.subplots(3, 6, figsize=(36, 18)); cm = plt.cm.gist_ncar
    ks = sorted(k for k in masks if not k.startswith(('L_cereb', 'R_cereb')))
    col = {k: cm((i * 7 % len(ks)) / len(ks)) for i, k in enumerate(ks)}
    for q, z in zip(a.ravel(), (-17, -15, -13, -11, -9, -7, -5, -3, 1, 5, 9, -25, -32, -40, -52, -60)):
        k = int(round((z - AFF[2, 3]) * 2)); b = (T2 if -18 < z < -4 else T1)[:, :, k]
        w = (28, -45, 5) if z < 1 else (32, -40, 5)
        v = b[np.abs(X[:, 0, 0]) < w[0]][:, (Y[0, :, 0] > w[1]) & (Y[0, :, 0] < w[2])]
        q.imshow(b.T, origin='lower', cmap='gray', extent=ext, vmin=np.percentile(v, 1), vmax=np.percentile(v, 88))
        for n in ks:
            if masks[n][:, :, k].any(): q.contour(X[:, 0, 0], Y[0, :, 0], masks[n][:, :, k].T, [.5], colors=[col[n]], linewidths=1.6)
        q.set_xlim(-w[0], w[0]); q.set_ylim(w[1] if z > -45 else -62, w[2] if z > -45 else -12); q.set_title(f'z={z}')
    for q, x in zip(a.ravel()[16:], (0, 4)):
        k = int(round((x - AFF[0, 3]) * 2)); q.imshow(T1[k].T, origin='lower', cmap='gray', extent=[Y.min(), Y.max(), Z.min(), Z.max()])
        for n in ks:
            if masks[n][k].any(): q.contour(Y[0, :, 0], Z[0, 0, :], masks[n][k].T, [.5], colors=[col[n]], linewidths=1.6)
        q.set_title(f'x={x}')
    plt.tight_layout(); plt.savefig(sys.argv[sys.argv.index('--check') + 1], dpi=45)

# ---- surfaces
def surface(mask, tris):
    idx = np.argwhere(mask); lo = np.maximum(idx.min(0) - 5, 0); hi = np.minimum(idx.max(0) + 6, SHAPE)
    sub = np.pad(mask[tuple(slice(a, b) for a, b in zip(lo, hi))], 3).astype('f4')
    vol = mask.sum()
    sm = ndi.gaussian_filter(sub, 1.0)
    # pick the level that keeps the label's volume, so smoothing does not shrink small nuclei
    level = float(np.clip(np.sort(sm.ravel())[-int(vol)], 0.2, 0.6))
    v, f, _, _ = measure.marching_cubes(sm, level)
    if len(f) > tris:
        v, f = fast_simplification.simplify(v.astype('f4'), f.astype('i4'), target_count=tris, agg=7)
    v = (v - 3 + lo) * 0.5 + AFF[:3, 3]
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    sv = np.einsum('ij,ij->', a, np.cross(b, c)) / 6
    if sv < 0:
        f = f[:, ::-1]
    return v, f, abs(sv)


b64 = lambda a: base64.b64encode(a.tobytes()).decode()
meshes, report = {}, {}
for n, m in sorted(masks.items()):
    v, f, sv = surface(m, budget[n]); w = float(m.sum() * 0.125)
    c = [float(q[m].mean()) for q in (X, Y, Z)]
    report[n] = {**prov[n], 'labelMm3': round(w, 1), 'meshMm3': round(float(sv), 1), 'centroid': [round(q, 1) for q in c], 'triangles': len(f)}
    meshes[n] = {**prov[n], 'positions': b64(np.rint(v * 100).astype('<i2')), 'indices': b64(f.astype('<u2'))}
    print(f'{n:28s}{prov[n]["kind"]:9s}{w:9.0f} mm3 mesh {sv:9.0f}  centroid {np.round(c,1)}  tris {len(f)}')

# ---- distance fields on a 2 mm grid, used to keep schematic vessels and nerves out of tissue and tracts in white matter
AFF1 = AFF_FULL.copy(); AFF1[[0, 1, 2], [0, 1, 2]] = 1.0
F = T1_FULL[::2, ::2, ::2].astype('f4'); FS = F.shape
CER1 = resample(*load('CerebrA'), FS, AFF1)


def onto_full(mask):
    """Block mask (0.5 mm) to the whole-brain 1 mm grid."""
    big = np.zeros(T1_FULL.shape, bool); big[BLOCK] = mask
    return big[::2, ::2, ::2]


def fill_hemisphere(gii):
    g = nib.load(gii); p = g.darrays[0].data.astype('f8') @ M305[:, :3].T + M305[:, 3]
    tri = p[g.darrays[1].data]; grid = np.zeros(FS, bool); n = 14
    for a in range(n + 1):
        for b in range(n + 1 - a):
            q = (tri[:, 0] * a + tri[:, 1] * b + tri[:, 2] * (n - a - b)) / n
            i = np.rint(q - AFF1[:3, 3]).astype(int)
            grid[i[:, 0], i[:, 1], i[:, 2]] = True
    return ndi.binary_fill_holes(grid)


hemi = fill_hemisphere(HERE / 'sources/pial_left.gii.gz') | fill_hemisphere(HERE / 'sources/pial_right.gii.gz')
stem1, nuclei1 = onto_full(stem), onto_full(nuclei)
cbl = onto_full(masks['L_cerebellum'] | masks['R_cerebellum'] | masks['M_cerebellum_vermis'])
brain = (hemi & (F > (wm_ref + csf_ref) / 2)) | stem1 | cbl
gm = np.median(F[isin(CER1, 86, 35, 89, 38)])
deep = isin(CER1, 91, 40, 100, 49, 72, 21, 78, 27, 99, 48, 70, 19, 92, 41, 80, 29, 55, 4)
white = ((hemi & (F > (gm + wm_ref) / 2)) | stem1) & ~deep & ~nuclei1
fields = {'originMm': [float(q) for q in AFF1[:3, 3]], 'stepMm': 2, 'scale': 4}
for n, m in (('tissue', brain), ('white', white)):
    sd = ndi.distance_transform_edt(~m) - ndi.distance_transform_edt(m)   # positive outside
    q = np.clip(np.rint(sd[::2, ::2, ::2] * 4), -127, 127).astype('i1')
    fields[n] = b64(q); fields['dims'] = list(q.shape)
print('hemisphere fill', hemi.sum() / 1000, 'cm3; white', white.sum() / 1000, 'cm3')


def write(name, obj):
    with open(OUT / name, 'wb') as fh:
        fh.write(gzip.compress(json.dumps(obj, separators=(',', ':')).encode(), 9, mtime=0))


write('meshes.json.gz', meshes); write('fields.json.gz', fields)
hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(SRC.glob('*.nii.gz'))
          if p.stem.split('.')[0] in ('THOMAS', 'ATAG_basal_ganglia', 'CerebrA', 'human_T1w', 'human_T2w')}
(OUT / 'report.json').write_text(json.dumps({'space': 'MNI152NLin2009bAsym', 'sourceSha256': hashes, 'structures': report}, indent=2) + '\n')
