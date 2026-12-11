// Single source of truth for Philview's static knowledge content (official FAQs +
// buyer's guide). Rendered by FaqsPage/BuyersGuidePage and injected into Philip's
// prompt by /api/chat and /api/mobile-agent when a policy/process question is
// detected — so the pages and the chatbot can never drift apart (Gap Register).
//
// This is deliberately context stuffing, not vector RAG: the whole corpus is a few
// thousand tokens, so deterministic full injection is cheaper and safer (no fuzzy
// retrieval of policy text) than embedding search. Revisit only if this grows to
// dozens of entries.

export type FaqAnswerBlock =
  | { type: 'p'; text: string }
  | { type: 'ul'; items: Array<{ label?: string; text: string; url?: string }> };

export type FaqItem = {
  id: string;
  question: string;
  answer: FaqAnswerBlock[];
  /**
   * Keywords for the LLM-down fallback routers (chat/mobile-agent fallbackRoute,
   * chatWidgetActions fallbackCommand). Matched with word boundaries against the
   * lowercased message. Keep them distinctive — action intents (schedule, cancel,
   * balance) are matched before knowledge in every router, but a keyword like
   * "available" or bare "payment" would still hijack property/balance requests.
   */
  keywords?: string[];
};

// Official disclaimer wording, shared by the FAQ item below and the printable
// quotation view (QuotationPrintView) so the two can never drift apart.
export const QUOTATION_DISCLAIMER_LINES = [
  'Price/Quotation are for presentation purposes only.',
  'Subject to change without prior notice.',
];

export function faqMatchesQuery(item: FaqItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (item.question.toLowerCase().includes(q)) return true;
  return item.answer.some((block) => {
    if (block.type === 'p') return block.text.toLowerCase().includes(q);
    return block.items.some(
      (entry) =>
        entry.text.toLowerCase().includes(q) ||
        (entry.label?.toLowerCase().includes(q) ?? false)
    );
  });
}

/**
 * Opens every buyer-rights entry (the `law-*` FAQs). They summarise Philippine statutes; they are not
 * legal advice and not PMDI policy, and Philip must present them that way.
 */
