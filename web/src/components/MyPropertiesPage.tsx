'use client';

import * as React from 'react';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { TitleBlock } from './TitleBlock';
import { StatusMark } from './StatusMark';
import { EmptyState } from './EmptyState';
import { Notice } from './Notice';
import { formatDate } from '@/lib/dateFormat';
import { paymentScheduleHue } from '@/lib/statusColors';
import { Home, ListChecks, Receipt } from 'lucide-react';
import type { MyPropertiesView, OwnedProperty } from '@/lib/myProperties';
import type { PurchaseProgress } from '@/lib/purchaseProgress';
import { PurchaseProgressSteps } from './PurchaseProgressSteps';
import { useMoneyFormatter } from '@/lib/moneyVisibility';

/**
 * The customer's post-purchase surface (§ financial transparency).
 *
 * **Balance answers "what do I owe PMDI?" and this answers "how does THIS house stand?"** They are
 * different questions and the second cannot be derived from the first: `accountBalances/{uid}` is a
 * single aggregate, so the moment a customer owns two properties a payment against one moves the
 * number that represents the other. Balance is unchanged and stays where it is.
 *
 * Rendered as a **numbered schedule** rather than a card grid, following the survey-drawing
 * direction: every figure is mono and right-aligned so amounts across properties line up in a
 * column the way they do on a plat, and status is the same square swatch the site plan draws.
 */

const statusLabel: Record<OwnedProperty['status'], string> = {
  paid: 'Fully paid',
  overdue: 'Overdue',
  'on-track': 'On track',
};

const statusHue: Record<OwnedProperty['status'], string> = {
  paid: paymentScheduleHue('paid'),
  overdue: paymentScheduleHue('overdue'),
  'on-track': paymentScheduleHue('active'),
};

function Figure({ value, className = '' }: { value: string; className?: string }) {
  return <span className={`figure tabular-nums ${className}`.trim()}>{value}</span>;
}

