import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { boundingBox, isPointInPolygon, type LotPoint } from '@/lib/lotGeometry';
import { lotDocId, newLotProblem, traceLotCell, type PlanPixels } from '@/lib/lotTrace';

/** A white sheet with black rectangles drawn on it. */
function sheet(width: number, height: number, boxes: Array<[number, number, number, number]>, solid: Array<[number, number, number, number]> = []): PlanPixels {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const ink = (x: number, y: number) => data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  for (const [x0, y0, x1, y1] of boxes) {
    for (let x = x0; x <= x1; x += 1) { ink(x, y0); ink(x, y1); }
    for (let y = y0; y <= y1; y += 1) { ink(x0, y); ink(x1, y); }
  }
  for (const [x0, y0, x1, y1] of solid) {
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) ink(x, y);
  }
  return { data, width, height };
}

describe('traceLotCell', () => {
  const cell: [number, number, number, number] = [100, 100, 200, 180];

  it('finds the outline of the enclosed cell that was clicked', () => {
    const trace = traceLotCell(sheet(400, 300, [cell]), [150 / 400, 140 / 300]);
    if (!trace.ok) throw new Error(trace.reason);
    const box = boundingBox({ points: trace.points });
    expect(box.minX).toBeCloseTo(101 / 400, 2);
    expect(box.maxX).toBeCloseTo(199 / 400, 2);
    expect(box.minY).toBeCloseTo(101 / 300, 2);
    expect(box.maxY).toBeCloseTo(179 / 300, 2);
    expect(trace.points.length).toBeLessThan(12);
  });

  it('sees past a printed digit: a click on it still finds the lot, and the digit leaves no hole', () => {
    const digit: [number, number, number, number] = [140, 130, 160, 150];
    const trace = traceLotCell(sheet(400, 300, [cell, digit]), [150 / 400, 140 / 300]);
    if (!trace.ok) throw new Error(trace.reason);
    expect(isPointInPolygon([150 / 400, 140 / 300], { points: trace.points })).toBe(true);
    expect(boundingBox({ points: trace.points }).maxX).toBeCloseTo(199 / 400, 2);
  });

  it('refuses an open area, so a road or the margin never becomes a lot', () => {
    const trace = traceLotCell(sheet(400, 300, [cell]), [20 / 400, 20 / 300]);
    expect(trace).toMatchObject({ ok: false });
  });

  it('refuses a click far from any paper, such as inside solid ink', () => {
    const trace = traceLotCell(sheet(400, 300, [], [[0, 0, 399, 299]]), [0.5, 0.5]);
    expect(trace).toMatchObject({ ok: false });
  });

  it('matches the 16 lots PMDI marked, on the real plan image', async () => {
    const { data, info } = await sharp(join(process.cwd(), 'public/lot-plan.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels: PlanPixels = { data, width: info.width, height: info.height };
    const { lots } = JSON.parse(readFileSync(join(process.cwd(), 'scripts/data/lots.json'), 'utf8')) as { lots: Array<{ centroid: LotPoint; points: LotPoint[] }> };
    const inBoth = lots.map((lot) => {
      const trace = traceLotCell(pixels, lot.centroid);
      if (!trace.ok) return 0;
      const box = boundingBox({ points: lot.points });
      let agree = 0;
      let total = 0;
      for (let x = box.minX; x <= box.maxX; x += (box.maxX - box.minX) / 40) {
        for (let y = box.minY; y <= box.maxY; y += (box.maxY - box.minY) / 40) {
          const a = isPointInPolygon([x, y], { points: lot.points });
          const b = isPointInPolygon([x, y], { points: trace.points });
          if (a || b) total += 1;
          if (a && b) agree += 1;
        }
      }
      return agree / total;
    });
    expect(lots).toHaveLength(16);
    // Lot 8-8 scores 0.79 (the block's printed circle cuts into that cell), which is why the dialog previews every outline.
    const worstFirst = [...inBoth].sort((a, b) => a - b);
    expect(worstFirst[0]).toBeGreaterThan(0.75);
    expect(worstFirst[1]).toBeGreaterThan(0.9);
  }, 30000);
});

describe('newLotProblem', () => {
  const good = { block: '8', number: '12-A', areaSqm: '180' };

  it('accepts a block, a lot number and an area', () => {
    expect(newLotProblem(good)).toBeNull();
  });

  it('names what is missing or wrong', () => {
    expect(newLotProblem({ ...good, block: '' })).toBe('Enter the block number.');
    expect(newLotProblem({ ...good, block: '0' })).toBe('Enter the block number.');
    expect(newLotProblem({ ...good, number: ' ' })).toMatch(/lot number/);
    expect(newLotProblem({ ...good, number: 'a/b' })).toMatch(/lot number/);
    expect(newLotProblem({ ...good, areaSqm: '' })).toMatch(/lot area/);
    expect(newLotProblem({ ...good, areaSqm: '-5' })).toMatch(/lot area/);
  });
});

describe('lotDocId', () => {
  it('matches the id seed-lots.js gives the same lot', () => {
    expect(lotDocId(14, '13')).toBe('blk14-lot13');
    expect(readFileSync(join(process.cwd(), 'scripts/seed-lots.js'), 'utf8')).toContain('`blk${lot.block}-lot${lot.number}`');
  });
});
