import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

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
  });

  it('upgrades public/sw.js to v3 with icon/manifest caching and offline navigation fallback', () => {
    const sw = readFileSync(resolve(ROOT, 'public/sw.js'), 'utf8');
    expect(sw).toContain("const CACHE_NAME = 'neuroatlas-3d-v3'");
    expect(sw).toContain('/icons/');
    expect(sw).toContain('/manifest.webmanifest');
    expect(sw).toContain("req.mode === 'navigate'");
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
