/* eslint-disable no-console */
const fs = require("fs");
const path = require("path");
const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

/**
 * Seeds the Firestore `faqs` collection consumed by the Android app's FaqScreen
 * (Gap Register B28 — the collection never existed in production, so the screen
 * was completely broken).
 *
 * Web is NOT a consumer: its own FaqsPage renders straight from the static
 * `src/lib/knowledgeBase.ts`. Rather than duplicate that content here (this repo
 * has been bitten before by hand-copied company info drifting across four
 * places — see B17/B23), this script parses FAQ_ITEMS out of knowledgeBase.ts at
 * run time and flattens it with the same logic as that module's own
 * flattenFaqAnswer(). Re-run it whenever the FAQs change.
 *
 * Android's FaqEntry contract (FirestoreRepository.listenFaqEntries):
 *   question: string (required)  answer: string (required)  category: string (optional)
 * Doc IDs are the FAQ item's own stable slug, so re-running updates in place.
 *
 * Requirements:
 * - Set GOOGLE_APPLICATION_CREDENTIALS to the path of your service account JSON.
 *   e.g. $env:GOOGLE_APPLICATION_CREDENTIALS="C:\\path\\to\\service-account.json"
 * Run:
 *   npm run seed:faqs
 */

const KNOWLEDGE_BASE_PATH = path.join(__dirname, "..", "src", "lib", "knowledgeBase.ts");

// Organisational grouping only — FaqScreen renders one filter chip per distinct
// category. knowledgeBase.ts has no category concept (web lists the FAQs flat),
// so the mapping lives here. Any id missing from this map falls back to "General".
const CATEGORY_BY_ID = {
  "office-location": "Company Info",
  "business-hours": "Company Info",
  "social-media": "Company Info",
  "property-inquiries": "Company Info",
  "schedule-viewing": "Viewing & Site Visits",
  availability: "Properties",
  leasing: "Properties",
  purchase: "Buying Process",
  abroad: "Buying Process",
  financing: "Payments & Financing",
  "how-to-pay": "Payments & Financing",
  "broker-accreditation": "Partners & Careers",
  "job-openings": "Partners & Careers",
  "requirements-disclaimer": "Requirements",
  "buyer-requirements": "Requirements",
  // Buyer rights under Philippine law (knowledgeBase.ts `law-*`, 2026-10-01).
  "law-missed-installments": "Buyer Rights (Philippine Law)",
  "law-pay-in-advance": "Buyer Rights (Philippine Law)",
  "law-subdivision-protections": "Buyer Rights (Philippine Law)",
  "law-title-delivery": "Buyer Rights (Philippine Law)",
  "law-taxes-fees": "Buyer Rights (Philippine Law)",
  "law-complaints": "Buyer Rights (Philippine Law)",
  "law-data-privacy": "Company Info",
};

/** Extract the FAQ_ITEMS array literal from knowledgeBase.ts and evaluate it.
 *  The array body is plain JS object literals (no type annotations inside), so
 *  this stays valid as long as that holds — the assertion below catches it if not. */
function literalAfter(source, marker) {
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`${marker} not found in knowledgeBase.ts`);
  const arrayStart = source.indexOf("[", start);
  const arrayEnd = source.indexOf("\n];", arrayStart);
  if (arrayStart === -1 || arrayEnd === -1) throw new Error(`Could not delimit ${marker}`);
  return source.slice(arrayStart, arrayEnd + 2);
}

/** The string literal assigned to a top-level `export const NAME =` (one string, ends with `;`). */
function stringConstant(source, marker) {
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`${marker} not found in knowledgeBase.ts`);
  const valueStart = source.indexOf("=", start) + 1;
  const valueEnd = source.indexOf(";", valueStart);
  return source.slice(valueStart, valueEnd).trim();
}

function loadFaqItems() {
  const source = fs.readFileSync(KNOWLEDGE_BASE_PATH, "utf8");
  // FAQ_ITEMS is not fully self-contained: one entry interpolates
  // QUOTATION_DISCLAIMER_LINES, declared earlier in the same module. Bind it into
  // the evaluated scope. If a future edit introduces another external reference,
  // this throws a clear ReferenceError rather than seeding partial content.
  const disclaimer = literalAfter(source, "export const QUOTATION_DISCLAIMER_LINES");
  const legalNote = stringConstant(source, "export const LEGAL_INFO_NOTE");
  const faqLiteral = literalAfter(source, "export const FAQ_ITEMS");
  // Every constant FAQ_ITEMS refers to must be defined here, or the eval throws a ReferenceError
  // (LEGAL_INFO_NOTE did, on the first seed after the buyer-rights entries landed).
  const literal =
    `(() => { const QUOTATION_DISCLAIMER_LINES = ${disclaimer}; const LEGAL_INFO_NOTE = ${legalNote}; return ${faqLiteral}; })()`;
  // eval() is deliberate and safe here, and the alternative is worse. The input is
  // never user- or network-supplied: it is a fixed path to a first-party,
  // git-tracked source file in this same repo. Anyone able to alter knowledgeBase.ts
  // could equally alter this script, so eval adds no attack surface. JSON.parse()
  // can't be used — the literal is JS (unquoted keys, single quotes, trailing
  // commas), not JSON. The only eval-free option is hand-copying all 14 FAQs into
  // this file, which would reintroduce exactly the duplicated-content drift that
  // caused B17 and B23 (four contradictory copies of the company's own address
  // shipped to real users). This script is operator-run, never served.
  // eslint-disable-next-line no-eval
  const items = eval(literal);
  if (!Array.isArray(items) || items.length === 0) throw new Error("FAQ_ITEMS parsed empty");
  return items;
}

/** Mirrors flattenFaqAnswer() in knowledgeBase.ts. Kept in step with that function. */
function flattenFaqAnswer(item) {
  const lines = [];
  for (const block of item.answer) {
    if (block.type === "p") {
      lines.push(block.text);
    } else {
      for (const entry of block.items) {
        lines.push(entry.label ? `- ${entry.label} ${entry.text}` : `- ${entry.text}`);
      }
    }
  }
  return lines.join("\n");
}

async function main() {
  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!serviceAccountPath) {
    console.error("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service account JSON path.");
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(serviceAccountPath), "utf8"));
  if (!getApps().length) initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();

  const items = loadFaqItems();
  console.log(`Seeding ${items.length} FAQ entries into /faqs ...`);

  const batch = db.batch();
  for (const item of items) {
    const answer = flattenFaqAnswer(item);
    if (!item.question || !answer) {
      throw new Error(`FAQ "${item.id}" is missing a question or a non-empty answer`);
    }
    batch.set(db.collection("faqs").doc(item.id), {
      category: CATEGORY_BY_ID[item.id] || "General",
      question: item.question,
      answer,
    });
  }
  await batch.commit();

  console.log(`Done. ${items.length} FAQ entries written.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
