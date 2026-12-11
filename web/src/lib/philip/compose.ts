/**
 * Sentences composed in CODE from the Facts (never from model text): a listing's price and status, a
 * company summary, a passage summary, a contact line and the worded hand-off offer. Shared by the
 * guards (G1, G2, G3) and the degraded composer, so every composed sentence follows the same
 * data-quality rules (a placeholder price is "not published") and carries the stale-snapshot stamp.
 */
import { COMPANY_EMAIL, COMPANY_NAME, COMPANY_OFFICES } from '@/lib/companyInfo';
import { COMPANY_OVERVIEW } from '@/lib/companyProfile';
import type { Passage } from './corpus';
import type { CatalogueProperty } from './dataSource';
import { isEstimatedListingPrice, publishedPrice } from './facts';
import { splitSentences } from './text';
import { formatPeso } from './time';

export type Department = 'broker' | 'accountant' | 'marketing';

export const teamLabel = (department: Department) =>
  department === 'accountant' ? 'accounting' : department === 'marketing' ? 'marketing' : 'broker';

export const asDepartment = (value: unknown): Department =>
  value === 'accountant' || value === 'marketing' ? value : 'broker';

/** "<Name> is listed at PHP X and is Available." — or "...'s price has not been published", never PHP 0. */
export function composePriceLine(property: CatalogueProperty, stamp = ''): string {
  const price = publishedPrice(property);
  const status = property.status ? ` and is ${property.status.toLowerCase()}` : '';
  if (price === null) {
    return `${property.name}'s price has not been published${stamp}${property.status ? `; it is listed as ${property.status.toLowerCase()}` : ''}.`;
  }
  if (isEstimatedListingPrice(property)) return `${property.name} has an estimated lot price from ${formatPeso(price)}${status}${stamp}. Confirm the final quote with PMDI.`;
  return `${property.name} is listed at ${formatPeso(price)}${status}${stamp}.`;
}

export function composeStatusLine(property: CatalogueProperty, stamp = ''): string {
  return property.status
    ? `${property.name} is listed as ${property.status.toLowerCase()}${stamp}.`
    : `I don't have a recorded status for ${property.name}.`;
}

/** Two sentences from the company card. */
export function composeCompanySummary(): string {
  const [first] = splitSentences(COMPANY_OVERVIEW);
  return `${first} Philview is PMDI's customer platform (the website and the Android app) for Malolos Heights Estate in Malolos, Bulacan.`;
}

/** The first sentences of a passage, at most ~`max` characters, cut at a sentence boundary. */
export function composePassageSummary(passage: Passage, max = 600): string {
  const sentences = splitSentences(passage.text.replace(/\n-\s*/g, '\n'));
  const out: string[] = [];
  let used = 0;
  for (const sentence of sentences) {
    if (out.length > 0 && used + sentence.length > max) break;
    out.push(sentence);
    used += sentence.length + 1;
  }
  return out.join(' ');
}

/** The primary office's phone and the email, for "I don't have that" answers. */
export function composeContactLine(): string {
  const office = COMPANY_OFFICES.find((o) => o.cellphone) ?? COMPANY_OFFICES[0];
  const phone = office?.cellphone ? `${office.label} ${office.cellphone.display}` : '';
  return `You can reach ${COMPANY_NAME} at ${phone ? `${phone} or ` : ''}${COMPANY_EMAIL}.`;
}

/** The worded hand-off offer. G1 and acceptedOffer() recognise its wording. */
export function composeOffer(department: Department): string {
  return `Would you like me to pass your question to our ${teamLabel(department)} team?`;
}

export const NO_INFORMATION = "I don't have that information here.";
export const NO_CONFIRMED_FIGURE = "I don't have a confirmed figure for that.";
