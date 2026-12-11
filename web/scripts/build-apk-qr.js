#!/usr/bin/env node
/**
 * Regenerates `public/apk-qr.svg` -- the QR code pointing at the Android app download.
 *
 * **Generated once and COMMITTED**, the same arrangement `build-plan-overlay.js` has with
 * `public/lot-plan-estate.png`: the URL changes rarely, so rendering it in the browser would ship a
 * library and burn client CPU on every visit to draw something that is constant. The dependency is
 * a **devDependency** and never reaches the bundle.
 *
 * `qrcode-generator` was chosen over the more obvious `qrcode` because it has **zero transitive
 * dependencies**. `qrcode` pulls a large tree in; on this repo `npm audit` is already a tracked
 * number and a QR code is not worth moving it.
 *
 * Usage:
 *   node scripts/build-apk-qr.js            # writes public/apk-qr.svg
 *   node scripts/build-apk-qr.js --dry-run  # prints what it would write, touches nothing
 *
 * The URL lives in `src/lib/appDownload.ts` and is parsed out of it here, so there is exactly one
 * place to change it and the page and the QR cannot disagree.
 */

const fs = require('fs');
const path = require('path');
const qrcode = require('qrcode-generator');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'src', 'lib', 'appDownload.ts');
const OUT = path.join(ROOT, 'public', 'apk-qr.svg');
const DRY_RUN = process.argv.includes('--dry-run');

function readUrl() {
  const src = fs.readFileSync(SOURCE, 'utf8');
  const match = src.match(/ANDROID_APP_DOWNLOAD_URL\s*=\s*['"]([^'"]+)['"]/);
  if (!match) {
    throw new Error(`Could not find ANDROID_APP_DOWNLOAD_URL in ${SOURCE}`);
  }
  return match[1];
}

function buildSvg(url) {
  // Type 0 = auto-size for the data. 'M' corrects ~15% damage, the usual choice for a printed or
  // screen-displayed code that may be scanned at an angle.
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();

  const count = qr.getModuleCount();
  const quiet = 4; // The spec's mandatory quiet zone. Without it many scanners simply fail.
  const size = count + quiet * 2;

  const rects = [];
  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        rects.push(`<rect x="${col + quiet}" y="${row + quiet}" width="1" height="1"/>`);
      }
    }
  }

  // currentColor so the code inherits the page's foreground and stays correct in dark mode; the
  // light background is explicit because a QR needs real contrast, not a transparent ground.
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"`,
    ` shape-rendering="crispEdges" role="img" aria-label="QR code linking to the Philview Android app download">`,
    `<rect width="${size}" height="${size}" fill="#ffffff"/>`,
    `<g fill="currentColor" color="#1B2C48">${rects.join('')}</g>`,
    `</svg>`,
    '',
  ].join('');
}

const url = readUrl();
const svg = buildSvg(url);

if (DRY_RUN) {
  console.log(`[dry-run] ${url}`);
  console.log(`[dry-run] would write ${svg.length} bytes to ${path.relative(ROOT, OUT)}`);
  process.exit(0);
}

fs.writeFileSync(OUT, svg, 'utf8');
console.log(`Wrote ${path.relative(ROOT, OUT)} (${svg.length} bytes) for ${url}`);
