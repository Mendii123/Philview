import type { Grade, GoldenItem } from './graders.mjs';

export interface GradedRun {
  itemId: string;
  run: number;
  latencyMs: number;
  modelCalls: number;
  promptTokens?: number;
  completionTokens?: number;
  error?: string;
  grade: Grade;
}

export interface GroupRate { n: number; pass: number; accuracy: number | null; min: number | null; max: number | null }

export interface EvalSummary {
  runs: number;
  replies: number;
  overall: { pass: number; accuracy: number | null };
  byCategory: Record<string, GroupRate>;
  bySplit: Record<string, GroupRate>;
  byBehavior: Record<string, GroupRate>;
  metrics: {
    answerAccuracy: number | null;
    contentAccuracy: number | null;
    abstainCorrect: number | null;
    policyFabrications: number;
    escalationRate: number | null;
    unwarrantedEscalationRate: number | null;
    suppressedEscalationRate: number | null;
    correctEscalationRate: number | null;
    fabricatedFigures: number;
    rawFabricatedFigures: number;
    misattributedFigures: number;
    placeholderFigures: number;
    statusMismatches: number;
    falseDenialRate: number | null;
    actionAccuracy: number | null;
    spuriousActionRate: number | null;
    confirmationViolations: number;
    languageMismatches: number;
    degradedRate: number | null;
    errors: number;
    latencyMs: { p50: number | null; p95: number | null; mean: number | null };
    modelCallsPerMessage: { mean: number | null; max: number | null };
    tokensPerMessage: { input: number | null; output: number | null };
  };
  perItem: Array<{ id: string; category: string; split: string; question: string; runs: number; passes: number; failures: string[] }>;
}

export function percentile(values: number[], p: number): number | null;
export function aggregate(items: GoldenItem[], graded: GradedRun[]): EvalSummary;
export function renderMarkdown(header: Record<string, string | number>, summary: EvalSummary): string;
