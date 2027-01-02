import fs from 'node:fs';
import path from 'node:path';
import { build as viteBuild } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../../../vite.config';

const ROOT = process.cwd();

const ALLOWED_PERMISSIVE_LICENSES = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BSD-3-Clause-Clear',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Zlib',
  'Python-2.0',
  'CC-BY-4.0',
  'CC-BY-3.0',
  'WTFPL',
  'PSF-2.0',
  'OFL-1.1',
]);

function isPermissiveSpdx(expr: string): boolean {
  if (typeof expr !== 'string' || !expr.trim()) return false;
  const tokens = expr.match(/\(|\)|\bAND\b|\bOR\b|\bWITH\b|[A-Za-z0-9.\-+]+/g);
  if (!tokens || tokens.length === 0) return false;
  if (expr.replace(/\(|\)|\bAND\b|\bOR\b|\bWITH\b|[A-Za-z0-9.\-+]+|\s+/g, '') !== '') {
    return false;
  }

  let index = 0;

  const parseOr = (): boolean => {
    let val = parseAnd();
    while (tokens[index] === 'OR') {
      index++;
      const rhs = parseAnd();
      val = val || rhs;
    }
    return val;
  };

  const parseAnd = (): boolean => {
    let val = parseFactor();
    while (tokens[index] === 'AND') {
      index++;
      const rhs = parseFactor();
      val = val && rhs;
    }
    return val;
  };

  const parseFactor = (): boolean => {
    if (tokens[index] === '(') {
      index++;
      const val = parseOr();
      if (tokens[index] !== ')') throw new Error('Unbalanced parentheses');
      index++;
      return val;
    }
    const id = tokens[index++];
    if (!id || id === ')' || id === 'AND' || id === 'OR' || id === 'WITH') {
      throw new Error(`Unexpected token: ${id}`);
    }
    if (tokens[index] === 'WITH') {
      index++;
      if (!tokens[index++]) throw new Error('Missing license exception');
    }
    return ALLOWED_PERMISSIVE_LICENSES.has(id);
  };

  try {
    const ok = parseOr();
    return index === tokens.length && ok;
  } catch {
    return false;
  }
}

function inspectPackageLicenseFile(pkgPath: string): { ok: boolean; detected: string } | null {
  const dir = path.resolve(ROOT, pkgPath);
  if (!fs.existsSync(dir)) return null;
  const candidate = fs.readdirSync(dir).find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f));
  if (!candidate) return null;
  const text = fs.readFileSync(path.join(dir, candidate), 'utf8');
  if (/GNU (General|Lesser|Affero)|Mozilla Public License|ShareAlike|CC-BY-SA/i.test(text)) {
    return { ok: false, detected: `copyleft text in ${candidate}` };
  }
  if (/Permission is hereby granted, free of charge/i.test(text) && /without restriction/i.test(text)) {
    return { ok: true, detected: `MIT (verified from ${candidate})` };
  }
  if (/Permission to use, copy, modify, and\/or distribute this software/i.test(text)) {
    return { ok: true, detected: `ISC (verified from ${candidate})` };
  }
  if (/Redistribution and use in source and binary forms/i.test(text)) {
    return { ok: true, detected: `BSD (verified from ${candidate})` };
  }
  if (/Apache License\s*,?\s*Version 2\.0/i.test(text)) {
    return { ok: true, detected: `Apache-2.0 (verified from ${candidate})` };
  }
  return { ok: false, detected: `unrecognized license text in ${candidate}` };
}

interface EmittedChunk {
  type: 'chunk';
  fileName: string;
  code: string;
  isEntry: boolean;
  imports: string[];
  dynamicImports: string[];
}

function isEmittedChunk(item: unknown): item is EmittedChunk {
  if (typeof item !== 'object' || item === null) return false;
  const candidate = item as Partial<EmittedChunk>;
  return (
    candidate.type === 'chunk' &&
    typeof candidate.fileName === 'string' &&
    typeof candidate.code === 'string' &&
    typeof candidate.isEntry === 'boolean' &&
    Array.isArray(candidate.imports) &&
    Array.isArray(candidate.dynamicImports)
  );
}

