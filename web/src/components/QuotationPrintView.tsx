'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { QuotationRecord } from '@/lib/quotations';
import { COMPANY_NAME, COMPANY_PRIMARY_OFFICE, COMPANY_EMAIL } from '@/lib/companyInfo';
import { QUOTATION_DISCLAIMER_LINES } from '@/lib/knowledgeBase';
import { formatCurrency } from '@/lib/currency';

interface QuotationPrintViewProps {
  quotation: QuotationRecord;
  /** Called after the print dialog has been handed the page (or on unmount). */
  onDone: () => void;
}

const formatDate = (value?: Date | null) => {
  if (!value) return '—';
  try {
    return new Intl.DateTimeFormat('en-PH', { dateStyle: 'long' }).format(value);
  } catch {
    return value.toDateString();
  }
};

/**
 * Print-only rendering of a quotation. Mounting this component tags
 * `document.body` with `data-printing="quotation"` (globals.css hides every
 * other body child under `@media print` while it is set) and opens the
 * browser's print dialog, from which the customer can print or save as PDF.
 *
 * Deliberately NOT a legal document (scope §14 excludes automated legal
 * document issuance) — it reprints the in-app presentation figures with the
 * official FAQ disclaimer stamped on it.
 *
 * Colors are hardcoded black-on-white on purpose, breaking the usual
 * theme-token rule: printers drop backgrounds, so dark-mode tokens would
 * produce near-white text on white paper.
 */
export function QuotationPrintView({ quotation, onDone }: QuotationPrintViewProps) {
  const printedRef = useRef(false);

  useEffect(() => {
    document.body.dataset.printing = 'quotation';
    // Let the portal paint before opening the dialog so the snapshot has content.
    const timer = window.setTimeout(() => {
      if (!printedRef.current) {
        printedRef.current = true;
        window.print();
        onDone();
      }
    }, 60);
    return () => {
      window.clearTimeout(timer);
      delete document.body.dataset.printing;
    };
  }, [onDone]);

  const statusLabel =
    quotation.status === 'sent'
      ? 'Awaiting response'
      : quotation.status === 'accepted'
        ? 'Accepted'
        : 'Declined';

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Total Price', value: formatCurrency(quotation.totalPrice) },
    {
      label: `Down Payment (${quotation.downPaymentPercentage}%)`,
      value: formatCurrency(quotation.downPayment),
    },
    { label: 'Loan Amount', value: formatCurrency(quotation.loanAmount) },
    { label: 'Interest Rate', value: `${quotation.interestRate}% per annum` },
    { label: 'Term', value: `${quotation.termMonths} months` },
    {
      label: 'Estimated Monthly Amortization',
      value: formatCurrency(quotation.estimatedMonthlyAmortization),
    },
    {
      label: 'Estimated Total Interest',
      value: formatCurrency(quotation.estimatedTotalInterest),
    },
    {
      // Q19: the loan plus its interest (quotations.ts) — excludes the down payment.
      label: 'Estimated Total Amortization',
      value: formatCurrency(quotation.estimatedTotalPayable),
    },
  ];

  return createPortal(
    <div id="quotation-print-root" className="hidden bg-white p-10 font-sans text-black">
      <header className="border-b-2 border-black pb-4">
        <h1 className="text-xl font-bold">{COMPANY_NAME}</h1>
        <p className="text-sm">
          {COMPANY_PRIMARY_OFFICE.label}: {COMPANY_PRIMARY_OFFICE.addressLines.join(', ')}
        </p>
        {COMPANY_PRIMARY_OFFICE.hotline ? (
          <p className="text-sm">{COMPANY_PRIMARY_OFFICE.hotline}</p>
        ) : null}
        <p className="text-sm">Email: {COMPANY_EMAIL}</p>
      </header>

      <h2 className="mt-6 text-lg font-bold uppercase tracking-wide">Price Quotation</h2>
      <div className="mt-2 text-sm">
        <p>Reference: {quotation.id}</p>
        <p>Date issued: {formatDate(quotation.createdAt)}</p>
        <p>Valid until: {formatDate(quotation.validUntil)}</p>
        <p>Status: {statusLabel}</p>
      </div>

      <div className="mt-4 text-sm">
        <p>
          <span className="font-semibold">Prepared for:</span>{' '}
          {quotation.customerName || 'Valued customer'}
          {quotation.customerEmail ? ` (${quotation.customerEmail})` : ''}
        </p>
        <p>
          <span className="font-semibold">Property:</span>{' '}
          {quotation.propertyName || 'Property'}
          {quotation.propertyType ? ` — ${quotation.propertyType}` : ''}
        </p>
        {quotation.createdByName ? (
          <p>
            <span className="font-semibold">Prepared by:</span> {quotation.createdByName}
          </p>
        ) : null}
      </div>

      {/* The one surface in the app that is unambiguously a financial document, and the
          textbook case for the `figure` utility: eight values in a single right-aligned
          column, six of them peso amounts of differing magnitude. Tabular digits are what
          make the pesos, the centavos and the thousands separators stack on the printed
          page instead of drifting row to row -- which is the whole reason IBM Plex Mono is
          in the type stack. `text-right` is already here and is the other half: mono lines
          the digits up by width, right-alignment lines the decimal points up. */}
      <table className="mt-6 w-full border-collapse text-sm">
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-black/30">
              <td className="py-2 pr-4">{row.label}</td>
              <td className="figure py-2 text-right font-semibold">{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {quotation.notes ? (
        <p className="mt-4 text-sm">
          <span className="font-semibold">Notes:</span> {quotation.notes}
        </p>
      ) : null}

      <footer className="mt-8 border-t border-black pt-4 text-xs">
        {QUOTATION_DISCLAIMER_LINES.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p>This quotation is not a contract or legal document.</p>
        <p className="mt-2">Generated on {formatDate(new Date())} via Philview.</p>
      </footer>
    </div>,
    document.body
  );
}
