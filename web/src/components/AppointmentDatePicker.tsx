'use client';
import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { Button } from './ui/button';
import { Calendar } from './ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import { firstBookableDate, isWeekendDate } from '@/lib/appointmentTime';
import { formatDate } from '@/lib/dateFormat';

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * The Preferred Date field (team QA 2026-10-25): a calendar where weekends and days already past (or
 * today after office hours) cannot be picked, which a native date input cannot do. Value is "YYYY-MM-DD".
 */
export function AppointmentDatePicker({ id, value, onChange }: { id: string; value: string; onChange: (date: string) => void }) {
  const [open, setOpen] = useState(false);
  const first = firstBookableDate();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className="w-full justify-between font-normal" aria-required="true">
          {value ? <span className="figure">{formatDate(value)}</span> : <span className="text-muted-foreground">Select a date</span>}
          <CalendarDays className="size-4 opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value ? fromKey(value) : undefined}
          defaultMonth={fromKey(value || first)}
          disabled={(day) => toKey(day) < first || isWeekendDate(toKey(day))}
          onSelect={(day) => {
            if (!day) return;
            onChange(toKey(day));
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
