/**
 * The one layout every email Philview sends itself uses (Resend, from philview.org): sign-in codes,
 * new staff accounts' sign-in details, password reset links. Pure; HTML and plain text are built
 * from the same parts so they never say different things.
 *
 * Email clients are not browsers: everything here is a table with inline styles, no web fonts, no
 * CSS variables and no images (many clients block them, and the wordmark is text). The colours are
 * the site's light-theme tokens (`globals.css`) and the corners are square, as on the site.
 *
 * Every piece of text passed in is plain text and is escaped here. Callers never pass HTML.
 */

export const EMAIL_COLORS = {
  ink: '#1B2C48', // --foreground: the header band and body text
  brand: '#2E5D9F', // --primary: the button
  annotation: '#F4C542', // --annotation: the thin rule under the header
  rule: '#C1C8D6', // --border
  muted: '#5B6A82',
  page: '#F3F5F9',
} as const;

export const EMAIL_COMPANY = 'Philstar Marketing & Development Inc.';

export interface EmailParts {
  /** Shown by most inboxes beside the subject. Plain text. */
  preheader: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  /** One prominent value, e.g. a sign-in code. */
  highlight?: { label: string; value: string };
  /** Label/value rows, e.g. sign-in details. */
  details?: Array<{ label: string; value: string }>;
  button?: { label: string; href: string };
  /** Smaller print after the main content. */
  notes?: string[];
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FONT = "'IBM Plex Sans', Arial, Helvetica, sans-serif";
const MONO = "'IBM Plex Mono', Consolas, 'Courier New', monospace";

export function renderEmail(parts: EmailParts): { html: string; text: string } {
  const c = EMAIL_COLORS;
  const p = (text: string, style = '') =>
    `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:${c.ink};${style}">${escapeHtml(text)}</p>`;

  const highlight = parts.highlight
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border:1px solid ${c.rule};width:100%;">` +
      `<tr><td style="padding:16px 20px;font-family:${FONT};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${c.muted};">${escapeHtml(parts.highlight.label)}</td></tr>` +
      `<tr><td style="padding:0 20px 18px;font-family:${MONO};font-size:32px;font-weight:600;letter-spacing:8px;color:${c.ink};">${escapeHtml(parts.highlight.value)}</td></tr>` +
      `</table>`
    : '';

  const details = parts.details?.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border:1px solid ${c.rule};width:100%;border-collapse:collapse;">` +
      parts.details
        .map(
          (row) =>
            `<tr><td style="padding:12px 16px;border-bottom:1px solid ${c.rule};font-family:${FONT};font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${c.muted};width:40%;">${escapeHtml(row.label)}</td>` +
            `<td style="padding:12px 16px;border-bottom:1px solid ${c.rule};font-family:${MONO};font-size:15px;color:${c.ink};word-break:break-all;">${escapeHtml(row.value)}</td></tr>`
        )
        .join('') +
      `</table>`
    : '';

  const button = parts.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="background:${c.brand};">` +
      `<a href="${escapeHtml(parts.button.href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(parts.button.label)}</a>` +
      `</td></tr></table>` +
      p(`If the button does not work, copy this link into your browser: ${parts.button.href}`, `font-size:12px;color:${c.muted};word-break:break-all;`)
    : '';

  const notes = (parts.notes ?? []).map((n) => p(n, `font-size:13px;color:${c.muted};`)).join('');

  const html =
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(parts.heading)}</title></head>` +
    `<body style="margin:0;padding:0;background:${c.page};">` +
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(parts.preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.page};"><tr><td align="center" style="padding:24px 12px;">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${c.rule};">` +
    `<tr><td style="background:${c.ink};padding:20px 32px;font-family:${FONT};font-size:22px;font-weight:700;letter-spacing:0.5px;color:#ffffff;">PhilView</td></tr>` +
    `<tr><td style="height:3px;line-height:3px;font-size:0;background:${c.annotation};">&nbsp;</td></tr>` +
    `<tr><td style="padding:32px;">` +
    `<h1 style="margin:0 0 20px;font-family:${FONT};font-size:22px;font-weight:600;color:${c.ink};">${escapeHtml(parts.heading)}</h1>` +
    (parts.greeting ? p(parts.greeting) : '') +
    parts.paragraphs.map((t) => p(t)).join('') +
    highlight +
    details +
    button +
    notes +
    `</td></tr>` +
    `<tr><td style="padding:20px 32px;border-top:1px solid ${c.rule};font-family:${FONT};font-size:12px;line-height:1.6;color:${c.muted};">` +
    `${escapeHtml(EMAIL_COMPANY)} &middot; <a href="https://philview.org" style="color:${c.muted};">philview.org</a><br>` +
    `This is an automated message. Please do not reply to this email.` +
    `</td></tr></table></td></tr></table></body></html>`;

  const text = [
    parts.heading,
    '',
    ...(parts.greeting ? [parts.greeting, ''] : []),
    ...parts.paragraphs.flatMap((t) => [t, '']),
    ...(parts.highlight ? [`${parts.highlight.label}: ${parts.highlight.value}`, ''] : []),
    ...(parts.details?.length ? [...parts.details.map((row) => `${row.label}: ${row.value}`), ''] : []),
    ...(parts.button ? [`${parts.button.label}: ${parts.button.href}`, ''] : []),
    ...(parts.notes ?? []).flatMap((n) => [n, '']),
    '--',
    `${EMAIL_COMPANY} · philview.org`,
    'This is an automated message. Please do not reply to this email.',
  ].join('\n');

  return { html, text };
}
