'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { COMPANY_NAME, COMPANY_EMAIL, COMPANY_PRIMARY_OFFICE } from '@/lib/companyInfo';
import { statementOverview, type Statement } from '@/lib/statement';

/**
 * The account statement as a printable page (respondent feedback 2026-10-27, item 19): opened only
 * after `ReauthDialog`, saved with the browser's own "Save as PDF". Same isolation as
 * `QuotationPrintView`: a portal under <body> plus <body data-printing="statement">, so print CSS
 * hides the app and shows only this.
 *
 * Every page carries the watermark (who exported it and when): a fixed element repeats on each
 * printed page, and the same line is printed in the footer so it survives a printer that drops faint
 * backgrounds.
 */
export function StatementPrintView({ statements, stamp, onDone }: { statements: readonly Statement[]; stamp: string; onDone: () => void }) {
  const printedRef = useRef(false);

  useEffect(() => {
    document.body.dataset.printing = 'statement';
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

  return createPortal(
    <div id="statement-print-root" className="hidden bg-white p-10 font-sans text-black" data-testid="statement-print">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden"
        style={{ zIndex: 0 }}
      >
        <p className="whitespace-nowrap text-2xl font-semibold" style={{ transform: 'rotate(-30deg)', opacity: 0.12 }}>
          {stamp}
        </p>
      </div>
      <div className="relative" style={{ zIndex: 1 }}>
        {statements.length > 1 ? (
          <section>
            <h1 className="text-xl font-bold">{COMPANY_NAME}</h1>
            <h2 className="mt-2 text-lg font-bold uppercase tracking-wide">Customer Financial Summary</h2>
            <p className="text-sm">{statements.length} customers. Each customer&apos;s statement follows.</p>
            <table className="mt-4 w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-black">
                  <th className="py-1.5 text-left">Customer</th>
                  <th className="py-1.5 text-right">Total paid</th>
                  <th className="py-1.5 text-right">Total due</th>
                  <th className="py-1.5 text-right">Available balance</th>
                </tr>
              </thead>
              <tbody>
                {statementOverview(statements).map((row, index) => (
                  <tr key={`${row.customerName}-${index}`} className="border-b border-black/30">
                    <td className="py-1.5">{row.customerName}</td>
                    <td className="figure py-1.5 text-right">{row.totalPaid}</td>
                    <td className="figure py-1.5 text-right">{row.totalDue}</td>
                    <td className="figure py-1.5 text-right">{row.availableBalance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
        {statements.map((statement, statementIndex) => (
        <section key={`${statement.customerName}-${statementIndex}`} style={statements.length > 1 ? { breakBefore: 'page' } : undefined}>
        <header className="border-b-2 border-black pb-4">
          <h1 className="text-xl font-bold">{COMPANY_NAME}</h1>
          <p className="text-sm">{COMPANY_PRIMARY_OFFICE.label}: {COMPANY_PRIMARY_OFFICE.addressLines.join(', ')}</p>
          <p className="text-sm">Email: {COMPANY_EMAIL}</p>
        </header>

        <h2 className="mt-6 text-lg font-bold uppercase tracking-wide">Account Statement</h2>
        <p className="mt-2 text-sm">
          <span className="font-semibold">Customer:</span> {statement.customerName}
          {statement.customerEmail ? ` (${statement.customerEmail})` : ''}
        </p>

        <table className="mt-4 w-full border-collapse text-sm">
          <tbody>
            {statement.summary.map((row) => (
              <tr key={row.label} className="border-b border-black/30">
                <td className="py-1.5 pr-4">{row.label}</td>
                <td className="figure py-1.5 text-right font-semibold">{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {statement.schedules.length > 0 ? (
          <>
            <h3 className="mt-6 font-bold">Payment schedules</h3>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-black">
                  <th className="py-1.5 text-left">Property</th>
                  <th className="py-1.5 text-right">Monthly</th>
                  <th className="py-1.5 text-right">Term</th>
                  <th className="py-1.5 text-right">Total payable</th>
                </tr>
              </thead>
              <tbody>
                {statement.schedules.map((s, index) => (
                  <tr key={`${s.property}-${index}`} className="border-b border-black/30">
                    <td className="py-1.5">{s.property}</td>
                    <td className="figure py-1.5 text-right">{s.monthly}</td>
                    <td className="figure py-1.5 text-right">{s.term}</td>
                    <td className="figure py-1.5 text-right">{s.totalPayable}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        <h3 className="mt-6 font-bold">Transactions</h3>
        {statement.transactions.length === 0 ? (
          <p className="mt-2 text-sm">No transactions recorded.</p>
        ) : (
          <table className="mt-2 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-black">
                <th className="py-1.5 text-left">Date</th>
                <th className="py-1.5 text-left">Description</th>
                <th className="py-1.5 text-left">Property</th>
                <th className="py-1.5 text-left">Type</th>
                <th className="py-1.5 text-right">Amount</th>
                <th className="py-1.5 text-left pl-3">Reference</th>
              </tr>
            </thead>
            <tbody>
              {statement.transactions.map((t, index) => (
                <tr key={`${t.reference}-${index}`} className="border-b border-black/30">
                  <td className="figure py-1.5 pr-2">{t.date}</td>
                  <td className="py-1.5 pr-2">{t.description}</td>
                  <td className="py-1.5 pr-2">{t.property}</td>
                  <td className="py-1.5 pr-2">{t.type}</td>
                  <td className="figure py-1.5 text-right">{t.amount}</td>
                  <td className="figure py-1.5 pl-3">{t.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <footer className="mt-8 border-t border-black/40 pt-3 text-xs">
          <p>{stamp}</p>
          <p>This statement is a copy of the records in PHILVIEW for the customer named above. It is not a receipt.</p>
        </footer>
        </section>
        ))}
      </div>
    </div>,
    document.body,
  );
}
