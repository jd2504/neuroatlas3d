import fs from 'node:fs';
import zlib from 'node:zlib';

export interface GiftiSurface {
  positions: Float32Array; // [x0, y0, z0, ...] in MNI mm (X=R, Y=A, Z=S)
  indices: Int32Array; // triangle vertex indices
}

interface GiftiDataArray {
  intent: string;
  dataType: string;
  encoding: string;
  dims: number[];
  data: Float32Array | Int32Array;
}

/**
 * Lightweight zero-dependency GIFTI (.gii / .gii.gz) parser for Base64 & GZipBase64Binary DataArrays.
 */
export function parseGiftiFile(filePath: string): GiftiDataArray[] {
  let buf = fs.readFileSync(filePath);
  if (filePath.endsWith('.gz')) {
    buf = zlib.gunzipSync(buf);
  }
  const xml = buf.toString('utf8');
  const arrays: GiftiDataArray[] = [];
  const re = /<DataArray([^>]*)>[\s\S]*?<Data>([\s\S]*?)<\/Data>[\s\S]*?<\/DataArray>/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(xml)) !== null) {
    const attrs = match[1];
    const intent = /Intent="([^"]+)"/.exec(attrs)?.[1] ?? '';
    const dataType = /DataType="([^"]+)"/.exec(attrs)?.[1] ?? '';
    const encoding = /Encoding="([^"]+)"/.exec(attrs)?.[1] ?? '';
    const dim0 = Number(/Dim0="([^"]+)"/.exec(attrs)?.[1] ?? 0);
    const dim1 = Number(/Dim1="([^"]+)"/.exec(attrs)?.[1] ?? 1);

    let raw = Buffer.from(match[2].trim(), 'base64');
    if (encoding === 'GZipBase64Binary') {
      raw = zlib.unzipSync(raw);
    }

    const data = dataType.includes('FLOAT32')
      ? new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
      : new Int32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);

    arrays.push({ intent, dataType, encoding, dims: [dim0, dim1], data });
  }

  return arrays;
}

export function loadGiftiSurface(filePath: string): GiftiSurface {
  const arrays = parseGiftiFile(filePath);
  const pts = arrays.find((a) => a.intent.includes('POINTSET'));
  const tris = arrays.find((a) => a.intent.includes('TRIANGLE'));
  if (!pts || !tris) {
    throw new Error(`Invalid GIFTI surface in ${filePath}: missing POINTSET or TRIANGLE`);
  }
  return {
    positions: pts.data as Float32Array,
    indices: tris.data as Int32Array,
  };
}

export function loadGiftiShape(filePath: string): Float32Array {
  const arrays = parseGiftiFile(filePath);
  const shape = arrays.find((a) => a.dataType.includes('FLOAT32'));
  if (!shape) {
    throw new Error(`Invalid GIFTI shape in ${filePath}`);
  }
  return shape.data as Float32Array;
}

/**
 * FreeSurfer's published affine from fsaverage (MNI305) to MNI152 RAS millimetres.
 * https://surfer.nmr.mgh.harvard.edu/fswiki/CoordinateSystems
 */
const MNI305_TO_MNI152 = [
  [0.9975, -0.0073, 0.0176, -0.0429],
  [0.0146, 1.0009, -0.0024, 1.5496],
  [-0.013, -0.0093, 0.9971, 1.184],
] as const;

export function mni305ToMni152(x: number, y: number, z: number): [number, number, number] {
  const row = (r: number) => {
    const m = MNI305_TO_MNI152[r];
    return m[0] * x + m[1] * y + m[2] * z + m[3];
  };
  return [row(0), row(1), row(2)];
}

/**
 * Converts MNI152 RAS millimetres (X=Right, Y=Anterior, Z=Superior) into Three.js Y-up scene
 * coordinates (1 unit = 100 mm, centered near the brain centroid). fsaverage-space surfaces must go
 * through mni305ToMni152 first, so every structure shares one coordinate space.
 *
 * Scene axes: +X = patient LEFT, +Y = Superior, +Z = Anterior (the glTF "+Z forward" convention).
 * X must be negated: swapping Y and Z alone is a reflection (determinant -1) and mirrors the brain.
 * With the negation the mapping is a pure rotation, so left/right anatomy and triangle winding survive.
 */
export function mniMmToScene(xMm: number, yMm: number, zMm: number): [number, number, number] {
  return [-xMm / 100, (zMm - 10) / 100, (yMm + 18) / 100];
}

/**
 * Standard 35-entry FreeSurfer Desikan-Killiany aparc.annot lookup order (1-indexed).
 * Index 0 is unknown/medial wall; index 4 is corpuscallosum cutout.
 */
export const DESIKAN_KILLIANY_35 = [
  'bankssts',
  'caudalanteriorcingulate',
  'caudalmiddlefrontal',
  'corpuscallosum',
  'cuneus',
  'entorhinal',
  'fusiform',
  'inferiorparietal',
  'inferiortemporal',
  'isthmuscingulate',
  'lateraloccipital',
  'lateralorbitofrontal',
  'lingual',
  'medialorbitofrontal',
  'middletemporal',
  'parahippocampal',
  'paracentral',
  'parsopercularis',
  'parsorbitalis',
  'parstriangularis',
  'pericalcarine',
  'postcentral',
  'posteriorcingulate',
  'precentral',
  'precuneus',
  'rostralanteriorcingulate',
  'rostralmiddlefrontal',
  'superiorfrontal',
  'superiorparietal',
  'superiortemporal',
  'supramarginal',
  'frontalpole',
  'temporalpole',
  'transversetemporal',
  'insula',
] as const;

export const ENIGMA_SCTX_LEFT_MAP: Record<number, string> = {
  71: 'L_deep_accumbens',
  72: 'L_deep_amygdala',
  73: 'L_deep_caudate',
  74: 'L_deep_hippocampus',
  75: 'L_deep_pallidum',
  76: 'L_deep_putamen',
  77: 'L_deep_thalamus',
  78: 'L_deep_lateral_ventricle',
};

export const ENIGMA_SCTX_RIGHT_MAP: Record<number, string> = {
  79: 'R_deep_accumbens',
  80: 'R_deep_amygdala',
  81: 'R_deep_caudate',
  82: 'R_deep_hippocampus',
  83: 'R_deep_pallidum',
  84: 'R_deep_putamen',
  85: 'R_deep_thalamus',
  86: 'R_deep_lateral_ventricle',
};
