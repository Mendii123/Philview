/**
 * The pure half of `lots.ts`: the lot status vocabulary, the estate rate and the lot total.
 *
 * Split out (Philip Grounded Core Plan, Phase 1) because `lots.ts` imports the client Firebase SDK
 * through `@/lib/firebaseClient`, and Philip's server-side facts builder must quote the same rate and
 * compute the same totals without booting the browser SDK on the server. `lots.ts` re-exports
 * everything here, so no existing import changes.
 */

export type LotStatus = "available" | "reserved" | "sold" | "not-available";

export const LOT_STATUSES: readonly LotStatus[] = [
  "available",
  "reserved",
  "sold",
  "not-available",
] as const;

export const isLotStatus = (value: unknown): value is LotStatus =>
  typeof value === "string" && (LOT_STATUSES as readonly string[]).includes(value);

/** Why the Accountant may not delete a lot, or null. The same check as `firestore.rules`. */
export function lotDeleteBlock(lot: { propertyId: string | null; status: LotStatus }): string | null {
  if (lot.propertyId) return "Has a house";
  if (lot.status === "reserved" || lot.status === "sold") return "Reserved or sold";
  return null;
}

/**
 * The estate's published rate, printed on the subdivision plan itself ("LOT PRICE: 34,000/ SQ.M.").
 * A lot with its own `pricePerSqm` overrides it.
 */
export const ESTATE_DEFAULT_PRICE_PER_SQM = 34000;

/**
 * The top of the ESTIMATED range PMDI quotes for a bare lot (team QA 2026-10-19: "estimated rate
 * should be 34,000 - 40,000"). Totals stay computed at the plan's rate, the low end of the range.
 */
export const ESTATE_PRICE_PER_SQM_HIGH = 40000;

export const positiveLotMeasure = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/** The price a lot is offered at, falling back to the estate rate printed on the plan. */
export function lotTotalPrice(lot: { areaSqm: number | null; pricePerSqm: number | null }): number | null {
  const area = positiveLotMeasure(lot.areaSqm);
  if (area === null) return null;
  const rate = positiveLotMeasure(lot.pricePerSqm) ?? ESTATE_DEFAULT_PRICE_PER_SQM;
  const total = area * rate;
  return Number.isFinite(total) && total > 0 ? total : null;
}
