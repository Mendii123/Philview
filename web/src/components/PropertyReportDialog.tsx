'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { FieldLabel } from './FieldLabel';
import { formatCurrency } from '@/lib/currency';
import { ALL_YEARS, REPORT_FILTERS, filterListings, reportTotal, soldYears, type ListingRow, type ReportFilter } from '@/lib/propertyReport';
import { COMPANY_NAME } from '@/lib/companyInfo';
import { exportStamp } from '@/lib/statement';

type Report = { title: string; rows: ListingRow[]; stamp: string };

/** Same mechanism as `StatementPrintView`, with its own pair of rules in `globals.css`. */
function ReportPrintView({ report, onDone }: { report: Report; onDone: () => void }) {
  const printedRef = useRef(false);

  useEffect(() => {
    document.body.dataset.printing = 'property-report';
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
    <div id="property-report-print-root" className="hidden bg-white p-10 font-sans text-black" data-testid="property-report">
      <header className="border-b-2 border-black pb-4">
        <h1 className="text-xl font-bold">{COMPANY_NAME}</h1>
        <p className="text-sm">Property Report: {report.title}</p>
        <p className="text-xs">{report.stamp}</p>
      </header>
      {report.rows.length === 0 ? (
        <p className="mt-6 text-sm">No listings match this report.</p>
      ) : (
        <table className="mt-6 w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-black text-left">
              <th className="py-1 pr-2">Property</th>
              <th className="py-1 pr-2">Location</th>
              <th className="py-1 pr-2">Type</th>
              <th className="py-1 pr-2">Status</th>
              <th className="py-1 text-right">Price</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.id} className="border-b border-gray-300">
                <td className="py-1 pr-2">{row.name}</td>
                <td className="py-1 pr-2">{row.location}</td>
                <td className="py-1 pr-2">{row.type}</td>
                <td className="py-1 pr-2">{row.status}{row.soldYear ? ` (${row.soldYear})` : ''}</td>
                <td className="py-1 text-right">{row.price === null ? 'Not recorded' : formatCurrency(row.price)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <td className="pt-2" colSpan={4}>{report.rows.length} listing{report.rows.length === 1 ? '' : 's'}</td>
              <td className="pt-2 text-right">{formatCurrency(reportTotal(report.rows))}</td>
            </tr>
          </tfoot>
        </table>
      )}
    </div>,
    document.body,
  );
}

/** Accountant's Property Report, saved through the browser's "Save as PDF" like the statements. */
export function PropertyReportDialog({ open, onClose, rows, exportedBy }: { open: boolean; onClose: () => void; rows: readonly ListingRow[]; exportedBy: string }) {
  const [filter, setFilter] = useState<ReportFilter>('All listings');
  const [year, setYear] = useState(ALL_YEARS);
  const [report, setReport] = useState<Report | null>(null);
  const years = useMemo(() => soldYears(rows), [rows]);
  const done = useCallback(() => setReport(null), []);

  const generate = () => {
    const title = filter === 'Sold' && year !== ALL_YEARS ? `Sold in ${year}` : filter;
    setReport({ title, rows: filterListings(rows, filter, year), stamp: exportStamp(exportedBy, new Date()) });
    onClose();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Property report</DialogTitle>
            <DialogDescription>Choose the listings, then save the report as a PDF from the print window.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <FieldLabel htmlFor="report-filter">Listings</FieldLabel>
              <Select value={filter} onValueChange={(value) => setFilter(value as ReportFilter)}>
                <SelectTrigger id="report-filter"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REPORT_FILTERS.map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {filter === 'Sold' ? (
              <div className="space-y-1">
                <FieldLabel htmlFor="report-year">Year sold</FieldLabel>
                <Select value={year} onValueChange={setYear}>
                  <SelectTrigger id="report-year"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[ALL_YEARS, ...years].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={generate}>Generate PDF</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {report ? <ReportPrintView report={report} onDone={done} /> : null}
    </>
  );
}
