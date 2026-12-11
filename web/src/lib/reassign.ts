/**
 * Passing an inquiry or appointment to another team when Philip or a customer sent it to the wrong
 * one (team QA 2026-11-01, QG-7). Pure, so the route and the menu share it.
 */
export const TEAMS = ['broker', 'accountant', 'marketing'] as const;
export type Team = (typeof TEAMS)[number];

export const TEAM_LABELS: Record<Team, string> = {
  broker: 'Broker',
  accountant: 'Accountant',
  marketing: 'Marketing',
};

/** The same defaults the dashboards read: no department means broker, or the appointment's type. */
export function currentTeam(record: { department?: unknown; type?: unknown }): Team {
  if (TEAMS.includes(record.department as Team)) return record.department as Team;
  if (record.type === 'Payment/Balance Consultation') return 'accountant';
  if (record.type === 'Venues & Events Consultation') return 'marketing';
  return 'broker';
}

/** A team passes on only what it holds. The Owner and Director oversee every team. */
export function canReassign(role: unknown, from: Team, to: unknown): to is Team {
  if (!TEAMS.includes(to as Team) || to === from) return false;
  return role === 'owner' || role === 'director' || role === from;
}
