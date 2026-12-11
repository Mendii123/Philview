import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = (file: string) => readFileSync(join(process.cwd(), 'src/components/dashboards', file), 'utf8');

/**
 * Staff QA 2026-10-28: an empty "Send Response" on any desk sent the customer the placeholder
 * "Responded by broker" (accountant, marketing) as a real reply. A reply now needs text.
 */
describe('a staff reply to an inquiry needs words', () => {
  for (const file of ['BrokerDashboard.tsx', 'AccountantDashboard.tsx', 'MarketingCoordinatorDashboard.tsx']) {
    it(file, () => {
      const s = source(file);
      expect(s).not.toMatch(/responseText \|\| 'Responded by/);
      expect(s).toMatch(/sendInquiryResponse\(selectedInquiry, responseText\.trim\(\), REPLY_KEEPS_OPEN\)/);
      expect(s).toMatch(/disabled=\{staffMustWait \|\| !responseText\.trim\(\)\}/);
      expect(s).toMatch(/if \(!selectedInquiry \|\| !responseText\.trim\(\)\) return;/);
    });
  }
});

describe('staff QA 2026-10-28: layout and long lists', () => {
  it("the signed-in top bar never wraps, and a long role menu is set tighter", () => {
    const nav = readFileSync(join(process.cwd(), 'src/components/Navigation.tsx'), 'utf8');
    expect(nav).toMatch(/hidden xl:flex items-center gap-1 flex-nowrap min-w-0 flex-1 justify-end mr-2/);
    expect(nav).toMatch(/navItems\.length > 6 \? 'h-8 whitespace-nowrap px-2 text-\[13px\]'/);
  });

  it('Accountant Activity is searchable, filterable by type and paged on both pages', () => {
    const log = readFileSync(join(process.cwd(), 'src/components/AccountantActivityLog.tsx'), 'utf8');
    expect(log).toMatch(/<SearchablePagedList/);
    expect(log).toMatch(/label: 'types'/);
  });
});
