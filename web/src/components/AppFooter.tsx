'use client';

import { openCookieSettings } from '@/lib/cookieConsent';
import type { UserRole } from '@/types/user';
import { SAMPLE_DATA_NOTICE } from '@/lib/sampleDataNotice';
import { NavLink } from './NavLink';

/**
 * The footer under a signed-in workspace (2026-09-26 UI audit, S13): every dashboard carried the
 * full marketing footer -- Quick Links, Featured Projects, the logo block -- under tables and
 * charts. This is the slim app version: the legal links every page owes, and the © line.
 *
 * **Clients keep the company links, and that is load-bearing:** `ROLE_PAGE_LABELS` deliberately
 * gives the client no Company tab because the footer carries Our Story / Contact / Buyer's Guide /
 * FAQs (see the comment there). Dropping them here would strand the client.
 */
const LINK = 'inline-flex items-center py-0.5 text-sm text-muted-foreground transition-colors hover:text-foreground';

export function AppFooter({ onNavigate, hrefFor, role }: { onNavigate: (page: string) => void; hrefFor: (page: string) => string; role: UserRole }) {
  const year = new Date().getFullYear();
  const company: Array<[string, string]> = [
    ['our-story', 'Our Story'],
    ['contact', 'Contact Us'],
    ['buyers-guide', "Buyer's Guide"],
    ['faqs', 'FAQs'],
  ];
  const legal: Array<[string, string]> = [
    ['terms', 'Terms and Conditions'],
    ['privacy', 'Privacy Policy'],
    ['cookies', 'Cookie Policy'],
  ];

  return (
    <footer className="border-t bg-card">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
        {role === 'client' ? (
          <nav aria-label="Company" className="flex flex-wrap gap-x-6 gap-y-2">
            {company.map(([page, label]) => (
              <NavLink key={page} href={hrefFor(page)} onNavigate={() => onNavigate(page)} className={LINK}>
                {label}
              </NavLink>
            ))}
          </nav>
        ) : null}
        {/* The listings carry sample data (src/lib/sampleDataNotice.ts). */}
        <p className="text-xs text-muted-foreground">{SAMPLE_DATA_NOTICE}</p>
        <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Philstar Marketing &amp; Development Inc.</p>
          <nav aria-label="Legal" className="flex flex-wrap gap-x-6 gap-y-2">
            {legal.map(([page, label]) => (
              <NavLink key={page} href={hrefFor(page)} onNavigate={() => onNavigate(page)} className={LINK}>
                {label}
              </NavLink>
            ))}
            <button type="button" className={LINK} onClick={() => openCookieSettings()}>
              Cookie settings
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
