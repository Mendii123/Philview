import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatCurrency } from '@/lib/currency';
import { formatMoney, MASKED_AMOUNT } from '@/lib/moneyVisibility';

const source = (relativePath: string) => readFileSync(join(process.cwd(), relativePath), 'utf8');

/** Respondent feedback 2026-10-27 (Ken Ryan Calvez): items 10 and 11. */
describe('money display', () => {
  it('always shows two decimals (item 11)', () => {
    expect(formatCurrency(70.7)).toBe('PHP 70.70');
    expect(formatCurrency(0)).toBe('PHP 0.00');
    expect(formatCurrency(744_461.4)).toBe('PHP 744,461.40');
    expect(formatCurrency(12_520_000)).toBe('PHP 12,520,000.00');
    expect(formatCurrency(1.005)).toMatch(/^PHP 1\.0[01]$/);
  });

  it('masks every amount until shown (item 10)', () => {
    expect(MASKED_AMOUNT).toBe('PHP ******');
    expect(formatMoney(234_142.43, false)).toBe('PHP ******');
    expect(formatMoney(234_142.43, true)).toBe('PHP 234,142.43');
  });

  it('the dashboards and the financial components follow the switch; printouts and listing prices do not', () => {
    for (const name of ['AccountantDashboard', 'ClientDashboard', 'CompanyOwnerDashboard', 'DirectorDashboard']) {
      expect(source(`src/components/dashboards/${name}.tsx`)).toContain('const formatPeso = useMoneyFormatter();');
    }
    for (const name of ['MyPropertiesPage', 'CustomerOverviewSheet', 'DashboardCharts', 'SchedulePaymentDialog', 'PaymentPlanPreview']) {
      expect(source(`src/components/${name}.tsx`)).toContain('const money = useMoneyFormatter();');
    }
    // A printed quotation of stars is useless; a public price is not private.
    expect(source('src/components/QuotationPrintView.tsx')).not.toMatch(/useMoneyFormatter/);
    expect(source('src/components/PropertyCard.tsx')).not.toMatch(/useMoneyFormatter/);
  });

  it('the header carries the eye switch and sign-out hides amounts again', () => {
    expect(source('src/components/Navigation.tsx')).toContain('<AmountsToggle />');
    expect(source('src/lib/useAuthSession.ts')).toMatch(/hideAmounts\(\);/);
  });
});
