/**
 * Builds the map-overlay asset for the georeferenced Site Plan from `public/lot-plan.png`.
 *
 * **Why the flat plan cannot be used as-is.** `lot-plan.png` is the whole drawing *sheet*: title
 * block, compass rose, "AVAILABLE LOTS" legend, "LOT PRICE: 34,000/ SQ.M." and white margins. Laid
 * on a map it would put the title block over a neighbouring barangay and paint the surrounding
 * streets white. The overlay therefore needs a different asset: **cropped to the estate, with the
 * paper made transparent so the satellite shows through the gaps between parcels.**
 *
 * Three steps, in this order:
 *   1. crop to the estate rectangle;
 *   2. paint over the two annotations that fall *inside* that rectangle;
 *   3. make near-white transparent, keeping the line work.
 *
 * Step 2 is not cosmetic. Both annotations sit inside the estate's bounding box, so cropping alone
 * leaves them on the map, and step 3 would only turn their paper transparent while keeping the
 * letters — floating black text over the satellite, which reads as a rendering bug.
 *
 * **The crop rectangle is duplicated from `src/lib/lotPlanGeoref.ts` and there is no build-time
 * link** — this is a plain Node script and that is a TypeScript module. `src/__tests__/planOverlay.test.ts`
 * parses this file and asserts the numbers match, the same arrangement `uploadLimits.ts` has with
 * `storage.rules`. Change one, change the other in the same pass.
 *
 * Usage:
 *   node scripts/build-plan-overlay.js            writes public/lot-plan-estate.png
 *   node scripts/build-plan-overlay.js --dry-run  reports what it would do, writes nothing
 */

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const SOURCE = path.join(__dirname, "..", "public", "lot-plan.png");
const OUTPUT = path.join(__dirname, "..", "public", "lot-plan-estate.png");

/** MUST match `LOT_PLAN_ESTATE_CROP` in `src/lib/lotPlanGeoref.ts`. Pinned by a test. */
const ESTATE_CROP = { x0: 0.1676, y0: 0.0079, x1: 0.8699, y1: 0.9295 };

/**
 * Annotations that fall inside the estate crop and have to go.
 *
 * Normalised against the **full sheet**, not the crop, so they can be read off the same gridded
 * render the crop itself came from. Generous margins: over-painting a little paper costs nothing,
 * while leaving a letter behind is visible on the map.
 */
const ANNOTATIONS = [
  { name: "LOT PRICE", x0: 0.13, y0: 0.52, x1: 0.26, y1: 0.62 },
  // One rectangle for the legend, the compass rose and the title block: they sit together in the
  // lower right and the estate's own geometry does not reach into that corner (the boundary and
  // the irrigation canal pass well above it, around y 0.63-0.70).
  { name: "legend + compass + title block", x0: 0.55, y0: 0.745, x1: 0.9, y1: 0.95 },
];

/** Anything at least this bright in all channels is paper, not ink. */
const PAPER_THRESHOLD = 232;

/**
 * Anything at most this dark in all channels is line work, and gets inverted to white.
 *
 * **Not cosmetic.** The base map under this overlay is satellite imagery, which is dark and busy;
 * the plan is drawn as thin black lines on white paper. Once the paper is transparent, black line
 * work on dark ground is effectively invisible — verified in a real browser before this was added,
 * where only the saturated green park and clubhouse fills showed at all. White lines read over
 * satellite the way survey overlays conventionally do.
 *
 * Colour fills (the parks, the clubhouse, the available-lot greens) are deliberately left alone:
 * they carry meaning, and they already contrast.
 */
const INK_THRESHOLD = 110;

/** Output width. Large enough to stay legible zoomed in, small enough to decode on a phone. */
const OUTPUT_WIDTH = 1600;

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  if (!fs.existsSync(SOURCE)) {
    console.error(`Missing ${path.relative(process.cwd(), SOURCE)}.`);
    process.exit(1);
  }

  const meta = await sharp(SOURCE).metadata();
  const W = meta.width;
  const H = meta.height;

  const left = Math.round(ESTATE_CROP.x0 * W);
  const top = Math.round(ESTATE_CROP.y0 * H);
  const width = Math.round((ESTATE_CROP.x1 - ESTATE_CROP.x0) * W);
  const height = Math.round((ESTATE_CROP.y1 - ESTATE_CROP.y0) * H);

  console.log(`source ${W}x${H}`);
  console.log(`crop   ${width}x${height} at (${left}, ${top})`);

  ANNOTATIONS.forEach((a) => {
    console.log(`  clear ${a.name}: sheet x ${a.x0}..${a.x1}, y ${a.y0}..${a.y1}`);
  });

  if (dryRun) {
    console.log(`[dry-run] would write ${path.relative(process.cwd(), OUTPUT)} at ${OUTPUT_WIDTH}px wide. Nothing written.`);
    return;
  }

  // Annotations are cleared in the pixel pass below, NOT via `composite`. sharp applies compositing
  // after extract/resize regardless of chain order, so whole-sheet patch coordinates land in the
  // wrong place on the cropped image -- silently, since nothing errors. Doing both in one raw pass
  // removes the ordering question entirely.
  const cropped = await sharp(SOURCE)
    .extract({ left, top, width, height })
    .resize({ width: OUTPUT_WIDTH })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = cropped;

  // Annotation rectangles, converted from whole-sheet coordinates to this image's pixels. They are
  // authored against the sheet because that is the frame the gridded render used to find them.
  const cropW = ESTATE_CROP.x1 - ESTATE_CROP.x0;
  const cropH = ESTATE_CROP.y1 - ESTATE_CROP.y0;
  const boxes = ANNOTATIONS.map((a) => ({
    x0: Math.round(((a.x0 - ESTATE_CROP.x0) / cropW) * info.width),
    x1: Math.round(((a.x1 - ESTATE_CROP.x0) / cropW) * info.width),
    y0: Math.round(((a.y0 - ESTATE_CROP.y0) / cropH) * info.height),
    y1: Math.round(((a.y1 - ESTATE_CROP.y0) / cropH) * info.height),
  }));

  const inAnnotation = (x, y) =>
    boxes.some((b) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1);

  let cleared = 0;
  let inverted = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const i = (y * info.width + x) * info.channels;
      const isPaper =
        data[i] >= PAPER_THRESHOLD &&
        data[i + 1] >= PAPER_THRESHOLD &&
        data[i + 2] >= PAPER_THRESHOLD;
      if (isPaper || inAnnotation(x, y)) {
        data[i + 3] = 0;
        cleared++;
        continue;
      }
      const isInk =
        data[i] <= INK_THRESHOLD &&
        data[i + 1] <= INK_THRESHOLD &&
        data[i + 2] <= INK_THRESHOLD;
      if (isInk) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        inverted++;
      }
    }
  }

  await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .png({ compressionLevel: 9 })
    .toFile(OUTPUT);

  const bytes = fs.statSync(OUTPUT).size;
  const total = info.width * info.height;
  console.log(
    `wrote ${path.relative(process.cwd(), OUTPUT)} ${info.width}x${info.height}, ` +
      `${(bytes / 1024).toFixed(0)} KB, ${((cleared / total) * 100).toFixed(1)}% transparent, ` +
      `${((inverted / total) * 100).toFixed(1)}% line work inverted to white`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
