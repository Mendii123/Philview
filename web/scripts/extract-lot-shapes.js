/* eslint-disable no-console */
/**
 * BUILD-TIME, RUN ONCE. Not runtime code, and nothing in `src/` imports it.
 *
 * Turns the PMDI subdivision plan into two committed artefacts:
 *   public/lot-plan.png      the plan with its yellow "available" fills NEUTRALISED
 *   scripts/data/lots.json   one record per available lot, polygon normalised 0..1
 *
 * **Why the background must be neutralised.** The supplied plan BAKES IN availability as a
 * yellow fill. The day a lot sells, the drawing is wrong and nothing in the system can tell.
 * Status therefore renders from Firestore only, and the background must carry no status of its
 * own — otherwise a sold lot would show Firestore's colour on top of the drawing's stale one.
 *
 * **Why extraction rather than hand-tracing.** The fills already describe the regions exactly.
 * Tracing 16 polygons by hand would be less accurate and would have to be redone whenever PMDI
 * reissues the plan; this re-runs.
 *
 * **Why it adds no dependency.** This machine has no poppler, no ghostscript and no ImageMagick
 * (`convert` on Windows is the filesystem tool, not ImageMagick). Rendering uses headless
 * Chromium — already a devDependency via Playwright — with pdf.js from a CDN. Every pixel
 * operation runs inside the page's own canvas, so Node never needs a PNG codec.
 *
 * Usage:  node scripts/extract-lot-shapes.js [--pdf "<path>"] [--scale 3] [--apply]
 *
 * **DRY RUN IS THE DEFAULT. `--apply` is required to write anything.** See the Q67 block by
 * `CURATED_FIELDS` below for why -- a bare run used to strip PMDI's hand-entered block numbers,
 * which are not in the PDF and cannot be regenerated.
 */

const fs = require("fs");
const path = require("path");

const DEFAULT_PDF = "C:/Users/user/Downloads/map info/MALOLOS HEIGHTS.pdf";
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const OUT_PNG = path.join(__dirname, "..", "public", "lot-plan.png");
const OUT_JSON = path.join(__dirname, "data", "lots.json");

