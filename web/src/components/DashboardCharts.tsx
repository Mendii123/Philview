'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { isEmptySeries, type CountPoint, type TrendPoint } from '@/lib/dashboardAnalytics';
import { BarChart3 } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { useAmountsShown, useMoneyFormatter } from '@/lib/moneyVisibility';

/**
 * The staff dashboards' analytics charts.
 *
 * ## Why these look the way they do
 *
 * The app's design direction is a **survey drawing**: square corners, hairline navy rules instead
 * of shadows, figures in mono and right-aligned. A default Recharts chart is the opposite of that
 * -- rounded bars, drop shadows, a rainbow palette -- and would read as pasted in from a template,
 * the same "vibe coded" tell the tinted status pill was. So: no rounded corners, no shadows, grid
 * lines in `--border`, and a single brand hue per series rather than a palette per bar.
 *
 * ## Colour is deliberately scarce
 *
 * These charts use `--primary` and `--annotation`, and status charts take their hues from
 * [statusHue] supplied by the caller -- which routes to `statusColors.ts`. **They must never
 * introduce a third palette for a status that already has one.** That is exactly the defect Q54
 * spent a pass removing, and a chart is the easiest place to reintroduce it.
 *
 * ## Empty states are a sentence, never empty axes
 *
 * `transactions` and `paymentSchedules` are empty in production, so several of these render with
 * nothing to show and that is the *expected* state, not a fault. A chart with no bars still draws
 * axes and a legend, so it looks authoritative and says nothing -- worse than useless on a
 * financial surface. Every chart here checks [isEmptySeries] first and renders a plain line of text
 * instead.
 */

const AXIS = {
  stroke: 'var(--muted-foreground)',
  fontSize: 12,
  tickLine: false,
  axisLine: false,
} as const;

