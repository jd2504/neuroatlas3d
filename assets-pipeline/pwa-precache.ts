import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Every file the app needs to start and show all layers offline, as the browser will request it.
 * Model URLs carry the content hash that BrainViewport adds.
 */
export function listPrecacheUrls(distDir: string, modelVersion: string): string[] {
  const assets = fs
    .readdirSync(path.join(distDir, 'assets'), { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `/assets/${entry.name}`);
  const models = fs
    .readdirSync(path.join(distDir, 'models'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && (entry.name.endsWith('.glb') || entry.name === 'manifest.json'))
    .map((entry) => `/models/${entry.name}?v=${modelVersion}`);
  return [...assets, ...models].sort();
}

/** Writes the file list into the service worker, so the first visit saves the whole app. */
export function injectPrecache(swSource: string, urls: string[], buildId: string): string {
  const idLine = "const BUILD_ID = 'dev';";
  const listLine = 'const BUILD_ASSETS = [];';
  if (!swSource.includes(idLine) || !swSource.includes(listLine)) {
    throw new Error('public/sw.js is missing the BUILD_ID or BUILD_ASSETS line');
  }
  return swSource
    .replace(idLine, () => `const BUILD_ID = '${buildId}';`)
    .replace(listLine, () => `const BUILD_ASSETS = ${JSON.stringify(urls)};`);
}

export function writePrecache(distDir: string, versionFile: string): void {
  const { version } = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as { version: string };
  const urls = listPrecacheUrls(distDir, version);
  const swPath = path.join(distDir, 'sw.js');
  const swSource = fs.readFileSync(swPath, 'utf8');
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(path.join(distDir, 'index.html')));
  hash.update(swSource);
  // Hash core static assets and every precached build/model asset (including manifest.json)
  // so edits to manifest.json, icons, manifest.webmanifest, or sw.js bust BUILD_ID even when GLBs stay identical.
  for (const rel of ['/manifest.webmanifest', '/icons/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png']) {
    const filePath = path.join(distDir, rel.slice(1));
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      hash.update(rel);
      hash.update(fs.readFileSync(filePath));
    }
  }
  for (const url of urls) {
    hash.update(url);
    const relPath = url.split('?')[0].slice(1);
    const filePath = path.join(distDir, relPath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      hash.update(fs.readFileSync(filePath));
    }
  }
  const buildId = hash.digest('hex').slice(0, 12);
  fs.writeFileSync(swPath, injectPrecache(swSource, urls, buildId));
}
