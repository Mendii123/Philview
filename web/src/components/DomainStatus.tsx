import type { ReactNode } from 'react';
import { StatusMark } from './StatusMark';
import { domainStatusHue, type StatusDomain } from '@/lib/statusColors';

/**
 * Any non-property status (inquiry, appointment, document request, quotation, interior design,
 * approval, account, transaction, marketing event, payment schedule) as the one status shape: a
 * square swatch in the domain's hue plus the label. `label` overrides the printed text when the
 * stored value is not reader-facing (e.g. a lower-case `requested`); the hue still keys on `status`.
 */
export function DomainStatus({
  domain,
  status,
  label,
  className,
}: {
  domain: StatusDomain;
  status: string | null | undefined;
  label?: ReactNode;
  className?: string;
}) {
  const text = label ?? (status ? status.charAt(0).toUpperCase() + status.slice(1) : '—');
  return <StatusMark hue={domainStatusHue(domain, status)} label={text} className={className} />;
}
