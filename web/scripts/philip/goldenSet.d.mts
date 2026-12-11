import type { GoldenItem, PhilipFixture } from './graders.mjs';

export interface GoldenSet {
  version: string;
  description?: string;
  createdAt?: string;
  categories?: Record<string, string>;
  heldOutNote?: string;
  items: GoldenItem[];
}

export const PLAN_CATEGORY_SIZES: Readonly<Record<string, number>>;
export const PLAN_SPLIT: Readonly<{ dev: number; heldout: number }>;
export function loadJson<T = unknown>(path: string): T;
export function fnv1a(text: string): string;
export function validateGoldenSet(golden: GoldenSet, fixture: PhilipFixture): string[];
export function selectItems(
  golden: GoldenSet,
  options?: { ids?: string[]; split?: 'dev' | 'heldout'; category?: string; limit?: number }
): GoldenItem[];
