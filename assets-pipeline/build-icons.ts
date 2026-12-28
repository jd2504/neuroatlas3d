import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(process.cwd());
const BG_HEX = '#0a0e14';

/**
 * Generates the NeuroAtlas 3D emblem SVG.
 * @param size Square canvas size in px.
 * @param scale Emblem scale inside the canvas (e.g. 0.78 standard, 0.56 adaptive foreground/maskable safe zone).
 * @param includeBg Whether to draw the dark-studio rounded/full background.
 * @param rounded If true, clips background to a squircle (favicon/standard Android launcher); if false, full bleed (iOS AppIcon/maskable).
 */
function buildIconSvg(
  size: number,
  options: { scale: number; includeBg: boolean; rounded?: boolean; circular?: boolean },
): string {
  const { scale, includeBg, rounded = false, circular = false } = options;
  const cx = size / 2;
  const cy = size / 2;
  const s = (size / 512) * scale;
  const tx = cx - 256 * s;
  const ty = cy - 256 * s;
  const rx = rounded ? Math.round(size * 0.22) : 0;

  const clipDef = circular
    ? `<clipPath id="clipCircle"><circle cx="${cx}" cy="${cy}" r="${size / 2}" /></clipPath>`
    : '';
  const bgGroup = includeBg
    ? `
    <g ${circular ? 'clip-path="url(#clipCircle)"' : ''}>
      <rect width="${size}" height="${size}" rx="${rx}" fill="${BG_HEX}" />
      <rect width="${size}" height="${size}" rx="${rx}" fill="url(#studioGlow)" />
      ${rounded ? `<rect x="${Math.max(1, size * 0.012)}" y="${Math.max(1, size * 0.012)}" width="${size - Math.max(2, size * 0.024)}" height="${size - Math.max(2, size * 0.024)}" rx="${Math.max(0, rx - size * 0.01)}" fill="none" stroke="#1e293b" stroke-width="${Math.max(1, size * 0.014)}" />` : ''}
    </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="studioGlow" cx="50%" cy="42%" r="62%">
      <stop offset="0%" stop-color="#172436" stop-opacity="0.95" />
      <stop offset="70%" stop-color="#0d131d" stop-opacity="0.65" />
      <stop offset="100%" stop-color="${BG_HEX}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="cortexGradL" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#2dd4bf" />
      <stop offset="100%" stop-color="#0ea5e9" />
    </linearGradient>
    <linearGradient id="cortexGradR" x1="85%" y1="10%" x2="15%" y2="90%">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="100%" stop-color="#2dd4bf" />
    </linearGradient>
    ${clipDef}
  </defs>
  ${bgGroup}
  <g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${s.toFixed(5)})" ${circular ? '' : ''}>
    <!-- Subtle orbital calibration ring -->
    <circle cx="256" cy="252" r="194" fill="none" stroke="#1e293b" stroke-width="6" stroke-dasharray="10 12" />

    <!-- Left hemisphere cortical silhouette -->
    <path
      d="M244 96
         C188 94, 134 132, 114 188
         C98 232, 102 288, 124 334
         C142 372, 182 396, 224 394
         C236 393, 244 385, 244 372
         Z"
      fill="#10212e"
      stroke="url(#cortexGradL)"
      stroke-width="14"
      stroke-linejoin="round"
    />

    <!-- Right hemisphere cortical silhouette -->
    <path
      d="M268 96
         C324 94, 378 132, 398 188
         C414 232, 410 288, 388 334
         C370 372, 330 396, 288 394
         C276 393, 268 385, 268 372
         Z"
      fill="#10212e"
      stroke="url(#cortexGradR)"
      stroke-width="14"
      stroke-linejoin="round"
    />

    <!-- Left hemisphere sulcal folds -->
    <path d="M150 176 C174 166, 202 174, 218 192" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M128 242 C158 228, 192 238, 214 258" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M144 312 C172 296, 202 302, 222 324" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M178 132 C192 146, 206 154, 224 152" fill="none" stroke="#38bdf8" stroke-width="9" stroke-linecap="round" />

    <!-- Right hemisphere sulcal folds -->
    <path d="M362 176 C338 166, 310 174, 294 192" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M384 242 C354 228, 320 238, 298 258" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M368 312 C340 296, 310 302, 290 324" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M334 132 C320 146, 306 154, 288 152" fill="none" stroke="#2dd4bf" stroke-width="9" stroke-linecap="round" />

    <!-- Deep diencephalon & brainstem accent -->
    <path d="M256 382 L256 426" stroke="#38bdf8" stroke-width="14" stroke-linecap="round" />
    <circle cx="256" cy="244" r="14" fill="#2dd4bf" />
    <circle cx="256" cy="244" r="26" fill="none" stroke="#38bdf8" stroke-width="5" stroke-opacity="0.7" />
  </g>
</svg>`;
}

