/**
 * Text normalisation for Philip's retrieval and guards: a tokeniser, a light English stemmer, English
 * and Tagalog stop words, and a Taglish query-expansion lexicon.
 *
 * Philip REPLIES in English (Bench decision 3, 2026-10-02) but must UNDERSTAND Filipino and Taglish
 * questions, so the lexicon adds English tokens to a Tagalog query ("magkano" -> price) while keeping
 * the original tokens. Pure, no dependency, no node:crypto.
 */

/** Lowercase, strip diacritics, curly quotes to straight. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”″]/g, '"')
    .toLowerCase();
}

const STOP_WORDS_EN = [
  'a', 'about', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'been', 'but', 'by', 'can', 'could',
  'did', 'do', 'does', 'for', 'from', 'get', 'got', 'had', 'has', 'have', 'he', 'her', 'here', 'hi', 'him', 'his',
  'how', 'i', 'if', 'im', 'in', 'into', 'is', 'it', 'its', 'just', 'let', 'like', 'me', 'might', 'more', 'much',
  'must', 'my', 'need', 'no', 'not', 'now', 'of', 'ok', 'okay', 'on', 'or', 'our', 'out', 'please', 'pls', 'say',
  'she', 'should', 'so', 'some', 'tell', 'than', 'thank', 'thanks', 'that', 'the', 'their', 'them', 'then',
  'there', 'these', 'they', 'this', 'those', 'to', 'too', 'u', 'up', 'us', 'very', 'want', 'was', 'way', 'we',
  'were', 'what', 'whats', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'would', 'yes', 'you', 'your',
  'yours', 'guys', 'know', 'still', 'also', 's', 't', 'll', 've', 're', 'd', 'm',
];

const STOP_WORDS_TL = [
  'ang', 'ng', 'na', 'ba', 'po', 'opo', 'yung', 'iyong', 'mga', 'sa', 'niyo', 'nyo', 'ninyo', 'ko', 'mo', 'ka',
  'ako', 'kayo', 'kami', 'tayo', 'namin', 'natin', 'nila', 'siya', 'si', 'ni', 'kay', 'ay', 'at', 'pa', 'lang',
  'din', 'rin', 'naman', 'kasi', 'eh', 'e', 'ho', 'nga', 'pala', 'daw', 'raw', 'ito', 'iyan', 'yan', 'yun', 'iyon',
  'dito', 'diyan', 'doon', 'para', 'pero', 'kung', 'may', 'meron', 'mayroon', 'ano', 'sino', 'ung', 'un', 'nung',
  'noong', 'nang', 'talaga', 'sana', 'gusto', 'pwede', 'puwede',
];

export const STOP_WORDS: ReadonlySet<string> = new Set([...STOP_WORDS_EN, ...STOP_WORDS_TL]);

/**
 * Taglish/Filipino -> English expansion. The original token is kept; these are ADDED.
 * Keys are matched after normalisation and before stemming.
 */