function Row({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-b-0">
      <span className={`text-sm ${emphasis ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>
        {label}
      </span>
      <Figure value={value} className={emphasis ? 'text-base font-semibold' : 'text-sm'} />
    </div>
  );
}


export function MyPropertiesPage({
  view,
  progress = [],
  onViewProperty,
  onOpenBalance,
  onBrowseProperties,
}: {
  view: MyPropertiesView;
  /** QA #22: the customer's purchase steps, one record per property (src/lib/purchaseProgress.ts). */
  progress?: PurchaseProgress[];
  onViewProperty?: (propertyId: string) => void;
  onOpenBalance?: () => void;
  /** The empty state's next step (Q87 L8). */
  onBrowseProperties?: () => void;
}) {
  // Respondent feedback 2026-10-27 (item 10): hidden until the header's eye switch shows amounts.
  const money = useMoneyFormatter();
  const { owned, unassignedTransactions, portfolio } = view;
  const progressByProperty = React.useMemo(() => new Map(progress.map((p) => [p.propertyId, p])), [progress]);
  // A purchase can be under way before any payment schedule exists (a reservation, or a cash buyer),
  // so its steps must show even with no owned-property card to sit in.
  const progressOnly = React.useMemo(
    () => progress.filter((p) => !owned.some((o) => o.propertyId === p.propertyId)),
    [progress, owned]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <TitleBlock
        eyebrow="Customer portal"
        // TitleBlock renders the <h1> itself -- passing one here nested a second, duplicate h1.
        heading="My Properties"
        meta={
          // `meta` renders inside a <p>, so this stays inline -- a <div> here is invalid HTML.
          owned.length > 0 ? (
            <>
              Total remaining{' '}
              <Figure value={money(portfolio.remainingBalance)} className="text-sm font-semibold" />
            </>
          ) : undefined
        }
      />

      {owned.length === 0 && progressOnly.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={Home}
            title="You have no properties yet."
            hint="Once Philstar records your purchase, the property and its payment schedule appear here with everything you have paid against it."
            action={
              onBrowseProperties ? <Button onClick={onBrowseProperties}>Browse Properties</Button> : undefined
            }
          />
        </div>
      ) : (
        <>
          {owned.length > 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">
            {portfolio.count === 1 ? '1 property' : `${portfolio.count} properties`}, each with its own
            payment schedule. Your overall account total stays on{' '}
            {onOpenBalance ? (
              <button type="button" className="underline underline-offset-2" onClick={onOpenBalance}>
                Balance
              </button>
            ) : (
              'Balance'
            )}
            .
          </p>
          ) : null}

          <div className="mt-6 space-y-6">
            {owned.map((p, index) => (
              <Card key={p.propertyId}>
                <CardContent className="p-0">
                  {/* Title block per property -- the schedule's row header. */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b p-5">
                    <div className="flex items-start gap-4">
                      <Figure
                        value={String(index + 1).padStart(2, '0')}
                        className="text-2xl text-muted-foreground"
                      />
                      <div>
                        <h2 className="text-lg font-semibold">{p.propertyName}</h2>
                        {p.propertyType ? (
                          <p className="text-sm text-muted-foreground">{p.propertyType}</p>
                        ) : null}
                        <div className="mt-2">
                          <StatusMark hue={statusHue[p.status]} label={statusLabel[p.status]} />
                        </div>
                      </div>
                    </div>
                    {onViewProperty ? (
                      <Button variant="outline" size="sm" onClick={() => onViewProperty(p.propertyId)}>
                        View listing
                      </Button>
                    ) : null}
                  </div>

                  {p.status === 'overdue' ? (
                    <div className="border-b p-5">
                      <Notice tone="error" role="alert" title="Payment overdue">
                        {p.overduePeriods === 1
                          ? '1 payment on this property is past its due date.'
                          : `${p.overduePeriods} payments on this property are past their due date.`}{' '}
                        Contact your accountant to settle it — Philview does not take payments online.
                      </Notice>
                    </div>
                  ) : null}

                  <div className="grid gap-5 p-5 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                        This property
                      </p>
                      <Row label="Contract price" value={money(p.totalPrice)} />
                      <Row label="Down payment" value={money(p.schedule.downPayment ?? 0)} />
                      <Row label="Monthly amortization" value={money(p.schedule.monthlyAmortization ?? 0)} />
                      <Row label="Interest rate" value={`${p.schedule.interestRate ?? 0}%`} />
                      <Row label="Term" value={`${p.schedule.termMonths ?? 0} months`} />
                    </div>

                    <div>
                      <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                        Progress
                      </p>
                      <Row label="Paid to date" value={money(p.totalPaid)} />
                      <Row label="Remaining" value={money(p.remainingBalance)} emphasis />
                      <Row
                        label="Payments made"
                        value={`${p.paidPeriods} of ${p.totalPeriods}`}
                      />
                      <Row
                        label="Next due"
                        value={
                          p.nextDue
                            ? `${formatDate(p.nextDue.dueDate)} · ${money(p.nextDue.amount)}`
                            : 'Nothing outstanding'
                        }
                      />
                      {/* A bar, not a ring: it reads as a measured length, which is the direction. */}
                      <div className="mt-3">
                        <div
                          className="h-2 w-full border"
                          role="progressbar"
                          aria-valuenow={Math.round(p.percentPaid)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${p.propertyName} paid ${Math.round(p.percentPaid)} percent`}
                        >
                          <div
                            className="h-full bg-primary"
                            style={{ width: `${Math.min(100, Math.max(0, p.percentPaid))}%` }}
                          />
                        </div>
                        <p className="mt-1 text-right text-xs text-muted-foreground">
                          <Figure value={`${p.percentPaid.toFixed(1)}%`} /> paid
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="border-t p-5">
                    <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">Purchase progress</p>
                    {progressByProperty.get(p.propertyId) ? (
                      <PurchaseProgressSteps progress={progressByProperty.get(p.propertyId)!} />
                    ) : (
                      <EmptyState
                        compact
                        icon={ListChecks}
                        title="Steps appear here as our team records them."
                      />
                    )}
                  </div>

                  <div className="border-t p-5">
                    <p className="mb-2 text-xs uppercase tracking-wider text-muted-foreground">
                      Payments recorded against this property
                    </p>
                    {p.transactions.length === 0 ? (
                      <EmptyState compact icon={Receipt} title="No payments recorded yet." />
                    ) : (
                      <ul className="divide-y">
                        {p.transactions.slice(0, 6).map((t) => (
                          <li key={t.id} className="flex items-baseline justify-between gap-4 py-2">
                            <span className="text-sm">
                              {t.description}
                              <span className="figure ml-2 text-xs text-muted-foreground">{formatDate(t.recordedDate)}</span>
                            </span>
                            <Figure value={money(t.amount)} className="text-sm" />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}

      {progressOnly.length > 0 ? (
        <div className="mt-8 space-y-6">
          {progressOnly.map((p) => (
            <Card key={p.id}>
              <CardContent className="p-5">
                <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">Purchase in progress</p>
                <p className="mb-3 font-medium text-foreground">{p.propertyName || 'Your property'}</p>
                <PurchaseProgressSteps progress={p} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/*
        Never hidden. A transaction with no propertyId is real money, and this page exists for
        transparency -- silently omitting it would be the worst defect this surface could have.
      */}
      {unassignedTransactions.length > 0 ? (
        <Card className="mt-8">
          <CardContent className="p-5">
            <p className="mb-1 text-xs uppercase tracking-wider text-muted-foreground">
              Other payments on your account
            </p>
            <p className="mb-3 text-sm text-muted-foreground">
              Recorded against your account rather than a specific property — a reservation taken
              before a schedule existed, or an older record. They are included in your Balance total.
            </p>
            <ul className="divide-y">
              {unassignedTransactions.slice(0, 8).map((t) => (
                <li key={t.id} className="flex items-baseline justify-between gap-4 py-2">
                  <span className="text-sm">
                    {t.description}
                    <span className="figure ml-2 text-xs text-muted-foreground">{formatDate(t.recordedDate)}</span>
                  </span>
                  <Figure value={money(t.amount)} className="text-sm" />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
