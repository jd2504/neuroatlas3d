import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { injectPrecache, writePrecache } from '../../../assets-pipeline/pwa-precache';
import modelVersion from '../../data/generatedModelVersion.json';

const ROOT = resolve(process.cwd());

function readPngHeader(relPath: string): { width: number; height: number; colorType: number } {
  const fullPath = resolve(ROOT, relPath);
  expect(existsSync(fullPath), `Missing PNG: ${relPath}`).toBe(true);
  const buf = readFileSync(fullPath);
  // PNG signature check
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf[25],
  };
}

describe('Phase 3 M2 — PWA & Native Icons + Splash Screens', () => {
  it('generates all PWA icons and references them cleanly in manifest.webmanifest and index.html', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(ROOT, 'public/manifest.webmanifest'), 'utf8'),
    ) as {
      id: string;
      categories: string[];
      icons: Array<{ src: string; sizes: string; type: string; purpose: string }>;
    };

    expect(manifest.id).toBe('/');
    expect(manifest.categories).toContain('education');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);

    for (const icon of manifest.icons) {
      const rel = `public${icon.src}`;
      const [w, h] = icon.sizes.split('x').map(Number);
      const header = readPngHeader(rel);
      expect(header.width).toBe(w);
      expect(header.height).toBe(h);
    }

    expect(existsSync(resolve(ROOT, 'public/icons/favicon.svg'))).toBe(true);
    expect(readPngHeader('public/icons/favicon-32x32.png')).toMatchObject({ width: 32, height: 32 });
    expect(readPngHeader('public/icons/apple-touch-icon.png')).toMatchObject({
      width: 180,
      height: 180,
      colorType: 2,
    });

    const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('href="/icons/favicon.svg"');
    expect(html).toContain('href="/icons/favicon-32x32.png"');
    expect(html).toContain('href="/icons/apple-touch-icon.png"');
    expect(html).toContain('apple-mobile-web-app-capable');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(html).not.toContain('fonts.gstatic.com');
  });

  it('provides public/sw.js v4 with icon/manifest caching, manifest reload, and offline navigation fallback', () => {
    const sw = readFileSync(resolve(ROOT, 'public/sw.js'), 'utf8');
    expect(sw).toContain('const CACHE_NAME = `neuroatlas-3d-v4-${BUILD_ID}`');
    expect(sw).toContain("url.startsWith('/models/manifest.json')");
    expect(sw).toContain("cache: 'reload'");
    expect(sw).toContain('/icons/');
    expect(sw).toContain('/manifest.webmanifest');
    expect(sw).toContain("req.mode === 'navigate'");
  });

  it('ships the verbatim OFL text for each bundled font', () => {
    for (const font of ['ibm-plex-sans', 'jetbrains-mono']) {
      expect(readFileSync(resolve(ROOT, `public/licenses/${font}-OFL.txt`), 'utf8')).toBe(
        readFileSync(resolve(ROOT, `node_modules/@fontsource/${font}/LICENSE`), 'utf8'),
      );
    }
  });

  it('saves every script, font, and model for offline use on the first visit and busts BUILD_ID when manifest.json changes', () => {
    const dist = mkdtempSync(join(tmpdir(), 'neuroatlas-dist-'));
    try {
      mkdirSync(join(dist, 'assets'));
      mkdirSync(join(dist, 'assets/nested-dir'));
      mkdirSync(join(dist, 'models'));
      writeFileSync(join(dist, 'index.html'), '<html></html>');
      writeFileSync(join(dist, 'assets/index-abc.js'), 'console.log(1);');
      writeFileSync(join(dist, 'assets/index-abc.css'), '');
      writeFileSync(join(dist, 'assets/ibm-plex-sans-latin-400-normal-abc.woff2'), 'woff2');
      writeFileSync(join(dist, 'models/cortex.glb'), 'glb');
      writeFileSync(join(dist, 'models/manifest.json'), '{"v":1}');
      writeFileSync(join(dist, 'sw.js'), readFileSync(resolve(ROOT, 'public/sw.js')));
      writePrecache(dist, resolve(ROOT, 'src/data/generatedModelVersion.json'));

      const sw1 = readFileSync(join(dist, 'sw.js'), 'utf8');
      for (const url of [
        '/assets/index-abc.js',
        '/assets/index-abc.css',
        '/assets/ibm-plex-sans-latin-400-normal-abc.woff2',
        `/models/cortex.glb?v=${modelVersion.version}`,
        `/models/manifest.json?v=${modelVersion.version}`,
      ]) {
        expect(sw1).toContain(`"${url}"`);
      }
      expect(sw1).not.toContain('nested-dir');
      const id1 = sw1.match(/const BUILD_ID = '([0-9a-f]{12})';/)?.[1];
      expect(id1).toBeTruthy();

      // Updating manifest.json alone must produce a new BUILD_ID
      writeFileSync(join(dist, 'models/manifest.json'), '{"v":2}');
      writeFileSync(join(dist, 'sw.js'), readFileSync(resolve(ROOT, 'public/sw.js')));
      writePrecache(dist, resolve(ROOT, 'src/data/generatedModelVersion.json'));
      const sw2 = readFileSync(join(dist, 'sw.js'), 'utf8');
      const id2 = sw2.match(/const BUILD_ID = '([0-9a-f]{12})';/)?.[1];
      expect(id2).toBeTruthy();
      expect(id2).not.toBe(id1);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
    expect(() => injectPrecache('no markers here', [], 'x')).toThrow();
  });

  it('generates opaque RGB iOS AppIcon (1024x1024, no alpha) and dark-studio iOS splash screens', () => {
    const appIcon = readPngHeader(
      'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    );
    expect(appIcon).toEqual({ width: 1024, height: 1024, colorType: 2 });

    for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      const splash = readPngHeader(`ios/App/App/Assets.xcassets/Splash.imageset/${f}`);
      expect(splash).toEqual({ width: 2732, height: 2732, colorType: 2 });
    }

    const storyboard = readFileSync(
      resolve(ROOT, 'ios/App/App/Base.lproj/LaunchScreen.storyboard'),
      'utf8',
    );
    expect(storyboard).not.toContain('systemBackgroundColor');
    expect(storyboard).toContain('0.039215686274509803');
  });

  it('generates all Android mipmap icons and exact-size opaque splash drawables', () => {
    const bgXml = readFileSync(
      resolve(ROOT, 'android/app/src/main/res/values/ic_launcher_background.xml'),
      'utf8',
    );
    expect(bgXml).toContain('#0A0E14');

    const densities: Array<[string, number, number]> = [
      ['mdpi', 48, 108],
      ['hdpi', 72, 162],
      ['xhdpi', 96, 216],
      ['xxhdpi', 144, 324],
      ['xxxhdpi', 192, 432],
    ];
    for (const [d, launcher, fg] of densities) {
      expect(readPngHeader(`android/app/src/main/res/mipmap-${d}/ic_launcher.png`)).toMatchObject({
        width: launcher,
        height: launcher,
      });
      expect(
        readPngHeader(`android/app/src/main/res/mipmap-${d}/ic_launcher_round.png`),
      ).toMatchObject({ width: launcher, height: launcher });
      expect(
        readPngHeader(`android/app/src/main/res/mipmap-${d}/ic_launcher_foreground.png`),
      ).toMatchObject({ width: fg, height: fg });
    }

    const splashes: Array<[string, number, number]> = [
      ['drawable/splash.png', 480, 320],
      ['drawable-land-mdpi/splash.png', 480, 320],
      ['drawable-land-hdpi/splash.png', 800, 480],
      ['drawable-land-xhdpi/splash.png', 1280, 720],
      ['drawable-land-xxhdpi/splash.png', 1600, 960],
      ['drawable-land-xxxhdpi/splash.png', 1920, 1280],
      ['drawable-port-mdpi/splash.png', 320, 480],
      ['drawable-port-hdpi/splash.png', 480, 800],
      ['drawable-port-xhdpi/splash.png', 720, 1280],
      ['drawable-port-xxhdpi/splash.png', 960, 1600],
      ['drawable-port-xxxhdpi/splash.png', 1280, 1920],
    ];
    for (const [rel, w, h] of splashes) {
      expect(readPngHeader(`android/app/src/main/res/${rel}`)).toEqual({
        width: w,
        height: h,
        colorType: 2,
      });
    }
  });
});