export const LEGAL_INFO_NOTE =
  "General information about Philippine law, not legal advice and not PMDI's own policy. Your Contract to Sell sets the specific terms, so please ask our team about your case.";

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'office-location',
    question: "Where is your company's office located?",
    keywords: ['office', 'offices'],
    answer: [
      { type: 'p', text: 'Our offices are conveniently located at:' },
      {
        type: 'ul',
        items: [
          {
            label: 'Ortigas Office:',
            text:
              '11th Floor, Raffles Corporate Center, F. Ortigas Jr. Road, Ortigas Center, Pasig City, Metro Manila, Philippines.',
          },
          {
            label: 'Bulacan Office:',
            text: 'MacArthur Highway, Malolos, Bulacan.',
          },
          {
            label: 'Caloocan Office:',
            text: '2F HGL Building, 554 EDSA corner Biglang Awa Sts, Caloocan City.',
          },
        ],
      },
      {
        type: 'p',
        text:
          'If you would like to visit, please give us a heads-up so we can ensure someone is available to assist you.',
      },
    ],
  },
  {
    id: 'business-hours',
    question: "What are your company's business hours?",
    keywords: ['business hours', 'office hours', 'opening hours', 'operating hours', 'open today', 'what time do you open', 'what time do you close'],
    answer: [
      {
        type: 'p',
        text: 'Feel free to contact us anytime during our business hours:',
      },
      {
        type: 'ul',
        items: [
          { text: 'Monday to Friday, 8:00 AM to 5:00 PM.' },
        ],
      },
    ],
  },
  {
    id: 'social-media',
    question: 'Do you have any social media accounts that we can follow?',
    keywords: ['social media', 'facebook', 'instagram'],
    answer: [
      {
        type: 'p',
        text: 'Yes. Follow us on our official social media accounts for the latest updates:',
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Facebook Page:',
            text: 'facebook.com/philstar.official.com.ph',
            url: 'https://www.facebook.com/philstar.official.com.ph',
          },
          {
            label: 'Instagram:',
            text: '@philstar.marketing',
            url: 'https://www.instagram.com/philstar.marketing',
          },
        ],
      },
      {
        type: 'p',
        text: 'For direct inquiries, please email us at inquiries@philstarmarketing.com.ph.',
      },
      {
        type: 'p',
        text:
          'Kindly note that any other profiles or pages claiming to represent us are not authorized. You may contact us directly to verify their credentials.',
      },
    ],
  },
  {
    id: 'property-inquiries',
    question: 'Who should I contact for inquiries or assistance regarding PMDI properties?',
    keywords: ['hotline'],
    answer: [
      {
        type: 'p',
        text: "We are happy to assist you with any inquiries regarding our properties. You can reach us by:",
      },
      {
        type: 'ul',
        items: [
          { label: 'Contact Form:', text: 'Leave us a message through our contact form.' },
          { label: 'Email:', text: 'inquiries@philstarmarketing.com.ph' },
        ],
      },
      {
        type: 'p',
        text: 'For urgent matters, contact our official hotline numbers:',
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Ortigas:',
            text: 'Cellphone: 0917-890-1726 | Landline: (02) 8706-1092',
          },
          {
            label: 'Bulacan:',
            text: 'Cellphone: 0917-770-1291 | Landline: (044) 816-0059',
          },
        ],
      },
    ],
  },
  {
    id: 'schedule-viewing',
    question: 'How can I schedule a site visit or viewing for PMDI projects?',
    keywords: ['site visit'],
    answer: [
      {
        type: 'p',
        text:
          "We would love to help you schedule a site visit or viewing for our projects. You can reach out via:",
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Contact Form:',
            text:
              "Leave us a message through our contact form and select 'Residential Inquiry' from the subject dropdown.",
          },
          { label: 'Email:', text: 'inquiries@philstarmarketing.com.ph' },
          {
            label: 'Hotline:',
            text: 'You can also contact us through our hotline numbers listed above for immediate support.',
          },
        ],
      },
      {
        type: 'p',
        text: 'We look forward to hearing from you and hope to see you soon.',
      },
    ],
  },
  {
    id: 'availability',
    question: 'How do I know which projects are still available?',
    keywords: ['still available'],
    answer: [
      {
        type: 'p',
        text: 'You can check availability in the following ways:',
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Featured Projects Section:',
            text: 'Visit our Featured Projects section, or Properties & Lots, and look for listings marked "Available".',
          },
          {
            label: 'Contact Form:',
            text:
              'Leave us a message through our contact form and select the subject closest to your question for quick assistance.',
          },
          { label: 'Email:', text: 'inquiries@philstarmarketing.com.ph for more information.' },
        ],
      },
    ],
  },
  {
    id: 'leasing',
    question: 'Do you have any properties for lease?',
    keywords: ['lease', 'leasing', 'for rent'],
    answer: [
      {
        type: 'p',
        text: 'For leasing inquiries, feel free to reach out through our:',
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Contact Form:',
            text: "Leave us a message through our contact form and select 'Commercial Inquiry' from the subject dropdown.",
          },
          { label: 'Email:', text: 'inquiries@philstarmarketing.com.ph.' },
          {
            label: 'Hotline:',
            text: 'You can also contact us through our hotline numbers listed above for immediate support.',
          },
        ],
      },
    ],
  },
  {
    id: 'purchase',
    question: 'How can I purchase a property from you?',
    keywords: ['how can i buy', 'how do i buy', 'how to buy', 'how can i purchase', 'how do i purchase', 'how to purchase', 'buying process', 'purchase process', 'purchasing process', 'steps to buy'],
    answer: [
      {
        type: 'p',
        text: 'Interested in purchasing a property? Please visit the following sections for more information:',
      },
      {
        type: 'ul',
        items: [
          { text: "Buyer's Guide, for the steps of a purchase." },
          { text: 'Properties & Lots, for the house designs and estate lots on offer.' },
        ],
      },
      {
        type: 'p',
        text: 'Alternatively, you can contact us directly through the official contact details above for assistance.',
      },
    ],
  },
  {
    id: 'abroad',
    question: 'Can I still purchase a property from you if I live abroad?',
    keywords: ['abroad', 'overseas', 'ofw'],
    answer: [
      {
        type: 'p',
        text:
          'Yes. Please reach out to us using our official contact details above, and we will be happy to assist you with the process.',
      },
    ],
  },
  {
    id: 'financing',
    question: 'Does PMDI offer financing options or payment plans?',
    keywords: ['financing', 'payment plan', 'payment plans', 'payment options', 'installment', 'installments'],
    answer: [
      {
        type: 'p',
        text:
          'Yes, we offer a range of financing options and flexible payment plans. Our goal is to help you find the best plan that meets your specific needs and create a smooth investment journey for you and your family.',
      },
    ],
  },
  {
    // Q87 N7. True by how the system works, so it needs no figure from PMDI: there are no online
    // payments (thesis scope), and a payment exists on Philview only once accounting records it.
    // It names NO channel (no bank, no e-wallet): those are not published, and inventing one is
    // exactly what a customer could act on wrongly.
    id: 'how-to-pay',
    question: 'How do I pay for a property?',
    // No channel name (gcash, bank ...) as a keyword: a question about ONE channel belongs to the
    // corpus passage that declines to confirm it (golden G117), not to this general answer.
    keywords: ['how do i pay', 'how to pay', 'where do i pay', 'payment method', 'payment methods'],
    answer: [
      {
        type: 'p',
        text:
          'Philview does not accept online payments, and you cannot pay through this website or the app. Which payment channels are accepted is not published here: payments are arranged directly with our accounting team, who confirm the channel and give you the payment instructions for your account.',
      },
      {
        type: 'p',
        text:
          'Once accounting records a payment, it appears on your Balance page together with your payment schedule. To ask about paying, book a consultation with the accounting team from the Appointments page, or ask Philip to connect you.',
      },
    ],
  },
  {
    id: 'broker-accreditation',
    question: 'How do I obtain broker accreditation with PMDI?',
    keywords: ['accreditation', 'accredited', 'become a broker'],
    answer: [
      {
        type: 'p',
        text:
          "Looking to join our exclusive broker list? Email your resume to inquiries@philstarmarketing.com.ph. We will guide you through the next steps.",
      },
    ],
  },
  {
    id: 'job-openings',
    question: 'Do you have any job openings at PMDI?',
    keywords: ['job opening', 'job openings', 'job application', 'career', 'careers', 'hiring', 'vacancy', 'vacancies', 'apply for a job'],
    answer: [
      {
        type: 'p',
        text:
          "Want to be part of the PMDI family? Select 'Job Application' from the subject dropdown menu of our contact form or email your resume directly to inquiries@philstarmarketing.com.ph. Our HR team will review your application and reach out to you if there are any available positions.",
      },
    ],
  },
  {
    id: 'requirements-disclaimer',
    question: 'What is the disclaimer for requirements and pricing?',
    answer: [
      {
        type: 'ul',
        items: QUOTATION_DISCLAIMER_LINES.map((text) => ({ text })),
      },
    ],
  },
  {
    id: 'buyer-requirements',
    question: 'What are the standard requirements for buyers?',
    keywords: ['requirement', 'requirements', 'document', 'documents', 'papers'],
    answer: [
      { type: 'p', text: 'Standard requirements:' },
      {
        type: 'ul',
        items: [
          { text: 'Photocopy of Birth Certificate/Marriage Contract.' },
          { text: '2 pcs. 2x2 pictures (applicants/spouse/co-borrower).' },
          { text: 'Cedula.' },
          { text: 'Proof of Billing.' },
          { text: 'Postdated Checks (for equity and amortization).' },
        ],
      },
      { type: 'p', text: 'Additional requirements:' },
      {
        type: 'ul',
        items: [
          { text: 'Affidavit of Waiver (for foreigner spouse).' },
          { text: 'Affidavit of Support (if necessary).' },
          { text: 'Court Order for Finality (if separated/annulled marriage).' },
        ],
      },
      { type: 'p', text: 'Buyer/Spouse/AIF requirements:' },
      { type: 'p', text: 'For locally employed:' },
      {
        type: 'ul',
        items: [
          { text: 'Latest Income Tax Return.' },
          { text: 'Original Certificate of Employment and Compensation.' },
          { text: 'Latest 3 months Payslip.' },
          { text: 'Valid IDs.' },
        ],
      },
      { type: 'p', text: 'For self-employed/business owner:' },
      {
        type: 'ul',
        items: [
          { text: 'Photocopy Business registrations (DTI/SEC).' },
          { text: "Mayor's Permit." },
          { text: 'ITR last 2 years.' },
          { text: 'Original authenticated financial statement (2 years).' },
          { text: 'Picture of business.' },
        ],
      },
      { type: 'p', text: 'For overseas Filipino workers (OFW):' },
      {
        type: 'ul',
        items: [
          {
            text:
              'Original and notarized Certificate of Employment and Compensation (consularized).',
          },
          { text: 'Contract Employment.' },
          { text: 'Passport with entries.' },
          { text: "Seaman's Book (seaman)." },
          { text: 'Proof of Remittances.' },
          { text: '6 months Bank Statement.' },
          { text: 'SPA.' },
        ],
      },
    ],
  },

  // ---- Buyer rights under Philippine law (Bench, 2026-10-01) -------------------------------------
  // General summaries of the statutes themselves, each citing its section, checked against the
  // official text on lawphil.net (RA 6552, PD 957, RA 11201) on 2026-10-01. They are deliberately
  // NOT presented as PMDI policy: Philip never invents a company policy, and the buyer's Contract to
  // Sell sets the actual terms. Each `law-*` entry opens with LEGAL_INFO_NOTE (knowledgeBase.test.ts).
  // PMDI could not be reached to review them, so they were re-read against the statutes instead and
  // hold only what the law or this system guarantees: no PMDI term, fee, place or procedure is stated.
  {
    id: 'law-missed-installments',
    question: 'What happens if I miss installment payments? (Maceda Law)',
    keywords: ['maceda', 'grace period', 'missed payment', 'missed payments', 'cash surrender'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text:
          'Republic Act No. 6552, the Realty Installment Buyer Protection Act ("Maceda Law"), protects buyers of residential real estate who pay in installments. It does not cover industrial lots or commercial buildings.',
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Paid at least two years:',
            text:
              'you get a grace period of one month for every year of installments paid, to pay what is due without additional interest (usable once every five years). If the contract is cancelled, you are entitled to a refund (cash surrender value) of 50% of the total payments made, plus 5% more for every year after five years of installments, up to 90%. Down payments, deposits and option money count as payments made (Section 3).',
          },
          {
            label: 'Paid less than two years:',
            text: 'you get a grace period of at least 60 days from the date the installment fell due (Section 4).',
          },
          {
            label: 'Cancellation:',
            text:
              'it takes effect only 30 days after you receive a notice of cancellation or demand for rescission by notarial act (and, if you paid at least two years, after the cash surrender value is paid to you).',
          },
          {
            label: 'Before cancellation:',
            text:
              'you may update your account during the grace period to reinstate the contract, or sell or assign your rights to another person by notarial act (Section 5).',
          },
        ],
      },
    ],
  },
  {
    id: 'law-pay-in-advance',
    question: 'Can I pay ahead or pay off my balance early?',
    keywords: ['pay in advance', 'advance payment', 'pay ahead', 'pay off'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text:
          'Under Section 6 of Republic Act No. 6552, a buyer paying in installments may pay any installment, or the full unpaid balance of the purchase price, in advance at any time without interest, and have the full payment annotated on the certificate of title.',
      },
      {
        type: 'p',
        text:
          'Philview does not accept online payments. To pay ahead, contact our accounting team, who will tell you the exact amount and how to pay.',
      },
    ],
  },
  {
    id: 'law-subdivision-protections',
    question: 'What protections do I have when buying in a subdivision? (PD 957)',
    keywords: ['pd 957', 'license to sell', 'buyer protection', 'my rights', 'buyer rights'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text:
          "Presidential Decree No. 957, the Subdivision and Condominium Buyers' Protective Decree, sets rules that developers must follow:",
      },
      {
        type: 'ul',
        items: [
          {
            label: 'Registration and license to sell:',
            text: 'a project must be registered, and the developer must hold a license to sell, before lots or units are sold (Sections 4 and 5).',
          },
          {
            label: 'Development as advertised:',
            text:
              'the facilities, improvements and utilities shown in the approved plans and advertising must be built within one year of the license to sell, or another period set by the regulator (Section 20).',
          },
          {
            label: 'No forfeiture if the developer fails:',
            text:
              'if the developer does not develop the project according to the approved plans and timeline, you may stop paying after giving notice, without forfeiting what you have paid, and ask for a refund of the total amount paid including amortization interest (excluding delinquency interest), with interest at the legal rate (Section 23).',
          },
          {
            label: 'Mortgages:',
            text: "the developer may not mortgage a lot or unit without the regulator's prior written approval (Section 18).",
          },
        ],
      },
    ],
  },
  {
    id: 'law-title-delivery',
    question: 'When do I receive the title to my property?',
    keywords: ['title transfer', 'land title', 'certificate of title', 'deed of sale'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text:
          'Under Section 25 of Presidential Decree No. 957, the developer must deliver the title of the lot or unit to the buyer upon full payment. No fee may be charged for issuing the title other than those required to register the deed of sale with the Registry of Deeds.',
      },
      {
        type: 'p',
        text:
          "In Philview, your property's progress, from reservation to title transfer, is shown on your My Properties page as our team records each step.",
      },
    ],
  },
  {
    id: 'law-taxes-fees',
    question: 'What taxes and fees come with buying a property?',
    keywords: ['taxes', 'transfer tax', 'documentary stamp', 'registration fees', 'closing costs'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text:
          'A property purchase involves taxes and fees set by national and local law, such as documentary stamp tax, local transfer tax and Registry of Deeds registration fees. The rates depend on the property and its location, and who pays each one depends on the law and on your Contract to Sell.',
      },
      {
        type: 'p',
        text: 'Philip does not estimate these amounts. Please ask our accounting team for the amounts that apply to your property.',
      },
    ],
  },
  {
    id: 'law-complaints',
    question: 'Where can I raise a concern or complaint about my purchase?',
    keywords: ['complaint', 'complaints', 'dhsud', 'hsac', 'hlurb'],
    answer: [
      { type: 'p', text: LEGAL_INFO_NOTE },
      {
        type: 'p',
        text: 'Please talk to us first: ask Philip in Philview to pass your concern to our team, or contact our office, and our team will respond.',
      },
      {
        type: 'p',
        text:
          'Under Republic Act No. 11201, the Department of Human Settlements and Urban Development (DHSUD) regulates subdivisions and condominiums (Section 25), and the Human Settlements Adjudication Commission (HSAC, formerly HLURB) hears cases between buyers and developers, including claims for refund (Sections 12 and 16).',
      },
    ],
  },
  {
    id: 'law-data-privacy',
    question: 'How is my personal information protected?',
    keywords: ['data privacy', 'personal data', 'personal information'],
    answer: [
      {
        type: 'p',
        text:
          'Philview handles personal information under Republic Act No. 10173, the Data Privacy Act of 2012. Our Privacy Policy (philview.org/privacy) explains what we collect and why, who processes it, how long we keep it, your rights to access, correct and object, and how to complain to the National Privacy Commission.',
      },
    ],
  },
];

