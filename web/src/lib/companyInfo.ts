export type CompanyOffice = {
  label: string;
  addressLines: string[];
  hotline?: string;
  /**
   * Structured phone numbers (Web Testing Backlog §1.5 -- the displayed `hotline` string was
   * not clickable). Kept separate from `hotline` rather than parsing it back out with a regex:
   * `hotline` stays a free-form display/chat string for `buildCompanyChatSummary()` and
   * friends, while these carry both the local display format and the `tel:`-ready digits for
   * each number.
   */
  cellphone?: { display: string; tel: string };
  landline?: { display: string; tel: string };
};

// Single source of truth for PMDI's contact details, so the public Contact page, FAQs page,
// and the Client Dashboard's Company tab can't drift out of sync with each other again.
export const COMPANY_OFFICES: CompanyOffice[] = [
  {
    label: 'Ortigas Office',
    addressLines: [
      '11th Floor, Raffles Corporate Center',
      'F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila',
    ],
    hotline: 'Cellphone: 0917-890-1726 | Landline: (02) 8706-1092',
    cellphone: { display: '0917-890-1726', tel: '+639178901726' },
    landline: { display: '(02) 8706-1092', tel: '+63287061092' },
  },
  {
    label: 'Bulacan Office',
    addressLines: ['MacArthur Highway, Malolos, Bulacan'],
    hotline: 'Cellphone: 0917-770-1291 | Landline: (044) 816-0059',
    cellphone: { display: '0917-770-1291', tel: '+639177701291' },
    landline: { display: '(044) 816-0059', tel: '+63448160059' },
  },
  {
    label: 'Caloocan Office',
    addressLines: ['2F HGL Building, 554 EDSA corner Biglang Awa Sts, Caloocan City'],
  },
];

export const COMPANY_PRIMARY_OFFICE = COMPANY_OFFICES[0];
export const COMPANY_NAME = 'Philstar Marketing & Development Inc.';
export const COMPANY_EMAIL = 'inquiries@philstarmarketing.com.ph';
export const COMPANY_FOUNDING_YEAR = 1986;
export const COMPANY_FACEBOOK_URL = 'https://www.facebook.com/philstar.official.com.ph';
export const COMPANY_INSTAGRAM_URL = 'https://www.instagram.com/philstar.marketing';

// Chat-friendly renderings of the same canonical data, shared by Philip's keyword fallbacks
// (chat route, mobile-agent route, client-side widget fallback) so the chatbot can't drift
// from the pages again (Gap Register B23). The MCP server's get_company_info fallback lives
// in scripts/mcp/firebase-mcp-server.js and must be kept in sync by hand — it deploys
// separately and cannot import this module.
export function buildCompanyChatSummary(): string {
  const officeLines = COMPANY_OFFICES.map((office) => {
    const address = office.addressLines.join(', ');
    return office.hotline
      ? `${office.label}: ${address} — ${office.hotline}`
      : `${office.label}: ${address}`;
  });
  return [COMPANY_NAME, ...officeLines, `Email: ${COMPANY_EMAIL}`].join('\n');
}

export function buildCompanyChatOneLiner(): string {
  const primary = COMPANY_PRIMARY_OFFICE;
  const otherOffices = COMPANY_OFFICES.slice(1)
    .map((office) => office.label)
    .join(' and ');
  return `${COMPANY_NAME} — ${primary.label}: ${primary.addressLines.join(', ')}${primary.hotline ? ` (${primary.hotline})` : ''}. Email: ${COMPANY_EMAIL}.${otherOffices ? ` Also: ${otherOffices}.` : ''}`;
}