function arg(name, fallback) {
  const i = process.argv.indexOf("--" + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/**
 * Q67. **This script used to destroy hand-entered data on a bare run, and it did.**
 *
 * On 2026-09-17 an audit ran it with no arguments to check the Commands block was accurate. It
 * rewrote `scripts/data/lots.json` and stripped `number`, `areaSqm`, `block`, `status` and
 * `pricePerSqm` from all 16 parcels -- including PMDI's block numbers, hand-confirmed on
 * 2026-09-13 and **absent from the source PDF**, so not recoverable by re-running anything. 121
 * deletions. `public/lot-plan.png` came back byte-identical, so only the JSON was ever at risk.
 *
 * The blast radius was not the file: `npm run seed:lots` derives a lot's document id from its
 * block (`blk{b}-lot{n}`) and preserves status by keying on that id, so extract-then-seed migrates
 * every parcel BACKWARDS and can return a sold lot to `available`.
 *
 * Two guards, because either alone is insufficient:
 *
 *  1. **`--apply` is required to write.** Dry-run is the default, matching `fix-property-types.js`
 *     -- the repo's convention for a script that touches records a human curated. A bare run is
 *     now the safe run, which is what the audit assumed it already was.
 *  2. **The hand-entered fields are CARRIED OVER**, matched by centroid (all 16 are distinct).
 *     A guard that only refuses to run leaves the script unusable for its actual purpose the next
 *     time PMDI reissues the plan; this makes re-running non-destructive instead of merely
 *     blocked. Anything unmatched is REPORTED, never silently dropped.
 */
const CURATED_FIELDS = ["number", "block", "areaSqm", "status", "pricePerSqm"];

/** Nearest existing lot to `lot`'s centroid, within `tol` in normalised units, else null. */
function matchExisting(lot, existing, tol) {
  let best = null;
  let bestD = Infinity;
  for (const prev of existing) {
    if (!Array.isArray(prev.centroid) || !Array.isArray(lot.centroid)) continue;
    const dx = prev.centroid[0] - lot.centroid[0];
    const dy = prev.centroid[1] - lot.centroid[1];
    const d = Math.hypot(dx, dy);
    if (d < bestD) { bestD = d; best = prev; }
  }
  return bestD <= tol ? best : null;
}

/** Copies curated fields onto freshly extracted geometry. Returns the merged lots + a report. */
function carryOverCurated(lots, existingPath, tol = 0.02) {
  if (!fs.existsSync(existingPath)) return { lots, matched: 0, unmatched: [], hadExisting: false };
  let existing = [];
  try {
    existing = JSON.parse(fs.readFileSync(existingPath, "utf8")).lots || [];
  } catch {
    return { lots, matched: 0, unmatched: [], hadExisting: false };
  }
  let matched = 0;
  const unmatched = [];
  const merged = lots.map((lot) => {
    const prev = matchExisting(lot, existing, tol);
    if (!prev) { unmatched.push(lot.centroid); return lot; }
    matched += 1;
    const out = { ...lot };
    for (const f of CURATED_FIELDS) if (prev[f] !== undefined) out[f] = prev[f];
    return out;
  });
  // A previously-curated lot that nothing matched is the dangerous direction: its block/status
  // would vanish from the file entirely.
  const orphaned = existing.filter(
    (prev) => prev.block != null && !lots.some((lot) => matchExisting(lot, [prev], tol))
  );
  return { lots: merged, matched, unmatched, orphaned, hadExisting: true };
}

async function run() {
  const pdfPath = arg("pdf", DEFAULT_PDF);
  const scale = Number(arg("scale", "3"));

  if (!fs.existsSync(pdfPath)) {
    console.error("Plan PDF not found: " + pdfPath + '\nPass --pdf "<path>".');
    process.exit(1);
  }

  const { chromium } = require("@playwright/test");
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    page.on("console", (m) => console.log("  [page] " + m.text()));
    await page.goto("about:blank");
    await page.addScriptTag({ url: PDFJS });

    console.log("Rendering " + path.basename(pdfPath) + " at scale " + scale + "...");
    const b64 = fs.readFileSync(pdfPath).toString("base64");

    const result = await page.evaluate(
      async ({ b64, scale, worker, minRegionPx, legendMinAspect }) => {
        // ---- render -------------------------------------------------------------
        const lib = window.pdfjsLib;
        lib.GlobalWorkerOptions.workerSrc = worker;
        const raw = atob(b64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const doc = await lib.getDocument({ data: bytes }).promise;
        const pdfPage = await doc.getPage(1);
        const viewport = pdfPage.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await pdfPage.render({ canvasContext: ctx, viewport }).promise;
        console.log("rendered " + canvas.width + "x" + canvas.height);

        const width = canvas.width;
        const height = canvas.height;
        const img = ctx.getImageData(0, 0, width, height);
        const data = img.data;

        const isYellow = (o) => {
          const r = data[o], g = data[o + 1], b = data[o + 2];
          return r > 200 && g > 180 && b < 140 && r - b > 80 && Math.abs(r - g) < 70;
        };

        // ---- flood fill ---------------------------------------------------------
        // Iterative. A recursive fill over ~12k-pixel regions blows the stack.
        const seen = new Uint8Array(width * height);
        const queue = new Int32Array(width * height);
        const regions = [];

        for (let start = 0; start < width * height; start++) {
          if (seen[start] || !isYellow(start * 4)) continue;
          let head = 0, tail = 0;
          queue[tail++] = start;
          seen[start] = 1;
          const cells = [];
          while (head < tail) {
            const idx = queue[head++];
            cells.push(idx);
            const x = idx % width;
            const y = (idx / width) | 0;
            if (x > 0 && !seen[idx - 1] && isYellow((idx - 1) * 4)) { seen[idx - 1] = 1; queue[tail++] = idx - 1; }
            if (x < width - 1 && !seen[idx + 1] && isYellow((idx + 1) * 4)) { seen[idx + 1] = 1; queue[tail++] = idx + 1; }
            if (y > 0 && !seen[idx - width] && isYellow((idx - width) * 4)) { seen[idx - width] = 1; queue[tail++] = idx - width; }
            if (y < height - 1 && !seen[idx + width] && isYellow((idx + width) * 4)) { seen[idx + width] = 1; queue[tail++] = idx + width; }
          }
          if (cells.length >= minRegionPx) regions.push(cells);
        }
        console.log("yellow regions >= " + minRegionPx + "px: " + regions.length);

        // ---- outline ------------------------------------------------------------
        // Andrew's monotone-chain convex hull. These parcels are convex quadrilaterals and
        // trapezoids, so the hull IS the parcel — and it yields 4-8 points instead of the
        // several hundred an angle-sorted boundary walk produced, which zigzagged badly
        // enough that Ramer-Douglas-Peucker could not reduce it.
        const hull = (pts) => {
          if (pts.length < 3) return pts;
          const p = pts.slice().sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
          const cross = (o, a, b) =>
            (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
          const lower = [];
          for (const q of p) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
            lower.push(q);
          }
          const upper = [];
          for (let i = p.length - 1; i >= 0; i--) {
            const q = p[i];
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
            upper.push(q);
          }
          lower.pop(); upper.pop();
          return lower.concat(upper);
        };

        const out = [];
        let skippedLegend = 0;

        for (const cells of regions) {
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          const cellSet = new Set(cells);
          for (const idx of cells) {
            const x = idx % width;
            const y = (idx / width) | 0;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
          const w = maxX - minX;
          const h = maxY - minY;

          // The legend swatch is yellow too and is NOT a lot. Excluded by SHAPE, not position:
          // parcels here are roughly square, the swatch is a wide flat bar. Position would break
          // if the legend moved; aspect ratio survives a re-layout.
          if (w / Math.max(h, 1) >= legendMinAspect) {
            skippedLegend++;
            console.log("skipped legend swatch " + w + "x" + h + " at (" + minX + "," + minY + ")");
            continue;
          }

          // Marching-squares boundary. A bounding box would be wrong: many parcels are
          // trapezoids along the estate's curved road lots, so boxes would overlap their
          // neighbours and mis-route clicks.
          const inside = (x, y) => cellSet.has(y * width + x);
          const pts = [];
          for (let y = minY; y <= maxY + 1; y++) {
            for (let x = minX; x <= maxX + 1; x++) {
              const n =
                (inside(x - 1, y - 1) ? 1 : 0) + (inside(x, y - 1) ? 1 : 0) +
                (inside(x - 1, y) ? 1 : 0) + (inside(x, y) ? 1 : 0);
              if (n > 0 && n < 4) pts.push([x, y]);
            }
          }
          if (pts.length < 3) continue;
          const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
          const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
          const outline = hull(pts);
          if (outline.length < 3) continue;

          out.push({
            areaPx: cells.length,
            bboxPx: [minX, minY, maxX, maxY],
            centroid: [Number((cx / width).toFixed(5)), Number((cy / height).toFixed(5))],
            // Normalised 0..1 so a different render scale cannot invalidate the shape, and so
            // the Android client can consume it with no DOM.
            points: outline.map((p) => [
              Number((p[0] / width).toFixed(5)),
              Number((p[1] / height).toFixed(5)),
            ]),
          });
        }

        // ---- neutralise ---------------------------------------------------------
        let neutralised = 0;
        for (let i = 0; i < width * height; i++) {
          const o = i * 4;
          if (isYellow(o)) {
            data[o] = 255; data[o + 1] = 255; data[o + 2] = 255;
            neutralised++;
          }
        }
        ctx.putImageData(img, 0, 0);

        out.sort((a, b) => b.areaPx - a.areaPx);
        return {
          width,
          height,
          neutralised,
          skippedLegend,
          lots: out,
          png: canvas.toDataURL("image/png"),
        };
      },
      {
        b64,
        scale,
        worker: PDFJS_WORKER,
        // 2000, not 400. Measured on the real plan: the 16 parcels span 6,714..12,644 px while
        // the only other region is a 438 px anti-aliasing fragment sitting INSIDE lot 14's own
        // bounding box, where a boundary line splits a sliver off. A 15.3x gap separates them,
        // so any threshold in that gap works and 2000 sits comfortably in the middle.
        minRegionPx: 2000,
        legendMinAspect: 2.4,
      }
    );

    const apply = process.argv.includes("--apply");
    const carry = carryOverCurated(result.lots, OUT_JSON);
    result.lots = carry.lots;

    console.log("");
    console.log("Available lots extracted: " + result.lots.length + "  (legend swatches skipped: " + result.skippedLegend + ")");
    console.log("Neutralised " + result.neutralised + " yellow px");
    if (carry.hadExisting) {
      console.log(
        "Curated fields (" + CURATED_FIELDS.join(", ") + ") carried over for " +
          carry.matched + "/" + result.lots.length + " lots by centroid match."
      );
      if (carry.unmatched.length) {
        console.log("  " + carry.unmatched.length + " extracted lot(s) matched nothing and have NO curated data:");
        carry.unmatched.forEach((c) => console.log("    centroid " + JSON.stringify(c)));
      }
      if (carry.orphaned && carry.orphaned.length) {
        console.log(
          "  WARNING: " + carry.orphaned.length + " previously-curated lot(s) were NOT re-extracted. " +
            "Their block/status would be LOST -- seed:lots keys document ids on block:"
        );
        carry.orphaned.forEach((p) => console.log("    block " + p.block + " lot " + p.number + " (" + p.status + ")"));
      }
    }

    if (!apply) {
      console.log("");
      console.log("DRY RUN -- nothing written. Re-run with --apply to write:");
      console.log("  " + path.relative(process.cwd(), OUT_PNG));
      console.log("  " + path.relative(process.cwd(), OUT_JSON));
      return;
    }

    fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });
    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_PNG, Buffer.from(result.png.split(",")[1], "base64"));
    fs.writeFileSync(
      OUT_JSON,
      JSON.stringify(
        {
          source: path.basename(pdfPath),
          generatedAt: new Date().toISOString().slice(0, 10),
          renderScale: scale,
          planWidth: result.width,
          planHeight: result.height,
          note:
            "Generated by scripts/extract-lot-shapes.js. Geometry is extracted; block/lot " +
            "numbers, area and price are filled in by hand against the plan, because the " +
            "per-lot labels do not appear in the PDF text layer (only the 17 circled BLOCK " +
            "numbers do).",
          lots: result.lots,
        },
        null,
        2
      ) + "\n"
    );

    console.log("Written:");
    console.log("  -> " + path.relative(process.cwd(), OUT_PNG));
    console.log("  -> " + path.relative(process.cwd(), OUT_JSON));
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
