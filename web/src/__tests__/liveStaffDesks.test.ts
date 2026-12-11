import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/lib/firebaseClient', () => ({ db: {}, auth: {} }));

import { REPLY_KEEPS_OPEN } from '@/lib/inquiries';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

/**
 * Team QA 2026-10-27 (Gacis): the broker and marketing desks loaded their records ONCE, so a booking
 * made through Philip or a customer's reply needed a refresh (QC-7, QC-13); and "Send Response"
 * resolved the inquiry, so it left the desk's list mid-conversation (QC-8).
 */
describe('staff desks are live and a reply keeps the inquiry open', () => {
  it.each(['BrokerDashboard', 'MarketingCoordinatorDashboard'])('%s streams inquiries and appointments', (name) => {
    const dashboard = source(`src/components/dashboards/${name}.tsx`);
    expect(dashboard).toMatch(/subscribeInquiries\(/);
    expect(dashboard).toMatch(/subscribeAllAppointments\(/);
    expect(dashboard).not.toMatch(/fetchInquiries\(\)|fetchAllAppointments\(\)/);
  });

  it('the broker streams the listings too', () => {
    expect(source('src/components/dashboards/BrokerDashboard.tsx')).toMatch(/subscribeProperties\(/);
  });

  it('the marketing desk never starts from sample records', () => {
    expect(source('src/components/dashboards/MarketingCoordinatorDashboard.tsx')).not.toMatch(/mockInquiries|mockAppointments/);
  });

  it('Send Response leaves the inquiry In Progress on every desk; Mark Resolved still resolves', () => {
    expect(REPLY_KEEPS_OPEN).toBe('In Progress');
    for (const name of ['BrokerDashboard', 'MarketingCoordinatorDashboard', 'AccountantDashboard']) {
      const dashboard = source(`src/components/dashboards/${name}.tsx`);
      // Staff QA 2026-10-28: the reply is what was typed, never a placeholder (staffQa20261028.test.ts).
      expect(dashboard).toMatch(/sendInquiryResponse\(selectedInquiry, responseText\.trim\(\), REPLY_KEEPS_OPEN\)/);
      // Mark Resolved passes no status, so it takes the default, Resolved.
      expect(dashboard).toMatch(/sendInquiryResponse\(inquiry, inquiry\.response \?\? 'Marked resolved'\)/);
    }
  });
});
