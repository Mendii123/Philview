'use client';

import { usePathname } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button } from './ui/button';
import { TitleBlock } from './TitleBlock';

/**
 * What an unknown URL renders. It used to redirect silently -- to `/` for a visitor, to the
 * dashboard for a signed-in user -- so a mistyped or stale link looked like the site had ignored
 * the click (2026-09-26 UI audit). The URL now stays put and says what happened.
 *
 * A WRONG-ROLE URL (a client opening `/broker`) never reaches this page: that is access control
 * and `AppShell` still redirects it to the user's own dashboard.
 */
export function NotFoundPage({
  onNavigate,
  signedIn,
}: {
  onNavigate: (page: string) => void;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const links: Array<{ page: string; label: string }> = [
    ...(signedIn ? [{ page: 'dashboard', label: 'Your dashboard' }] : []),
    { page: 'home', label: 'Home' },
    { page: 'properties', label: 'Properties & Lots' },
    { page: 'contact', label: 'Contact Us' },
  ];

  return (
    <div className="flex-1 bg-surface-marketing">
      <section className="container mx-auto max-w-5xl px-4 py-20">
        <TitleBlock eyebrow="404" heading="Page not found" meta={<span className="figure break-all">{pathname}</span>}>
          <p className="max-w-2xl text-muted-foreground">
            There is no page at this address. It may have moved, or the link may be mistyped.
          </p>
        </TitleBlock>
        <nav aria-label="Where to go next" className="mt-8 flex flex-wrap gap-3">
          {links.map((link, index) => (
            <Button
              key={link.page}
              variant={index === 0 ? 'default' : 'outline'}
              onClick={() => onNavigate(link.page)}
            >
              {link.label}
              {index === 0 ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
            </Button>
          ))}
        </nav>
      </section>
    </div>
  );
}
