import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL, filterList, matchesSearch, roleSectionTitle, sortStaffByRole } from '@/lib/listFilter';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

describe('matchesSearch', () => {
  it('needs every word, in any order and case', () => {
    expect(matchesSearch('James Gacis Tierra Vista Consultation', 'vista james')).toBe(true);
    expect(matchesSearch('James Gacis Tierra Vista', 'vista oakwood')).toBe(false);
  });

  it('an empty query matches everything', () => {
    expect(matchesSearch('anything', '   ')).toBe(true);
  });
});

describe('filterList', () => {
  const rows = [
    { name: 'Tierra Vista', status: 'Available', type: 'House and Lot' },
    { name: 'Villa Hasen', status: 'Sold', type: 'House and Lot' },
    { name: 'Lot 9', status: 'Available', type: 'Lot' },
  ];
  const filters = [
    { label: 'statuses', options: ['Available', 'Reserved', 'Sold'], get: (r: (typeof rows)[number]) => r.status },
    { label: 'types', options: ['House and Lot', 'Lot'], get: (r: (typeof rows)[number]) => r.type },
  ];

  it('applies the search and every filter together', () => {
    expect(filterList(rows, '', (r) => r.name, filters, ['Available', 'House and Lot']).map((r) => r.name)).toEqual(['Tierra Vista']);
    expect(filterList(rows, 'lot', (r) => r.name, filters, [ALL, ALL]).map((r) => r.name)).toEqual(['Lot 9']);
  });

  it('"all" filters nothing, and a missing selection counts as "all"', () => {
    expect(filterList(rows, '', (r) => r.name, filters, [ALL])).toHaveLength(3);
  });
});

describe('staff grouped by role (QC-1, Bench: group by role)', () => {
  it('sorts by rank, then active before archived, then name A-Z, without mutating', () => {
    const staff = [
      { name: 'zed', role: 'marketing' },
      { name: 'Brokerone', role: 'broker', archived: true },
      { name: 'amy', role: 'broker' },
      { name: 'Accountantone', role: 'accountant' },
      { name: 'Dir', role: 'director' },
      { name: 'odd', role: 'janitor' },
    ];
    const before = staff.map((s) => s.name);
    expect(sortStaffByRole(staff).map((s) => s.name)).toEqual(['Dir', 'Accountantone', 'amy', 'Brokerone', 'zed', 'odd']);
    expect(staff.map((s) => s.name)).toEqual(before);
  });

  it('names each section', () => {
    expect(roleSectionTitle('marketing')).toBe('Marketing coordinators');
    expect(roleSectionTitle('unknown')).toBe('Other staff');
  });

  it('the Director lists use the searchable paged list; the Owner home list keeps its preview with status', () => {
    const director = source('src/components/dashboards/DirectorDashboard.tsx');
    for (const items of ['appointments', 'properties', 'interiors', 'myStaffAccountRequests', 'sortStaffByRole(staff)']) {
      expect(director).toContain(`items={${items}}`);
    }
    const owner = source('src/components/dashboards/CompanyOwnerDashboard.tsx');
    expect(owner).toMatch(/<ExpandableList\s+items=\{sortStaffByRole\(staffAccounts\)\}/);
    expect(owner).toMatch(/DomainStatus domain="account" status=\{staff\.archived/);
  });
});
