import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DASHBOARD_PREVIEW_ROWS, previewSlice } from '@/lib/previewList';

/**
 * QA #5 (Bench, 2026-10-01): long staff-dashboard lists show four rows, then "Show all (N)" /
 * "Show fewer", expanding in place.
 */
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const src = (...path: string[]) => readFileSync(join(process.cwd(), 'src', ...path), 'utf8');

describe('previewSlice', () => {
  it('shows four rows by default', () => {
    expect(DASHBOARD_PREVIEW_ROWS).toBe(4);
    const slice = previewSlice(range(12), false);
    expect(slice.visible).toEqual([0, 1, 2, 3]);
    expect(slice).toMatchObject({ total: 12, hiddenCount: 8, collapsible: true });
  });

  it('expanded shows every row, in order', () => {
    const slice = previewSlice(range(12), true);
    expect(slice.visible).toEqual(range(12));
    expect(slice).toMatchObject({ total: 12, hiddenCount: 0, collapsible: true });
  });

  it('a list that fits offers no toggle, collapsed or not', () => {
    for (const n of [0, 1, 4]) {
      for (const expanded of [false, true]) {
        const slice = previewSlice(range(n), expanded);
        expect(slice.visible).toEqual(range(n));
        expect(slice.collapsible).toBe(false);
        expect(slice.hiddenCount).toBe(0);
      }
    }
  });

  it('five rows is the first length that collapses', () => {
    expect(previewSlice(range(5), false)).toMatchObject({ visible: [0, 1, 2, 3], hiddenCount: 1, collapsible: true });
  });

  it('a non-finite limit shows everything -- how a typed search opts out', () => {
    expect(previewSlice(range(9), false, Number.POSITIVE_INFINITY)).toMatchObject({
      visible: range(9),
      collapsible: false,
    });
  });

  it('honours an explicit limit, flooring and clamping it', () => {
    expect(previewSlice(range(6), false, 2.9).visible).toEqual([0, 1]);
    expect(previewSlice(range(3), false, -1)).toMatchObject({ visible: [], hiddenCount: 3, collapsible: true });
  });

  it('never mutates or aliases the input', () => {
    const items = range(6);
    const slice = previewSlice(items, true);
    expect(slice.visible).not.toBe(items);
    expect(items).toEqual(range(6));
  });
});

describe('ExpandableList', () => {
  const component = src('components', 'ExpandableList.tsx');

  it('slices through previewSlice and is a real disclosure button', () => {
    expect(component).toMatch(/previewSlice\(/);
    expect(component).toMatch(/aria-expanded=\{expanded\}/);
    expect(component).toMatch(/aria-controls=\{listId\}/);
    expect(component).toMatch(/<Button\b[\s\S]*?type="button"/);
  });

  it('says "Show all (N)" / "Show fewer", with the count set as a figure', () => {
    expect(component).toMatch(/Show all<span className="sr-only"> \{label\}<\/span> \(<span className="figure">\{total\}<\/span>\)/);
    expect(component).toMatch(/Show fewer/);
  });
});

describe('the staff dashboards use it, and no longer hard-cap their home lists', () => {
  const owner = src('components', 'dashboards', 'CompanyOwnerDashboard.tsx');
  const director = src('components', 'dashboards', 'DirectorDashboard.tsx');
  const broker = src('components', 'dashboards', 'BrokerDashboard.tsx');
  const accountant = src('components', 'dashboards', 'AccountantDashboard.tsx');

  const CASES: Array<[name: string, source: string, items: string[]]> = [
    ['Owner', owner, ['directors', 'sortStaffByRole\\(staffAccounts\\)', 'customers', 'availableProperties', 'appointments', 'properties']],
    ['Director', director, ['inquiriesNewFirst', 'activeClients', 'availableProperties']],
    ['Broker', broker, ['filteredDashboardClients', 'filteredDashboardProperties']],
    ['Accountant', accountant, ['dashboardFilteredClients', 'dashboardFilteredTransactions', 'dashboardFilteredSchedules']],
  ];

  for (const [name, source, items] of CASES) {
    for (const expr of items) {
      it(`${name}: ${expr} renders through ExpandableList`, () => {
        expect(source).toMatch(new RegExp(`<ExpandableList\\s+items=\\{${expr}\\}`));
      });
    }
  }

  // Mock defense 2026-10-21: Recent Activities pages through the whole feed instead.
  it('Owner and Director: recentActivities renders through PagedList', () => {
    expect(owner).toMatch(/<PagedList\s+items=\{recentActivities\}/);
    expect(director).toMatch(/<PagedList\s+items=\{recentActivities\}/);
  });

  it('Director: the pending appointments list too', () => {
    expect(director).toMatch(/<ExpandableList\s+items=\{appointments\.filter\(\(a\) => a\.status === 'Pending'\)\}/);
  });

  it('no 5- or 6-row slice is left on any of those lists', () => {
    for (const source of [owner, director]) expect(source).not.toMatch(/\.slice\(0, [56]\)\.map\(/);
    expect(broker).not.toMatch(/return (clients|properties)\.slice\(0, 5\)/);
    expect(accountant).not.toMatch(/return (clients|financialTransactions|paymentSchedules)\.slice\(0, 5\)/);
  });

  it('a typed search still shows every match on Broker and Accountant', () => {
    expect(broker.match(/showAll=\{dashboardSearch\.trim\(\) !== ''\}/g)?.length).toBe(2);
    expect(accountant.match(/showAll=\{dashboardSearch\.trim\(\) !== ''\}/g)?.length).toBe(3);
  });
});
