'use client';

import React, { useId, useState } from 'react';
import { Calculator } from 'lucide-react';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { formatCurrency } from '@/lib/currency';
import { paymentPlanPreview } from '@/lib/paymentPlanPreview';
import { decimalInput } from '@/lib/numericInput';

/**
 * A housing-loan calculator for buyers (respondent feedback 2026-10-27, item 15, Mark Jayson Diaz).
 * The same arithmetic as the accountant's payment overview and the payment schedules themselves
 * (`paymentPlanPreview`), so an estimate here matches what a schedule on the same terms would show.
 *
 * It quotes no rate of its own: the rate and term are the buyer's to type, and the note under it says
 * the real terms come from Philstar's accountant (Philip and the site never invent a price or a policy).
 *
 * Team QA 2026-10-27 (batch 5): every field takes numbers only (`decimalInput`, so text never gets
 * in), and on a listing the price is the listing's own, shown read-only; only the Buyer's Guide,
 * which has no listing, asks for one.
 */
export function LoanCalculator({ price, title = 'Loan calculator' }: { price?: number; title?: string }) {
  const id = useId();
  const fixedPrice = typeof price === 'number' && price > 0 ? price : null;
  const [priceInput, setPriceInput] = useState('');
  const [downInput, setDownInput] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [yearsInput, setYearsInput] = useState('');

  const numeric = (value: string) => (value.trim() === '' ? Number.NaN : Number(value.replace(/,/g, '')));
  const base = fixedPrice ?? numeric(priceInput);
  const down = numeric(downInput);
  const rate = numeric(rateInput);
  const years = numeric(yearsInput);
  const downProblem = Number.isFinite(base) && Number.isFinite(down) && down > base ? 'The down payment cannot be more than the price.' : undefined;
  const rateProblem = Number.isFinite(rate) && rate > 100 ? 'Enter a yearly rate from 0 to 100%.' : undefined;
  const yearsProblem = Number.isFinite(years) && years < 1 ? 'Enter a term of at least 1 year.' : undefined;
  const plan = rateProblem || yearsProblem ? null : paymentPlanPreview({
    base,
    downPayment: down,
    interestRate: rate,
    termMonths: Number.isFinite(years) ? Math.round(years * 12) : Number.NaN,
  });

  const money = { maxIntegerDigits: 12, maxDecimals: 2 };
  const field = (
    key: string,
    label: string,
    value: string,
    set: (v: string) => void,
    limits: { maxIntegerDigits: number; maxDecimals: number },
    hint?: string,
    problem?: string,
  ) => (
    <div>
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Input
        id={`${id}-${key}`}
        inputMode={limits.maxDecimals > 0 ? 'decimal' : 'numeric'}
        value={value}
        onChange={(e) => set(decimalInput(e.target.value, limits))}
        aria-invalid={problem ? true : undefined}
        className="mt-1"
      />
      {problem ? (
        <p className="mt-1 text-xs text-destructive">{problem}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );

  return (
    <section aria-label={title} className="border border-border bg-card p-5" data-testid="loan-calculator">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Calculator className="h-5 w-5" aria-hidden="true" />
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Estimate a monthly amortization from a price, a down payment, a yearly interest rate and a term.</p>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {fixedPrice !== null ? (
          <div>
            <p className="text-sm font-medium">Property price (PHP)</p>
            <p className="figure mt-1 border border-border bg-muted px-3 py-2 text-sm" aria-label="Property price">{formatCurrency(fixedPrice)}</p>
            <p className="mt-1 text-xs text-muted-foreground">This listing&apos;s price.</p>
          </div>
        ) : (
          field('price', 'Property price (PHP)', priceInput, setPriceInput, money)
        )}
        {field('down', 'Down payment (PHP)', downInput, setDownInput, money, Number.isFinite(base) && base > 0 && Number.isFinite(down) ? `${Math.round((down / base) * 10000) / 100}% of the price` : undefined, downProblem)}
        {field('rate', 'Interest rate (% per year)', rateInput, setRateInput, { maxIntegerDigits: 3, maxDecimals: 2 }, 'Ask your bank or Philstar for the rate you qualify for.', rateProblem)}
        {field('years', 'Term (years)', yearsInput, setYearsInput, { maxIntegerDigits: 2, maxDecimals: 0 }, undefined, yearsProblem)}
      </div>
      {plan ? (
        <dl className="mt-5 space-y-1.5 text-sm">
          <div className="flex items-baseline justify-between gap-4 border-y border-border py-2 font-semibold">
            <dt>Monthly amortization ({plan.termMonths} months)</dt>
            <dd className="figure text-right text-base">{formatCurrency(plan.monthly)}</dd>
          </div>
          {([
            ['Amount financed', plan.financed],
            ['Total interest', plan.totalInterest],
            ['Total of monthly payments', plan.totalOfPayments],
            ['Total with down payment', plan.totalCost],
          ] as const).map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="figure text-right">{formatCurrency(value)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground">Fill in all four fields to see the monthly amortization.</p>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        An estimate only, not an offer or a loan approval. Your actual terms come from Philstar&apos;s accountant in a price quotation.
      </p>
    </section>
  );
}
