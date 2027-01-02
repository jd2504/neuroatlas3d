"""Builds the 40,962-vertex cortical surfaces in sources/derived/cortex_41k.json.gz.

    pip install numpy scipy nibabel
    git clone --depth 1 https://github.com/MICA-MNI/ENIGMA
    python assets-pipeline/derive_fine_cortex.py ENIGMA

Inputs
  ENIGMA fsa_{lh,rh}.gii, fsa_sphere_{lh,rh}.gii   fsaverage white surface and sphere, 163,842 vertices (BSD-3-Clause)
  sources/{pial,white}_{left,right}.gii.gz         fsaverage5, 10,242 vertices (nilearn, BSD-3-Clause)

Every fsaverage5 vertex stays exactly where nilearn publishes it. The vertices added between them
take their curvature from the full-resolution white surface: each sits at the middle of its two
coarse parents, plus the amount by which the fine white surface bulges away from that middle.
(FreeSurfer's icosahedral levels are nested, so the same vertex number is the same place.) The pial
surface gets the white surface's bulge because no openly licensed pial surface exists at this density.

Building the pial surface from the fine white surface plus thickness instead looks as good but sits
too far in: 94% of it within 2 mm of the MNI152 brain edge, against 99% for fsaverage5.

Do not use ENIGMA's fsa6_{lh,rh}.gii: despite the name, its metadata shows a neonatal template.
"""
import base64, gzip, hashlib, json, sys
from pathlib import Path
import nibabel as nib
import numpy as np
from scipy.spatial import cKDTree

COARSE, FINE, STEP_MM = 10242, 40962, 0.005
SRC = Path(__file__).parent / 'sources'
ENIGMA = Path(sys.argv[1]) / 'enigmatoolbox/datasets/surfaces'

def load(path):
    return [np.asarray(a.data) for a in nib.load(str(path)).darrays]

def subdivide(faces, sphere):
    """Faces one icosahedral level finer, and the two coarse parents of every fine vertex."""
    unit = sphere / np.linalg.norm(sphere, axis=1, keepdims=True)
    edges = np.sort(np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), axis=1)
    edges, where = np.unique(edges, axis=0, return_inverse=True)
    mid = unit[edges].sum(axis=1)
    mid /= np.linalg.norm(mid, axis=1, keepdims=True)
    gap, vertex = cKDTree(unit[COARSE:FINE]).query(mid)
    vertex += COARSE
    assert gap.max() < 1e-3 and len(set(vertex)) == len(edges) == FINE - COARSE, 'surfaces are not nested'
    ab, bc, ca = vertex[where.ravel()].reshape(3, -1)
    a, b, c = faces.T
    fine = np.vstack([np.c_[a, ab, ca], np.c_[ab, b, bc], np.c_[ca, bc, c], np.c_[ab, bc, ca]])
    parents = np.tile(np.arange(FINE)[:, None], 2)
    parents[vertex] = edges
    return fine, parents

def b64(a):
    return base64.b64encode(a.tobytes()).decode()

out = {'stepMm': STEP_MM, 'coarseVertices': COARSE, 'sourceSha256': {}}
faces_seen = None
for hemi, side in (('lh', 'left'), ('rh', 'right')):
    for name in (f'fsa_{hemi}.gii', f'fsa_sphere_{hemi}.gii'):
        out['sourceSha256'][name] = hashlib.sha256((ENIGMA / name).read_bytes()).hexdigest()
    pial5, faces5 = load(SRC / f'pial_{side}.gii.gz')
    white5 = load(SRC / f'white_{side}.gii.gz')[0]
    white = load(ENIGMA / f'fsa_{hemi}.gii')[0][:FINE]
    faces, parents = subdivide(faces5, load(ENIGMA / f'fsa_sphere_{hemi}.gii')[0])
    assert faces_seen is None or (faces == faces_seen).all()
    faces_seen = faces
    bulge = white - white[parents].mean(axis=1)  # zero for coarse vertices, which are their own parents
    pial, white = pial5[parents].mean(axis=1) + bulge, white5[parents].mean(axis=1) + bulge
    for kind, p in (('pial', pial), ('white', white)):
        out[f'{kind}_{side}'] = b64(np.round(p / STEP_MM).astype('<i2'))
    parents_out = parents[COARSE:].astype('<u2')
    assert side == 'left' or b64(parents_out) == out['parents']
    out['parents'] = b64(parents_out)
out['faces'] = b64(faces_seen.astype('<u2'))

target = SRC / 'derived' / 'cortex_41k.json.gz'
target.write_bytes(gzip.compress(json.dumps(out).encode(), 9, mtime=0))
print(target, round(target.stat().st_size / 1024), 'KiB')
