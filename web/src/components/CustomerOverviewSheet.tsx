'use client';

import type { ReactNode } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet';
import { DomainStatus } from './DomainStatus';
import { JoinedDate } from './JoinedDate';
import { RecordDates } from './RecordDates';
import { formatDate } from '@/lib/dateFormat';
import { formatAppointmentTime } from '@/lib/appointments';
import type { customerOverview } from '@/lib/customerOverview';
import type { AppointmentRecord } from '@/lib/appointments';
import type { InquiryRecord } from '@/lib/inquiries';
import type { FinancialTransactionRecord } from '@/lib/financial';
import type { AccountBalanceRecord } from '@/lib/accountBalanceShape';
import type { DocumentRequestRecord } from '@/lib/documentRequests';
import type { QuotationRecord } from '@/lib/quotations';
import { useMoneyFormatter } from '@/lib/moneyVisibility';

type Overview = ReturnType<
  typeof customerOverview<AppointmentRecord, InquiryRecord, FinancialTransactionRecord, AccountBalanceRecord, DocumentRequestRecord, QuotationRecord>
>;

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="border-t border-border pt-4">
      <h3 className="text-sm font-semibold">
        {title} <span className="figure text-muted-foreground">({count})</span>
      </h3>
      {count === 0 ? <p className="mt-2 text-sm text-muted-foreground">None on record.</p> : <ul className="mt-2 space-y-3">{children}</ul>}
    </section>
  );
}

/**
 * The Director's VIEW-ONLY look at one customer (mock defense 2026-10-21, M3). Every list comes from
 * the dashboard's live listeners, so it changes while it is open. There are no actions here on
 * purpose: the accountant is the one who changes customer records (Bench, 2026-10-21).
 */
export function CustomerOverviewSheet({
  customer,
  overview,
  onClose,
}: {
  customer: { id: string; name: string; email: string; archived?: boolean; createdAt?: unknown; joinDate?: unknown } | null;
  overview: Overview | null;
  onClose: () => void;
}) {
  // Respondent feedback 2026-10-27 (item 10): hidden until the header's eye switch shows amounts.
  const money = useMoneyFormatter();
  const balance = overview?.balance;
  return (
    <Sheet open={customer !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {customer && overview ? (
          <>
            <SheetHeader>
              <SheetTitle>{customer.name}</SheetTitle>
              <SheetDescription>{customer.email} · view only</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6">
              <div className="flex items-center justify-between gap-3">
                <JoinedDate record={customer} />
                <DomainStatus domain="account" status={customer.archived ? 'archived' : 'active'} label={customer.archived ? 'Archived' : 'Active'} />
              </div>

              <section className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Total paid</p>
                  <p className="figure">{money(balance?.totalPaid ?? 0)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Still due</p>
                  <p className="figure">{money(balance?.totalDue ?? 0)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Monthly due</p>
                  <p className="figure">{money(balance?.monthlyDue ?? 0)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Next payment</p>
                  <p className="figure">{balance?.nextPaymentDate ? formatDate(balance.nextPaymentDate) : '—'}</p>
                </div>
              </section>

              <Section title="Appointments" count={overview.appointments.length}>
                {overview.appointments.map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{a.type ?? 'Appointment'} · {a.propertyName || 'No property'}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="figure">{formatDate(a.date)}</span> at {formatAppointmentTime(a.time)}
                      </p>
                    </div>
                    <DomainStatus domain="appointment" status={a.status} />
                  </li>
                ))}
              </Section>

              <Section title="Inquiries" count={overview.inquiries.length}>
                {overview.inquiries.map((i) => (
                  <li key={i.id} className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm">{i.message}</p>
                      <RecordDates record={i} />
                    </div>
                    <DomainStatus domain="inquiry" status={i.status} />
                  </li>
                ))}
              </Section>

              <Section title="Transactions" count={overview.transactions.length}>
                {overview.transactions.map((t) => (
                  <li key={t.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="capitalize">{t.type} · {t.propertyName || 'No property linked'}</p>
                      <p className="text-xs text-muted-foreground figure">{formatDate(t.processedAt ?? t.createdAt)}</p>
                    </div>
                    <p className="figure shrink-0 whitespace-nowrap">{money(Math.abs(t.amount))}</p>
                  </li>
                ))}
              </Section>

              <Section title="Quotations" count={overview.quotations.length}>
                {overview.quotations.map((q) => (
                  <li key={q.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p>{q.propertyName || 'Property'}</p>
                      <p className="text-xs text-muted-foreground figure">{money(q.totalPrice)}</p>
                    </div>
                    <DomainStatus domain="quotation" status={q.status} />
                  </li>
                ))}
              </Section>

              <Section title="Document requests" count={overview.documents.length}>
                {overview.documents.map((d) => (
                  <li key={d.id} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p>{d.documentType}</p>
                      <RecordDates record={d} />
                    </div>
                    <DomainStatus domain="request" status={d.status} />
                  </li>
                ))}
              </Section>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
