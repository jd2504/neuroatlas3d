import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Every file the app needs to start and show all layers offline, as the browser will request it.
 * Model URLs carry the content hash that BrainViewport adds.
 */
export function listPrecacheUrls(distDir: string, modelVersion: string): string[] {
  const assets = fs
    .readdirSync(path.join(distDir, 'assets'))
    .map((file) => `/assets/${file}`);
  const models = fs
    .readdirSync(path.join(distDir, 'models'))
    .filter((file) => file.endsWith('.glb') || file === 'manifest.json')
    .map((file) => `/models/${file}?v=${modelVersion}`);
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
    .replace(idLine, `const BUILD_ID = '${buildId}';`)
    .replace(listLine, `const BUILD_ASSETS = ${JSON.stringify(urls)};`);
}

export function writePrecache(distDir: string, versionFile: string): void {
  const { version } = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as { version: string };
  const urls = listPrecacheUrls(distDir, version);
  const buildId = createHash('sha256')
    .update(fs.readFileSync(path.join(distDir, 'index.html')))
    .update(urls.join())
    .digest('hex')
    .slice(0, 12);
  const swPath = path.join(distDir, 'sw.js');
  fs.writeFileSync(swPath, injectPrecache(fs.readFileSync(swPath, 'utf8'), urls, buildId));
}