export const TAGLISH_LEXICON: Readonly<Record<string, readonly string[]>> = {
  magkano: ['price', 'cost', 'much'],
  presyo: ['price'],
  halaga: ['price', 'cost'],
  bayad: ['payment', 'pay'],
  bayaran: ['payment', 'pay'],
  magbayad: ['payment', 'pay'],
  hulog: ['installment', 'payment', 'amortization'],
  hulugan: ['installment', 'payment', 'amortization'],
  buwanang: ['monthly'],
  buwan: ['month', 'monthly'],
  utang: ['balance', 'due'],
  bahay: ['house', 'home'],
  lupa: ['lot', 'land'],
  lote: ['lot'],
  bili: ['buy', 'purchase'],
  bumili: ['buy', 'purchase'],
  bibili: ['buy', 'purchase'],
  bilhin: ['buy', 'purchase'],
  pagbili: ['buy', 'purchase'],
  saan: ['where', 'location', 'address'],
  nasaan: ['where', 'location', 'address'],
  opisina: ['office'],
  bukas: ['open', 'hours'],
  sarado: ['closed', 'hours'],
  oras: ['hours', 'time'],
  araw: ['day'],
  sabado: ['saturday', 'weekend'],
  linggo: ['sunday', 'weekend', 'week'],
  papeles: ['documents', 'requirements'],
  dokumento: ['documents'],
  kailangan: ['need', 'requirements'],
  requirements: ['requirement', 'documents'],
  titulo: ['title'],
  kontrata: ['contract'],
  kwarto: ['bedroom', 'room'],
  kuwarto: ['bedroom', 'room'],
  silid: ['bedroom', 'room'],
  banyo: ['bathroom'],
  cr: ['bathroom'],
  malapit: ['near', 'nearby'],
  layo: ['distance', 'far'],
  malayo: ['far', 'distance'],
  ilan: ['how', 'many', 'number'],
  kailan: ['when', 'date'],
  tungkol: ['about'],
  kumpanya: ['company'],
  kompanya: ['company'],
  sinong: ['who'],
  nagtatag: ['founded', 'founder'],
  itinatag: ['founded'],
  paano: ['how', 'process', 'steps'],
  proseso: ['process'],
  hakbang: ['steps'],
  available: ['available', 'availability'],
  bakante: ['available'],
  benta: ['sale', 'sold'],
  nabenta: ['sold'],
  reserba: ['reserved', 'reservation'],
  magpareserba: ['reserve', 'reservation'],
  reservation: ['reserve', 'reservation'],
  downpayment: ['down', 'payment'],
  dp: ['down', 'payment'],
  pautang: ['loan', 'financing'],
  loan: ['loan', 'financing'],
  bangko: ['bank'],
  pagibig: ['pag', 'ibig', 'loan', 'financing'],
  hoa: ['homeowners', 'association', 'dues'],
  amenities: ['amenity', 'nearby'],
  paaralan: ['school'],
  eskwelahan: ['school'],
  ospital: ['hospital'],
  simbahan: ['church'],
  palengke: ['market'],
  tindahan: ['store'],
  baha: ['flood', 'flooding'],
  ligtas: ['safe', 'security'],
  seguridad: ['security'],
  telepono: ['phone', 'contact'],
  numero: ['number', 'phone'],
  tawag: ['call', 'phone'],
  tawagan: ['call', 'phone'],
  email: ['email', 'contact'],
  sulat: ['email', 'letter'],
  makausap: ['talk', 'person'],
  kausap: ['talk', 'person'],
  usap: ['talk'],
  ahente: ['agent', 'broker'],
  tao: ['person', 'human'],
  tulong: ['help'],
  tulungan: ['help'],
  reklamo: ['complaint'],
  problema: ['problem', 'issue'],
  sira: ['broken', 'problem'],
  mali: ['wrong', 'error'],
  online: ['online'],
  gcash: ['gcash', 'payment', 'channel', 'ewallet'],
  maya: ['maya', 'payment', 'channel', 'ewallet'],
  paymaya: ['maya', 'payment', 'channel', 'ewallet'],
  padala: ['remittance', 'payment'],
  deposito: ['deposit', 'payment'],
  tseke: ['check', 'cheque'],
  cheke: ['check', 'cheque'],
  ofw: ['ofw', 'abroad', 'overseas'],
  abroad: ['abroad', 'overseas', 'ofw'],
  ibang: ['other'],
  bansa: ['country', 'abroad'],
  trabaho: ['job', 'work', 'employment'],
  negosyo: ['business', 'self', 'employed'],
  sweldo: ['income', 'salary', 'payslip'],
  sahod: ['income', 'salary', 'payslip'],
  turnover: ['turnover', 'handover'],
  susi: ['keys', 'turnover'],
  tapos: ['finished', 'complete'],
  promo: ['promo', 'discount'],
  diskwento: ['discount', 'promo'],
  tawad: ['discount'],
  libre: ['free'],
  privacy: ['privacy', 'data'],
  datos: ['data', 'personal'],
  personal: ['personal', 'data'],
  lisensya: ['license'],
  sukat: ['area', 'size', 'sqm'],
  laki: ['size', 'area'],
  kalaki: ['size', 'area'],
  pinakamura: ['cheapest', 'lowest', 'price'],
  mura: ['cheap', 'affordable', 'price'],
  mahal: ['expensive', 'price'],
  pinakamalaki: ['biggest', 'largest', 'area'],
  tirahan: ['home', 'residential'],
  pamilya: ['family'],
  ar: ['ar', 'augmented', 'reality'],
  litrato: ['photo', 'image'],
  larawan: ['photo', 'image', 'picture'],
  app: ['app', 'mobile', 'android'],
  cellphone: ['phone', 'mobile'],
  selpon: ['phone', 'mobile'],
};

/** Light suffix stemming (s, es, ies, ing, ed). Deliberately conservative. */
export function stem(token: string): string {
  if (token.length <= 3 || /\d/.test(token)) return token;
  if (token.endsWith('ies') && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith('sses')) return token.slice(0, -2);
  if (/(?:ch|sh|x|z)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('ing') && token.length > 5) return token.slice(0, -3);
  if (token.endsWith('ed') && token.length > 4 && !token.endsWith('eed')) return token.slice(0, -2);
  if (token.endsWith('s') && !/(?:ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
}

/** Raw word tokens: normalised, punctuation dropped, letter/digit boundaries split ("pd957" -> pd 957). */
export function wordTokens(text: string): string[] {
  return normalizeText(text)
    .replace(/'/g, '')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Index/query tokens: stop words removed, stemmed. */
export function tokenize(text: string): string[] {
  return wordTokens(text)
    .filter((t) => !STOP_WORDS.has(t))
    .map(stem);
}

/** Query tokens with the Taglish expansions added (originals kept). */
export function tokenizeQuery(text: string): string[] {
  const out: string[] = [];
  for (const raw of wordTokens(text)) {
    const expansion = TAGLISH_LEXICON[raw];
    if (!STOP_WORDS.has(raw)) out.push(stem(raw));
    if (expansion) for (const extra of expansion) out.push(stem(extra));
  }
  return out;
}

/** Content tokens (no stop words), unstemmed — for "is this a short follow-up?" checks. */
export function contentTokens(text: string): string[] {
  return wordTokens(text).filter((t) => !STOP_WORDS.has(t));
}

/** Levenshtein distance, early exit above `max`. */
export function editDistance(a: string, b: string, max = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** FNV-1a, 32-bit, hex. Pure JS (no node:crypto) so the corpus module stays portable. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const ABBREVIATION_BEFORE_DOT = /\b(?:mr|mrs|ms|dr|no|nos|st|inc|corp|co|jr|sr|vs|approx|blk|sq|a\.m|p\.m|e\.g|i\.e)\.$/i;

/**
 * Split into sentences, keeping the terminal punctuation. A newline always ends a sentence. A period
 * after a common abbreviation ("Mr.", "No. 6552", "Inc.", "a.m.") does not.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    const pieces = line.split(/(?<=[.!?])\s+/);
    let carry = '';
    for (const piece of pieces) {
      const joined = carry ? `${carry} ${piece}` : piece;
      if (ABBREVIATION_BEFORE_DOT.test(joined.trim())) {
        carry = joined;
        continue;
      }
      carry = '';
      if (joined.trim()) out.push(joined.trim());
    }
    if (carry.trim()) out.push(carry.trim());
  }
  return out;
}
