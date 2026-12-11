import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeUpcomingAppointments } from '@/lib/dashboardSummary';

describe('describeUpcomingAppointments (Q87 H2)', () => {
  it('never calls a pending request scheduled', () => {
    expect(describeUpcomingAppointments([{ status: 'Pending' }])).toBe('1 awaiting confirmation');
  });

  it('separates confirmed from pending', () => {
    expect(
      describeUpcomingAppointments([{ status: 'Confirmed' }, { status: 'Pending' }, { status: 'Pending' }])
    ).toBe('1 confirmed, 2 awaiting confirmation');
    expect(describeUpcomingAppointments([{ status: 'Confirmed' }])).toBe('1 confirmed');
  });

  it('says so when there is nothing coming up', () => {
    expect(describeUpcomingAppointments([])).toBe('None coming up');
  });

  it('still accounts for a status it does not name', () => {
    expect(describeUpcomingAppointments([{ status: 'Completed' }])).toBe('1 on record');
  });
});

describe('client dashboard stat cards (Q87 H2)', () => {
  const source = readFileSync(
    join(process.cwd(), 'src', 'components', 'dashboards', 'ClientDashboard.tsx'),
    'utf8'
  );

  it('shows no invented count: the third card is the saved list, not a hardcoded 3', () => {
    expect(source).not.toContain('Properties of Interest');
    expect(source).not.toContain('Property viewings scheduled');
    expect(source).toContain('Saved Properties');
  });
});
