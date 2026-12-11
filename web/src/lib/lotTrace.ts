/**
 * Finds a lot's outline on the plan image from one click, so nobody draws a polygon (Bench,
 * 2026-10-30). The plan's lot lines already enclose each cell: a flood fill spreads from the click
 * to those lines, and the edge of what it filled is the lot. Pure, so it runs under the unit suite;
 * `AddLotDialog` hands it the pixels. Web only, because only the Accountant adds lots.
 */

import type { LotPoint } from './lotGeometry';

/** RGBA pixels, as a canvas `getImageData` returns them. */
export type PlanPixels = { data: ArrayLike<number>; width: number; height: number };

export type LotTrace = { ok: true; points: LotPoint[] } | { ok: false; reason: string };

/** Sizes on the 3573 x 2526 plan. The 16 lots from PMDI's plan measure 7,482 to 13,404 px. */
const MIN_CELL_PX = 2500;
const MAX_CELL_PX = 40000;
/** Mean RGB above this is paper; below it is a line or printed text. */
const LIGHT = 200;
/** A click may land on the printed lot number or a line, so look this far for the paper around it. */
const SEED_RADIUS_PX = 24;
const SIMPLIFY_PX = 1.5;

const NOT_A_CELL = 'Click inside a lot. That spot is not an enclosed lot on the plan.';

/** Clockwise from east in image space, where y grows downward. */
const STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];

function isLight({ data, width }: PlanPixels, x: number, y: number): boolean {
  const i = (y * width + x) * 4;
  return (data[i] + data[i + 1] + data[i + 2]) / 3 > LIGHT;
}

/** Paper pixels joined to the seed, or null when they run past a lot's size (an open area). */
function fill(pixels: PlanPixels, seed: number, seen: Uint8Array): number[] | null {
  const { width, height } = pixels;
  const region: number[] = [];
  const stack = [seed];
  seen[seed] = 1;
  while (stack.length) {
    const p = stack.pop() as number;
    region.push(p);
    if (region.length > MAX_CELL_PX) return null;
    const x = p % width;
    const y = (p - x) / width;
    const next = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, y > 0 ? p - width : -1, y < height - 1 ? p + width : -1];
    for (const q of next) {
      if (q < 0 || seen[q] || !isLight(pixels, q % width, Math.floor(q / width))) continue;
      seen[q] = 1;
      stack.push(q);
    }
  }
  return region;
}

/** The region's outer edge, walked clockwise, so printed text inside the lot leaves no hole. */
function outerEdge(region: number[], width: number): LotPoint[] {
  const inside = new Set(region);
  // Lowest index = topmost, then leftmost, so everything above and to the left is outside.
  const start = region.reduce((lowest, p) => Math.min(lowest, p), region[0]);
  const at = (p: number, s: number) => {
    const x = p % width + STEPS[s][0];
    return x < 0 || x >= width ? -1 : p + STEPS[s][1] * width + STEPS[s][0];
  };
  const edge: LotPoint[] = [];
  let p = start;
  let step = 0;
  for (let guard = region.length * 4 + 8; guard > 0; guard -= 1) {
    edge.push([p % width, Math.floor(p / width)]);
    let moved = false;
    for (let k = 0; k < 8; k += 1) {
      const s = (step + k) % 8;
      const q = at(p, s);
      if (!inside.has(q)) continue;
      p = q;
      // Next search starts on the outside of the turn just made.
      step = (s + (s % 2 === 0 ? 6 : 7)) % 8;
      moved = true;
      break;
    }
    if (!moved || p === start) break;
  }
  return edge;
}

function distanceToLine(p: LotPoint, a: LotPoint, b: LotPoint): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  if (length === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / length;
}

/** Douglas-Peucker: keep only the points that bend the line, so a lot stores a few dozen vertices. */
function simplify(points: LotPoint[]): LotPoint[] {
  if (points.length < 3) return points;
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    const d = distanceToLine(points[i], points[0], points[points.length - 1]);
    if (d > farthest) {
      farthest = d;
      index = i;
    }
  }
  if (farthest <= SIMPLIFY_PX) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1)).slice(0, -1), ...simplify(points.slice(index))];
}

/** A closed outline has no meaningful end, so it is split at its far side before simplifying. */
function simplifyLoop(edge: LotPoint[]): LotPoint[] {
  let far = 0;
  let index = 0;
  edge.forEach((p, i) => {
    const d = Math.hypot(p[0] - edge[0][0], p[1] - edge[0][1]);
    if (d > far) {
      far = d;
      index = i;
    }
  });
  return [...simplify(edge.slice(0, index + 1)).slice(0, -1), ...simplify([...edge.slice(index), edge[0]]).slice(0, -1)];
}

/** `click` is 0..1 on the plan, like every stored lot point. */
export function traceLotCell(pixels: PlanPixels, click: LotPoint): LotTrace {
  const { width, height } = pixels;
  const cx = Math.round(click[0] * (width - 1));
  const cy = Math.round(click[1] * (height - 1));
  const seen = new Uint8Array(width * height);

  const seeds: Array<[number, number]> = [];
  for (let dy = -SEED_RADIUS_PX; dy <= SEED_RADIUS_PX; dy += 1) {
    for (let dx = -SEED_RADIUS_PX; dx <= SEED_RADIUS_PX; dx += 1) {
      const d = Math.hypot(dx, dy);
      if (d <= SEED_RADIUS_PX) seeds.push([d, (cy + dy) * width + cx + dx]);
    }
  }
  seeds.sort((a, b) => a[0] - b[0]);

  for (const [, seed] of seeds) {
    const x = seed % width;
    const y = Math.floor(seed / width);
    if (seed < 0 || seed >= width * height || Math.abs(x - cx) > SEED_RADIUS_PX) continue;
    if (seen[seed] || !isLight(pixels, x, y)) continue;
    const region = fill(pixels, seed, seen);
    if (!region) return { ok: false, reason: NOT_A_CELL };
    // Too small is the inside of a printed digit: keep looking outward for the lot around it.
    if (region.length < MIN_CELL_PX) continue;
    const points = simplifyLoop(outerEdge(region, width)).map(
      ([px, py]): LotPoint => [Math.round(((px + 0.5) / width) * 1e5) / 1e5, Math.round(((py + 0.5) / height) * 1e5) / 1e5],
    );
    return points.length >= 3 ? { ok: true, points } : { ok: false, reason: NOT_A_CELL };
  }
  return { ok: false, reason: NOT_A_CELL };
}

/** The document id `npm run seed:lots` uses, so a lot added here and one seeded later are the same lot. */
export const lotDocId = (block: number, number: string): string => `blk${block}-lot${number}`;

/** Why the Add a lot form cannot be saved yet, or null. Strings: they are the form's raw inputs. */
export function newLotProblem(form: { block: string; number: string; areaSqm: string }): string | null {
  if (!/^[1-9]\d*$/.test(form.block.trim())) return 'Enter the block number.';
  if (!/^[0-9A-Za-z]+(-[0-9A-Za-z]+)*$/.test(form.number.trim())) return 'Enter the lot number, for example 12 or 12-A.';
  const area = Number(form.areaSqm);
  if (!form.areaSqm.trim() || !Number.isFinite(area) || area <= 0) return 'Enter the lot area in square metres.';
  return null;
}