export const BUYING_GUIDE_STEPS = [
  {
    title: 'Assess your lifestyle and priorities',
    body:
      'Consider your family size, future plans, and daily needs. Make sure the property fits your long-term lifestyle goals.',
  },
  {
    title: 'Explore location and accessibility',
    body:
      'Choose an area that is accessible to your workplace, schools, and key establishments. Proximity to roads and public transport matters.',
  },
  {
    title: 'Review property features and amenities',
    body:
      'Examine the lot size, orientation, and nearby amenities. Check utilities, drainage, and community facilities for convenience.',
  },
  {
    title: 'Understand pricing and financing options',
    body:
      'Set a realistic budget and explore payment plans. Consider available in-house or bank financing options for flexibility.',
  },
  {
    title: 'Consult with experts',
    body:
      'Schedule a site visit and talk with the PMDI team. Get clear answers before making a final decision.',
  },
];

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const matchesKeyword = (lowerMessage: string, keyword: string): boolean =>
  new RegExp(`\\b${escapeRegExp(keyword)}\\b`).test(lowerMessage);

export function flattenFaqAnswer(item: FaqItem): string {
  const lines: string[] = [];
  for (const block of item.answer) {
    if (block.type === 'p') {
      lines.push(block.text);
    } else {
      for (const entry of block.items) {
        lines.push(entry.label ? `- ${entry.label} ${entry.text}` : `- ${entry.text}`);
      }
    }
  }
  return lines.join('\n');
}

