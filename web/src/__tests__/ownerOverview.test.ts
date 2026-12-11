import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * QA #3 removed the Owner's System Overview cards because the KPI strip and the charts repeat them.
 * One thing they carried was repeated nowhere: the staff split by role. Scope 7.1 lists broker,
 * accountant and marketing coordinator accounts as separate items of the Owner's overview, and the
 * strip showed only their sum (QA #3 review). No DOM in this suite, so the tile is pinned as source.
 */
const owner = readFileSync(
  join(process.cwd(), 'src', 'components', 'dashboards', 'CompanyOwnerDashboard.tsx'),
  'utf8'
);
const tileStart = owner.indexOf('>Staff Accounts</p>');
const tile = owner.slice(tileStart, owner.indexOf('</button>', tileStart));

describe("the Owner's Staff Accounts tile (QA #3 review)", () => {
  it('finds the tile (control: the slice holds the total)', () => {
    expect(tileStart).toBeGreaterThan(-1);
    expect(tile).toContain('roleCounts.brokers + roleCounts.accountants + roleCounts.marketing');
  });

  it('shows each staff role as its own figure, not only the sum', () => {
    for (const [label, key] of [
      ['Broker', 'brokers'],
      ['Accountant', 'accountants'],
      ['Marketing', 'marketing'],
    ]) {
      expect(tile, label).toMatch(
        new RegExp(`${label}\\s*(?:\\{' '\\})?\\s*<span className="figure">\\{roleCounts\\.${key}\\}</span>`)
      );
    }
    // The old sub-line named the three roles and counted none of them.
    expect(tile).not.toContain('Broker / Accountant / Marketing');
  });
});
