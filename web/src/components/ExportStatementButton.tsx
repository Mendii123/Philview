'use client';

import React, { useCallback, useState } from 'react';
import { FileDown } from 'lucide-react';
import { Button } from './ui/button';
import { ReauthDialog } from './ReauthDialog';
import { StatementPrintView } from './StatementPrintView';
import { buildStatement, exportStamp, type Statement } from '@/lib/statement';
import type { AccountBalanceRecord } from '@/lib/accountBalanceShape';
import type { FinancialTransactionRecord, PaymentScheduleRecord } from '@/lib/financial';

/**
 * "Export PDF" for an account statement (respondent feedback 2026-10-27, item 19, Ken Ryan Calvez):
 * confirm it's you first, then a print view watermarked with who exported it and when, saved through
 * the browser's "Save as PDF". Used by the customer's Balance page and the accountant's customer
 * workspace.
 */
export function ExportStatementButton({
  customerName,
  customerEmail,
  balance,
  transactions,
  schedules,
  exportedBy,
}: {
  customerName: string;
  customerEmail?: string;
  balance: AccountBalanceRecord | null;
  transactions: readonly FinancialTransactionRecord[];
  schedules: readonly PaymentScheduleRecord[];
  exportedBy: string;
}) {
  return (
    <ExportButton
      label="Export PDF"
      exportedBy={exportedBy}
      build={() => [buildStatement({ customerName, customerEmail, balance, transactions, schedules })]}
    />
  );
}

/** Every customer's statement in one PDF, after a one-page summary (team QA 2026-10-30). */
export function ExportAllStatementsButton({ build, exportedBy }: { build: () => Statement[]; exportedBy: string }) {
  return <ExportButton label="Export all statements" exportedBy={exportedBy} build={build} />;
}

function ExportButton({ label, build, exportedBy }: { label: string; build: () => Statement[]; exportedBy: string }) {
  const [askingReauth, setAskingReauth] = useState(false);
  const [printing, setPrinting] = useState<{ statements: Statement[]; stamp: string } | null>(null);
  const done = useCallback(() => setPrinting(null), []);

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setAskingReauth(true)}>
        <FileDown className="mr-1 h-4 w-4" aria-hidden="true" />
        {label}
      </Button>
      <ReauthDialog
        open={askingReauth}
        keepSession
        onOpenChange={setAskingReauth}
        description="Statements carry account figures, so confirm it's you before exporting. The PDF is marked with your name and the time."
        onConfirmed={() => setPrinting({ statements: build(), stamp: exportStamp(exportedBy, new Date()) })}
      />
      {printing ? <StatementPrintView statements={printing.statements} stamp={printing.stamp} onDone={done} /> : null}
    </>
  );
}
