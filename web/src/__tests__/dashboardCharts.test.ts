import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The 2026-09-26 UI audit found "Appointments per month" dipping BELOW zero between two months:
 * `type="monotone"` interpolates a smooth curve through the points, and a count series with a 0
 * next to a 2 overshoots under the axis. A chart that draws a negative count is stating something
 * false, so line series are straight segments and every value axis starts at zero.
 */
const src = readFileSync(join(process.cwd(), 'src/components/DashboardCharts.tsx'), 'utf8');
const SMOOTHED = /type="(monotone|natural|basis|cardinal|catmullRom|bump)\w*"/;

describe('DashboardCharts never draws a count below zero', () => {
  it('the smoothing pattern matches a smoothed series (control)', () => {
    expect(SMOOTHED.test('<Line type="monotone" dataKey="value" />')).toBe(true);
  });

  it('no line series is smoothed', () => {
    expect(SMOOTHED.test(src)).toBe(false);
  });

  it('every numeric value axis is floored at zero', () => {
    // Value axes: the vertical YAxis of the line/currency charts and the horizontal number XAxis
    // of the bar chart. Category axes (the labels) are exempt.
    const valueAxes = src.match(/<(YAxis|XAxis)\b[\s\S]*?(\/>|>)/g)?.filter((a) => !/type="category"|dataKey="label"/.test(a)) ?? [];
    expect(valueAxes.length).toBeGreaterThan(0);
    for (const axis of valueAxes) expect(axis).toMatch(/domain=\{\[0,/);
  });
});
