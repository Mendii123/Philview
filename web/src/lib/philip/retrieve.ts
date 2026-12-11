/**
 * BM25 retrieval over Philip's corpus (Philip Grounded Core Plan, "Retrieval", Tier 1).
 *
 * Three weighted fields (title x3, aliases x3, body x1) folded into one bag per passage. There is NO
 * relevance gate: the top TOP_K passages are always included, and K widens to TOP_K_WIDE when the
 * best score is weak, the message is a question and no listing was named ("include more when
 * unsure"). The query is conversation-aware: a short or referring follow-up borrows from the turns
 * before it. Pure; the index is built in memory in a few milliseconds.
 */
import {
  BM25_B,
  BM25_K1,
  FIELD_WEIGHT_ALIASES,
  FIELD_WEIGHT_BODY,
  FIELD_WEIGHT_TITLE,
  RETRIEVAL_TAU_CONF,
  TOP_K,
  TOP_K_WIDE,
} from './config';
import { buildCorpus, type Passage } from './corpus';
import { contentTokens, normalizeText, tokenize, tokenizeQuery } from './text';

export interface Bm25Index {
  passages: Passage[];
  termFreqs: Array<Map<string, number>>;
  docLengths: number[];
  avgDocLength: number;
  docFreq: Map<string, number>;
}

export function createBm25Index(passages: Passage[]): Bm25Index {
  const termFreqs = passages.map((passage) => {
    const tf = new Map<string, number>();
    const add = (tokens: string[], weight: number) => {
      for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + weight);
    };
    add(tokenize(passage.title), FIELD_WEIGHT_TITLE);
    add(tokenize(passage.aliases.join(' ')), FIELD_WEIGHT_ALIASES);
    add(tokenize(passage.text), FIELD_WEIGHT_BODY);
    return tf;
  });
  const docLengths = termFreqs.map((tf) => [...tf.values()].reduce((s, v) => s + v, 0));
  const docFreq = new Map<string, number>();
  for (const tf of termFreqs) for (const term of tf.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  return {
    passages,
    termFreqs,
    docLengths,
    avgDocLength: docLengths.reduce((s, v) => s + v, 0) / Math.max(1, docLengths.length),
    docFreq,
  };
}

let defaultIndex: Bm25Index | null = null;
export function getDefaultIndex(): Bm25Index {
  if (!defaultIndex) defaultIndex = createBm25Index(buildCorpus());
  return defaultIndex;
}

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** Words that make a message lean on what came before it. */
const REFERRING = /\b(it|its|that|this one|that one|this|there|same|what about|how about|and the|ito|iyan|yan|yun|iyon|doon|dun|e yung|paano naman|eh yung)\b/i;

/** A short or referring message is a follow-up and borrows from the conversation (no server state). */
export function isFollowUp(message: string): boolean {
  return contentTokens(message).length < 5 || REFERRING.test(normalizeText(message));
}

/**
 * Weighted query terms: the current message 1.0, and for a follow-up also the previous user turn 0.5,
 * the one before 0.25 and the last assistant turn 0.25.
 */
export function buildRetrievalQuery(message: string, history: HistoryTurn[] = []): Map<string, number> {
  const weights = new Map<string, number>();
  const add = (text: string, weight: number) => {
    for (const token of tokenizeQuery(text)) weights.set(token, Math.max(weights.get(token) ?? 0, weight));
  };
  add(message, 1);
  if (isFollowUp(message)) {
    const users = history.filter((t) => t.role === 'user').map((t) => t.content);
    const lastAssistant = [...history].reverse().find((t) => t.role === 'assistant');
    if (users.length >= 1) add(users[users.length - 1], 0.5);
    if (users.length >= 2) add(users[users.length - 2], 0.25);
    if (lastAssistant) add(lastAssistant.content, 0.25);
  }
  return weights;
}

export interface ScoredPassage {
  passage: Passage;
  score: number;
}

export function scorePassages(query: Map<string, number>, index: Bm25Index = getDefaultIndex()): ScoredPassage[] {
  const n = index.passages.length;
  const scored: ScoredPassage[] = index.passages.map((passage, i) => {
    const tf = index.termFreqs[i];
    const norm = BM25_K1 * (1 - BM25_B + (BM25_B * index.docLengths[i]) / index.avgDocLength);
    let score = 0;
    for (const [term, weight] of query) {
      const f = tf.get(term);
      if (!f) continue;
      const df = index.docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      score += weight * idf * ((f * (BM25_K1 + 1)) / (f + norm));
    }
    return { passage, score };
  });
  return scored.sort((a, b) => b.score - a.score || a.passage.id.localeCompare(b.passage.id));
}

export interface RetrievalResult {
  passages: ScoredPassage[];
  topScore: number;
  confident: boolean;
  k: number;
}

export function retrievePassages(
  query: Map<string, number>,
  options: { isQuestion?: boolean; focusResolved?: boolean; index?: Bm25Index } = {}
): RetrievalResult {
  const ranked = scorePassages(query, options.index);
  const topScore = ranked[0]?.score ?? 0;
  const confident = topScore >= RETRIEVAL_TAU_CONF;
  const widen = !confident && options.isQuestion === true && options.focusResolved !== true;
  const k = widen ? TOP_K_WIDE : TOP_K;
  return { passages: ranked.filter((r) => r.score > 0).slice(0, k), topScore, confident, k };
}