/**
 * Generates an opaque dark-studio splash SVG centered inside the safe zone.
 */
function buildSplashSvg(width: number, height: number): string {
  const minDim = Math.min(width, height);
  const iconSize = Math.round(minDim * 0.24);
  const cx = width / 2;
  const cy = height / 2 - Math.round(minDim * 0.04);
  const s = iconSize / 512;
  const tx = cx - 256 * s;
  const ty = cy - 256 * s;
  const titleSize = Math.max(16, Math.round(minDim * 0.045));
  const subSize = Math.max(10, Math.round(minDim * 0.02));
  const titleY = cy + iconSize * 0.62 + titleSize * 0.85;
  const subY = titleY + Math.round(subSize * 1.65);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <radialGradient id="splashGlow" cx="50%" cy="46%" r="55%">
      <stop offset="0%" stop-color="#132236" stop-opacity="0.9" />
      <stop offset="100%" stop-color="${BG_HEX}" stop-opacity="1" />
    </radialGradient>
    <linearGradient id="splashGradL" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#2dd4bf" />
      <stop offset="100%" stop-color="#0ea5e9" />
    </linearGradient>
    <linearGradient id="splashGradR" x1="85%" y1="10%" x2="15%" y2="90%">
      <stop offset="0%" stop-color="#38bdf8" />
      <stop offset="100%" stop-color="#2dd4bf" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="${BG_HEX}" />
  <rect width="${width}" height="${height}" fill="url(#splashGlow)" />
  <g transform="translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) scale(${s.toFixed(5)})">
    <circle cx="256" cy="252" r="204" fill="none" stroke="#1e293b" stroke-width="6" stroke-dasharray="10 12" />
    <path d="M244 96 C188 94, 134 132, 114 188 C98 232, 102 288, 124 334 C142 372, 182 396, 224 394 C236 393, 244 385, 244 372 Z" fill="#10212e" stroke="url(#splashGradL)" stroke-width="14" stroke-linejoin="round" />
    <path d="M268 96 C324 94, 378 132, 398 188 C414 232, 410 288, 388 334 C370 372, 330 396, 288 394 C276 393, 268 385, 268 372 Z" fill="#10212e" stroke="url(#splashGradR)" stroke-width="14" stroke-linejoin="round" />
    <path d="M150 176 C174 166, 202 174, 218 192" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M128 242 C158 228, 192 238, 214 258" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M144 312 C172 296, 202 302, 222 324" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M362 176 C338 166, 310 174, 294 192" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M384 242 C354 228, 320 238, 298 258" fill="none" stroke="#2dd4bf" stroke-width="11" stroke-linecap="round" />
    <path d="M368 312 C340 296, 310 302, 290 324" fill="none" stroke="#38bdf8" stroke-width="11" stroke-linecap="round" />
    <path d="M256 382 L256 426" stroke="#38bdf8" stroke-width="14" stroke-linecap="round" />
    <circle cx="256" cy="244" r="14" fill="#2dd4bf" />
  </g>
  <text x="${cx}" y="${titleY.toFixed(1)}" text-anchor="middle" fill="#e6edf3" font-family="sans-serif" font-size="${titleSize}" font-weight="700" letter-spacing="${(titleSize * 0.08).toFixed(1)}">NEUROATLAS 3D</text>
  <text x="${cx}" y="${subY.toFixed(1)}" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="${subSize}" font-weight="500" letter-spacing="${(subSize * 0.12).toFixed(1)}">CLINICAL NEUROANATOMY ATLAS</text>
</svg>`;
}

async function writePng(
  relPath: string,
  svg: string,
  options: { opaque?: boolean } = {},
): Promise<void> {
  const fullPath = resolve(ROOT, relPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  let pipeline = sharp(Buffer.from(svg, 'utf8'));
  if (options.opaque) {
    pipeline = pipeline.flatten({ background: BG_HEX }).removeAlpha();
  }
  await pipeline.png({ compressionLevel: 9 }).toFile(fullPath);
}

async function main(): Promise<void> {
  let count = 0;

  // 1. PWA & Web icons
  const faviconSvgPath = resolve(ROOT, 'public/icons/favicon.svg');
  mkdirSync(dirname(faviconSvgPath), { recursive: true });
  writeFileSync(
    faviconSvgPath,
    buildIconSvg(512, { scale: 0.84, includeBg: true, rounded: true }),
    'utf8',
  );
  count += 1;

  await writePng(
    'public/icons/favicon-32x32.png',
    buildIconSvg(32, { scale: 0.86, includeBg: true, rounded: true }),
  );
  await writePng(
    'public/icons/apple-touch-icon.png',
    buildIconSvg(180, { scale: 0.82, includeBg: true }),
    { opaque: true },
  );
  await writePng(
    'public/icons/icon-192.png',
    buildIconSvg(192, { scale: 0.84, includeBg: true, rounded: true }),
  );
  await writePng(
    'public/icons/icon-512.png',
    buildIconSvg(512, { scale: 0.84, includeBg: true, rounded: true }),
  );
  await writePng(
    'public/icons/icon-maskable-192.png',
    buildIconSvg(192, { scale: 0.64, includeBg: true }),
    { opaque: true },
  );
  await writePng(
    'public/icons/icon-maskable-512.png',
    buildIconSvg(512, { scale: 0.64, includeBg: true }),
    { opaque: true },
  );
  count += 6;

  // 2. iOS AppIcon (1024x1024 strictly opaque RGB) & Splash (2732x2732 opaque RGB)
  await writePng(
    'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png',
    buildIconSvg(1024, { scale: 0.82, includeBg: true }),
    { opaque: true },
  );
  const iosSplashSvg = buildSplashSvg(2732, 2732);
  for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    await writePng(`ios/App/App/Assets.xcassets/Splash.imageset/${name}`, iosSplashSvg, {
      opaque: true,
    });
  }
  count += 4;

  // 3. Android mipmap launcher icons (adaptive foreground in 66/108dp safe zone)
  const androidMipmaps: Array<{ density: string; launcher: number; foreground: number }> = [
    { density: 'mdpi', launcher: 48, foreground: 108 },
    { density: 'hdpi', launcher: 72, foreground: 162 },
    { density: 'xhdpi', launcher: 96, foreground: 216 },
    { density: 'xxhdpi', launcher: 144, foreground: 324 },
    { density: 'xxxhdpi', launcher: 192, foreground: 432 },
  ];
  for (const { density, launcher, foreground } of androidMipmaps) {
    await writePng(
      `android/app/src/main/res/mipmap-${density}/ic_launcher.png`,
      buildIconSvg(launcher, { scale: 0.82, includeBg: true, rounded: true }),
    );
    await writePng(
      `android/app/src/main/res/mipmap-${density}/ic_launcher_round.png`,
      buildIconSvg(launcher, { scale: 0.78, includeBg: true, circular: true }),
    );
    await writePng(
      `android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`,
      buildIconSvg(foreground, { scale: 0.56, includeBg: false }),
    );
    count += 3;
  }

  // 4. Android splash drawables (exact existing orientation/density sizes, opaque RGB)
  const androidSplashes: Array<{ path: string; width: number; height: number }> = [
    { path: 'android/app/src/main/res/drawable/splash.png', width: 480, height: 320 },
    { path: 'android/app/src/main/res/drawable-land-mdpi/splash.png', width: 480, height: 320 },
    { path: 'android/app/src/main/res/drawable-land-hdpi/splash.png', width: 800, height: 480 },
    { path: 'android/app/src/main/res/drawable-land-xhdpi/splash.png', width: 1280, height: 720 },
    { path: 'android/app/src/main/res/drawable-land-xxhdpi/splash.png', width: 1600, height: 960 },
    { path: 'android/app/src/main/res/drawable-land-xxxhdpi/splash.png', width: 1920, height: 1280 },
    { path: 'android/app/src/main/res/drawable-port-mdpi/splash.png', width: 320, height: 480 },
    { path: 'android/app/src/main/res/drawable-port-hdpi/splash.png', width: 480, height: 800 },
    { path: 'android/app/src/main/res/drawable-port-xhdpi/splash.png', width: 720, height: 1280 },
    { path: 'android/app/src/main/res/drawable-port-xxhdpi/splash.png', width: 960, height: 1600 },
    { path: 'android/app/src/main/res/drawable-port-xxxhdpi/splash.png', width: 1280, height: 1920 },
  ];
  for (const s of androidSplashes) {
    await writePng(s.path, buildSplashSvg(s.width, s.height), { opaque: true });
    count += 1;
  }

  console.log(`Generated ${count} NeuroAtlas 3D PWA, iOS, and Android icon/splash assets.`);
}

main().catch((err) => {
  console.error('Failed to build icons/splash assets:', err);
  process.exit(1);
});