function ChartFrame({
  title,
  eyebrow,
  meta,
  summary,
  children,
}: {
  title: string;
  eyebrow?: string;
  meta?: string;
  /** The chart's data in words. Recharts draws an unlabelled SVG, so without it a screen reader hears only axis ticks. */
  summary?: string;
  children: React.ReactNode;
}) {
  // Deliberately NOT `TitleBlock`: that is the PAGE header motif and is hardcoded to
  // `text-4xl md:text-5xl`, which on a chart card renders the title larger than the data. It is
  // shared with eight public pages, so shrinking it there to suit here would be the wrong trade.
  // This reuses the same vocabulary at card scale -- gold eyebrow, display face, hairline rule,
  // meta in mono -- so the two read as one system without one component serving two jobs.
  return (
    <div className="bg-card border border-border rounded-surface p-4">
      <div className="border-b pb-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.3em] text-annotation-ink">
              {eyebrow ?? 'Analytics'}
            </p>
            <h3 className="font-display text-lg font-semibold text-foreground mt-0.5">{title}</h3>
          </div>
          {meta ? (
            <p className="figure shrink-0 text-xs uppercase tracking-[0.08em] text-muted-foreground">
              {meta}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-3" {...(summary ? { role: 'img', 'aria-label': summary } : {})}>
        {children}
      </div>
    </div>
  );
}

/** "Inquiries by status: New 10, Resolved 7." */
function summarize(title: string, points: readonly { label: string; value: number }[], format: (v: number) => string = String) {
  return `${title}: ${points.map((p) => `${p.label} ${format(p.value)}`).join(', ')}.`;
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  // A sentence, not axes. See the file header -- the rule is that an empty series must never
  // draw a frame it has no data for, because that reads as authoritative while saying nothing.
  // A glyph is not a frame: it carries no scale, no series and no implied values, and the
  // sentence still says it in words. Routed through EmptyState so a chart with nothing in it
  // looks like every other empty panel rather than like a third convention.
  return (
    <EmptyState icon={BarChart3} title={children} className="py-6" />
  );
}

/** Tooltip styled as a plaque so it stays legible over a chart in either theme. */
const tooltipStyle = {
  background: 'var(--card)',
  border: 'var(--rule-width) solid var(--border)',
  borderRadius: 0,
  fontSize: 12,
  color: 'var(--card-foreground)',
} as const;

/**
 * A count per category, drawn as horizontal bars.
 *
 * Horizontal rather than vertical because the labels are words (`In Progress`, `Mall/Supermarket`)
 * and vertical bars would either truncate them or rotate them 45 degrees, which is the other
 * template tell.
 */
export function CategoryBars({
  title,
  eyebrow,
  points,
  emptyNote = 'Nothing recorded yet.',
  statusHue,
  height = 180,
}: {
  title: string;
  eyebrow?: string;
  points: CountPoint[];
  emptyNote?: string;
  /** Supplied by the caller so hue stays owned by `statusColors.ts`, never redefined here. */
  statusHue?: (label: string) => string | undefined;
  height?: number;
}) {
  const total = points.reduce((sum, p) => sum + p.value, 0);
  if (isEmptySeries(points)) {
    return (
      <ChartFrame title={title} eyebrow={eyebrow}>
        <EmptyNote>{emptyNote}</EmptyNote>
      </ChartFrame>
    );
  }
  return (
    <ChartFrame title={title} eyebrow={eyebrow} meta={`${total} total`} summary={summarize(title, points)}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={points} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" />
          <XAxis type="number" allowDecimals={false} domain={[0, 'auto']} {...AXIS} />
          <YAxis type="category" dataKey="label" width={104} {...AXIS} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--accent)' }} />
          <Bar dataKey="value" name="Count" isAnimationActive={false}>
            {points.map((p) => (
              <Cell key={p.label} fill={statusHue?.(p.label) ?? 'var(--primary-ink)'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** A count per month. `months` buckets always, including empty ones -- see `monthlyTrend`. */
export function TrendLine({
  title,
  eyebrow,
  points,
  emptyNote = 'No activity in this period.',
  height = 180,
}: {
  title: string;
  eyebrow?: string;
  points: TrendPoint[];
  emptyNote?: string;
  height?: number;
}) {
  if (isEmptySeries(points)) {
    return (
      <ChartFrame title={title} eyebrow={eyebrow}>
        <EmptyNote>{emptyNote}</EmptyNote>
      </ChartFrame>
    );
  }
  const total = points.reduce((sum, p) => sum + p.value, 0);
  return (
    <ChartFrame title={title} eyebrow={eyebrow} meta={`${total} in ${points.length} months`} summary={summarize(title, points)}>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={points} margin={{ left: 0, right: 12, top: 6, bottom: 4 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" {...AXIS} />
          <YAxis allowDecimals={false} domain={[0, 'auto']} width={32} {...AXIS} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ stroke: 'var(--border)' }} />
          <Line
            // Straight segments: a smoothed curve through a 0 beside a 2 overshoots below the
            // axis, i.e. it draws a negative count (dashboardCharts.test.ts).
            type="linear"
            dataKey="value"
            name="Count"
            // The ink token, not --primary: that one is a button surface and reads too dark on a dark card.
            stroke="var(--primary-ink)"
            strokeWidth={2}
            dot={{ r: 2, fill: 'var(--primary-ink)' }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** A money total per month. Same shape as [TrendLine] but formatted as currency throughout. */
export function CurrencyTrend({
  title,
  eyebrow,
  points,
  emptyNote = 'No transactions recorded yet.',
  height = 180,
}: {
  title: string;
  eyebrow?: string;
  points: TrendPoint[];
  emptyNote?: string;
  height?: number;
}) {
  // Respondent feedback 2026-10-27 (item 10): hidden until the header's eye switch shows amounts.
  const money = useMoneyFormatter();
  const amountsShown = useAmountsShown();
  if (isEmptySeries(points)) {
    return (
      <ChartFrame title={title} eyebrow={eyebrow}>
        <EmptyNote>{emptyNote}</EmptyNote>
      </ChartFrame>
    );
  }
  const total = points.reduce((sum, p) => sum + p.value, 0);
  return (
    <ChartFrame title={title} eyebrow={eyebrow} meta={money(total)} summary={summarize(title, points, money)}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={points} margin={{ left: 0, right: 12, top: 6, bottom: 4 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="label" {...AXIS} />
          <YAxis
            domain={[0, 'auto']}
            width={64}
            hide={!amountsShown}
            {...AXIS}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            cursor={{ fill: 'var(--accent)' }}
            formatter={(v: number) => money(v)}
          />
          <Bar dataKey="value" name="Total" fill="var(--primary-ink)" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/**
 * A row of headline figures above the charts.
 *
 * Figures go through the `figure` utility, which is what puts them in mono with tabular numerals --
 * the design direction's one non-negotiable for numbers. `font-mono` is the wrong class to reach
 * for here; see the Design System notes.
 */
export function StatRow({
  stats,
}: {
  stats: { label: string; value: string | number; hint?: string }[];
}) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {stats.map((s) => (
        <div key={s.label} className="bg-card border border-border rounded-surface p-3">
          <p className="text-muted-foreground text-xs uppercase tracking-[0.18em]">{s.label}</p>
          <p className="figure text-2xl mt-1">{s.value}</p>
          {s.hint && <p className="text-muted-foreground text-xs mt-0.5">{s.hint}</p>}
        </div>
      ))}
    </div>
  );
}

/** Wraps a dashboard's analytics block, so all five lay out identically. */
export function AnalyticsSection({
  children,
  columns = 2,
}: {
  children: React.ReactNode;
  columns?: 1 | 2;
}) {
  return (
    // Mock defense M22: a lone last chart takes the whole row instead of leaving half of it empty.
    <div className={`grid gap-4 ${columns === 2 ? 'lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2' : ''}`}>{children}</div>
  );
}