/**
 * Detector for the LLM path: should this message get the knowledge base injected
 * into the prompt? Broader than the fallback keywords — a false positive only
 * costs prompt tokens, a false negative costs a grounded answer.
 */
const KNOWLEDGE_TRIGGERS = [
  ...new Set(FAQ_ITEMS.flatMap((item) => item.keywords ?? [])),
  'buy', 'buyer', 'buying', 'purchase', 'purchasing', 'rent',
  'process', 'procedure', 'steps', 'guide', 'faq', 'policy', 'policies',
  'located', 'hours', 'available',
];

export function messageNeedsKnowledge(message: string): boolean {
  const lower = message.toLowerCase();
  return KNOWLEDGE_TRIGGERS.some((keyword) => matchesKeyword(lower, keyword));
}

/**
 * Keyword-matched single FAQ answer for the LLM-down fallback routers. Returns
 * the flattened official answer, or null when nothing matches. Every router
 * checks its action intents (schedule, cancel, balance, ...) BEFORE calling
 * this, so knowledge never hijacks an actionable request.
 */
export function findFaqAnswer(message: string): string | null {
  const lower = message.toLowerCase();
  const match = FAQ_ITEMS.find((item) =>
    (item.keywords ?? []).some((keyword) => matchesKeyword(lower, keyword))
  );
  return match ? flattenFaqAnswer(match) : null;
}

/**
 * Full knowledge block for Philip's system prompt (context stuffing — see the
 * header comment). Includes every FAQ and the buyer's guide steps.
 */
export function buildKnowledgeChatContext(): string {
  const faqLines = FAQ_ITEMS.map(
    (item) => `Q: ${item.question}\nA: ${flattenFaqAnswer(item)}`
  );
  const guideLines = BUYING_GUIDE_STEPS.map(
    (step, index) => `${index + 1}. ${step.title} — ${step.body}`
  );
  return [
    'Company knowledge base (official FAQ and buyer\'s guide content — authoritative for policy, process, and requirement questions; answer such questions only from this, never from memory):',
    'Answers that begin "General information about Philippine law" summarise the law, not PMDI policy: say so, cite the law as given, never add rates, amounts or deadlines that are not written here, and suggest asking the team about the customer\'s own contract.',
    ...faqLines,
    "Buyer's guide steps (residential):",
    ...guideLines,
  ].join('\n\n');
}