function findStaticImportCycles(chunks: EmittedChunk[]): string[][] {
  const byFile = new Map<string, string[]>(chunks.map((c) => [c.fileName, c.imports]));
  const color = new Map<string, 0 | 1 | 2>(); // 0 = unvisited, 1 = visiting, 2 = done
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (node: string) => {
    color.set(node, 1);
    stack.push(node);
    for (const next of byFile.get(node) ?? []) {
      const state = color.get(next) ?? 0;
      if (state === 1) {
        const start = stack.indexOf(next);
        cycles.push([...stack.slice(start), next]);
      } else if (state === 0 && byFile.has(next)) {
        dfs(next);
      }
    }
    stack.pop();
    color.set(node, 2);
  };

  for (const fileName of byFile.keys()) {
    if ((color.get(fileName) ?? 0) === 0) {
      dfs(fileName);
    }
  }
  return cycles;
}

describe('Git Hygiene & Standalone Preview Pipeline', () => {
  it('ignores local secrets, standalone preview HTML, and .agents/ while allowing .env.example', () => {
    const gitignore = fs.readFileSync(path.resolve(ROOT, '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/).map((line) => line.trim());

    expect(lines).toContain('.env');
    expect(lines).toContain('.env.*');
    expect(lines).toContain('!.env.example');
    expect(lines).toContain('dist/neuroatlas_3d_preview.html');
    expect(lines).toContain('.agents/');
    expect(lines.indexOf('!.env.example')).toBeGreaterThan(lines.indexOf('.env.*'));
  });

  it('sanitizes assets-pipeline/build-standalone-preview.ts to a portable output path with mkdirSync', () => {
    const previewScriptPath = path.resolve(ROOT, 'assets-pipeline/build-standalone-preview.ts');
    expect(fs.existsSync(previewScriptPath)).toBe(true);

    const src = fs.readFileSync(previewScriptPath, 'utf8');
    expect(src.length).toBeGreaterThan(500);
    expect(src).not.toMatch(/\/home\/antigravity/i);
    expect(src).not.toMatch(/\.gemini\/jetski/i);
    expect(src).toContain('dist/neuroatlas_3d_preview.html');
    expect(src).toMatch(/process\.argv\[2\]/);
    expect(src).toMatch(/fs\.mkdirSync\(\s*path\.dirname\(OUT_HTML\)\s*,\s*\{\s*recursive:\s*true\s*\}\s*\)/);
  });

  it('declares build:preview and typecheck:pipeline scripts in package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(ROOT, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };

    expect(pkg.scripts?.['build:preview']).toBe('tsx assets-pipeline/build-standalone-preview.ts');
    expect(pkg.scripts?.['typecheck:pipeline']).toBeTruthy();
    expect(pkg.scripts?.['typecheck:pipeline']).toContain('tsc');
    expect(pkg.scripts?.['typecheck:pipeline']).toContain('--noEmit');
    expect(pkg.scripts?.['typecheck:pipeline']).toContain('--strict');
    expect(pkg.scripts?.['typecheck:pipeline']).toContain('assets-pipeline/*.ts');
  });
});

describe('Vite 8 Rolldown Code-Splitting & Lazy App Shell', () => {
  it('configures Rolldown codeSplitting without raising the default 500 kB chunk warning limit', () => {
    const resolved = typeof viteConfig === 'function' ? viteConfig({ command: 'build', mode: 'production' }) : viteConfig;
    const configObj = resolved as {
      build?: {
        chunkSizeWarningLimit?: number;
        rolldownOptions?: {
          output?: {
            codeSplitting?: {
              includeDependenciesRecursively?: boolean;
              groups?: Array<{ name?: string; test?: RegExp; priority?: number }>;
            };
          };
        };
      };
    };

    const limit = configObj.build?.chunkSizeWarningLimit;
    expect(limit === undefined || limit <= 500).toBe(true);

    const codeSplitting = configObj.build?.rolldownOptions?.output?.codeSplitting;
    expect(codeSplitting).toBeDefined();
    expect(codeSplitting?.includeDependenciesRecursively).toBe(false);

    const groupNames = (codeSplitting?.groups ?? []).map((g) => g.name);
    expect(groupNames).toEqual([
      'vendor-react',
      'vendor-meshopt',
      'vendor-three-loaders',
      'vendor-three-core',
      'vendor-three-render',
      'vendor-r3f',
      'vendor-ui',
      'atlas-data',
      'vendor-misc',
    ]);
  });

  it('lazy-loads StudyOverlay and ProGateModal inside Suspense with idle prefetch in src/App.tsx', () => {
    const appSrc = fs.readFileSync(path.resolve(ROOT, 'src/App.tsx'), 'utf8');

    expect(appSrc).not.toMatch(/^import\s+.*StudyOverlay.*from\s+['"]\.\/components\/ui\/StudyOverlay['"]/m);
    expect(appSrc).not.toMatch(/^import\s+.*ProGateModal.*from\s+['"]\.\/components\/ui\/ProGateModal['"]/m);
    expect(appSrc).toMatch(/import\(['"]\.\/components\/ui\/StudyOverlay['"]\)/);
    expect(appSrc).toMatch(/import\(['"]\.\/components\/ui\/ProGateModal['"]\)/);
    expect(appSrc).toMatch(/\blazy\(/);
    expect(appSrc).toContain('<Suspense');
    expect(appSrc).toContain('requestIdleCallback');
    expect(appSrc).toContain('navigator.onLine');
  });
});

describe('In-Memory Production Bundle Graph (Chunk Sizes & Acyclicity)', () => {
  it(
    'emits well-split JS chunks (all <= 500 kB, entry < 150 kB, >= 2 lazy chunks, 0 circular static imports)',
    async () => {
      const prevNodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      let result: Awaited<ReturnType<typeof viteBuild>>;
      try {
        result = await viteBuild({
          mode: 'production',
          logLevel: 'silent',
          build: {
            write: false,
          },
        });
      } finally {
        if (prevNodeEnv === undefined) {
          delete process.env.NODE_ENV;
        } else {
          process.env.NODE_ENV = prevNodeEnv;
        }
      }

      const outputs = Array.isArray(result) ? result : [result];
      const chunks: EmittedChunk[] = [];
      for (const out of outputs) {
        if ('output' in out && Array.isArray(out.output)) {
          for (const item of out.output) {
            if (isEmittedChunk(item)) {
              chunks.push(item);
            }
          }
        }
      }

      expect(chunks.length).toBeGreaterThanOrEqual(10);

      for (const chunk of chunks) {
        const byteSize = Buffer.byteLength(chunk.code, 'utf8');
        expect(
          byteSize,
          `Chunk ${chunk.fileName} exceeded 500 kB limit (${(byteSize / 1000).toFixed(2)} kB)`,
        ).toBeLessThanOrEqual(500_000);
      }

      const entryChunks = chunks.filter((c) => c.isEntry);
      expect(entryChunks).toHaveLength(1);
      const entryBytes = Buffer.byteLength(entryChunks[0].code, 'utf8');
      expect(entryBytes).toBeLessThan(150_000);

      const dynamicTargets = new Set(chunks.flatMap((c) => c.dynamicImports));
      expect(dynamicTargets.size).toBeGreaterThanOrEqual(2);
      expect([...dynamicTargets].some((f) => f.includes('StudyOverlay'))).toBe(true);
      expect([...dynamicTargets].some((f) => f.includes('ProGateModal'))).toBe(true);

      const cycles = findStaticImportCycles(chunks);
      expect(cycles).toEqual([]);
    },
    30_000,
  );
});

describe('GitHub Actions CI Workflow (.github/workflows/ci.yml)', () => {
  it('defines hardened triggers, least-privilege permissions, concurrency, Node 22, and all verification gates', () => {
    const ciPath = path.resolve(ROOT, '.github/workflows/ci.yml');
    expect(fs.existsSync(ciPath)).toBe(true);

    const yaml = fs.readFileSync(ciPath, 'utf8');
    expect(yaml.length).toBeGreaterThan(500);
    expect(yaml).not.toContain('\t');

    expect(yaml).toMatch(/^on:/m);
    expect(yaml).toMatch(/^\s+push:/m);
    expect(yaml).toMatch(/^\s+pull_request:/m);
    expect(yaml).toMatch(/branches:\s*\[main\]/);
    expect(yaml).toMatch(/^\s+workflow_dispatch:/m);

    expect(yaml).toMatch(/^permissions:\n\s+contents:\s*read/m);
    expect(yaml).toMatch(/^concurrency:/m);
    expect(yaml).toMatch(/cancel-in-progress:\s*true/);

    expect(yaml).toMatch(/runs-on:\s*ubuntu-latest/);
    expect(yaml).toContain('actions/checkout@v4');
    expect(yaml).toContain('actions/setup-node@v4');
    expect(yaml).toMatch(/node-version:\s*22\b/);
    expect(yaml).toMatch(/cache:\s*npm\b/);

    expect(yaml).toContain('npm ci');
    expect(yaml).toContain('npm run lint -- --deny-warnings');
    expect(yaml).toContain('npm test');
    expect(yaml).toContain('npm run build');
    expect(yaml).toContain('set -euo pipefail');
    expect(yaml).toContain('Some chunks are larger than');
    expect(yaml).toContain('\\(!\\)');
    expect(yaml).toContain('\\[plugin builtin:vite-reporter\\]');
    expect(yaml).toContain('npm run typecheck:pipeline');
    expect(yaml).toContain('package-lock.json');
    expect(yaml).toContain('THIRD_PARTY_LICENSES.md');
  });
});

describe('Commercial Permissive Runtime License Audit', () => {
  it('accurately evaluates SPDX permissive and copyleft/unknown license expressions', () => {
    const allowedVectors = [
      'MIT',
      'Apache-2.0',
      'ISC',
      'BSD-3-Clause',
      '0BSD',
      '(MIT OR Apache-2.0)',
      '(MIT AND ISC)',
      '(MIT OR GPL-3.0-only)',
    ];
    for (const expr of allowedVectors) {
      expect(isPermissiveSpdx(expr), `Expected "${expr}" to be allowed`).toBe(true);
    }

    const rejectedVectors = [
      'GPL-3.0-only',
      'LGPL-3.0-or-later',
      'AGPL-3.0-only',
      'MPL-2.0',
      'CC-BY-SA-4.0',
      'Apache-2.0 AND LGPL-3.0-or-later',
      'UNKNOWN',
      'UNLICENSED',
      'SEE LICENSE IN LICENSE.md',
      '',
    ];
    for (const expr of rejectedVectors) {
      expect(isPermissiveSpdx(expr), `Expected "${expr}" to be rejected`).toBe(false);
    }
  });

  it('verifies all shipped runtime dependencies in package-lock.json are commercially permissive', () => {
    const lock = JSON.parse(
      fs.readFileSync(path.resolve(ROOT, 'package-lock.json'), 'utf8'),
    ) as {
      packages?: Record<
        string,
        {
          version?: string;
          license?: string;
          dev?: boolean;
          devOptional?: boolean;
        }
      >;
    };

    const failures: string[] = [];
    const fileVerified: string[] = [];
    let runtimeCount = 0;

    for (const [pkgPath, meta] of Object.entries(lock.packages ?? {})) {
      if (!pkgPath || meta.dev || meta.devOptional) continue;
      runtimeCount++;

      if (typeof meta.license === 'string' && meta.license.trim()) {
        if (!isPermissiveSpdx(meta.license)) {
          failures.push(`${pkgPath}@${meta.version}: disallowed license "${meta.license}"`);
        }
      } else {
        const fileRes = inspectPackageLicenseFile(pkgPath);
        if (fileRes?.ok) {
          fileVerified.push(`${pkgPath}@${meta.version}: ${fileRes.detected}`);
        } else {
          failures.push(
            `${pkgPath}@${meta.version}: missing package-lock license (${fileRes ? fileRes.detected : 'no LICENSE file'})`,
          );
        }
      }
    }

    expect(runtimeCount).toBeGreaterThanOrEqual(50);
    expect(failures).toEqual([]);
    expect(fileVerified.some((entry) => entry.includes('webgl-constants') && entry.includes('MIT'))).toBe(
      true,
    );

    const thirdPartyPath = path.resolve(ROOT, 'THIRD_PARTY_LICENSES.md');
    expect(fs.existsSync(thirdPartyPath)).toBe(true);
    expect(fs.statSync(thirdPartyPath).size).toBeGreaterThan(0);
  });
});
