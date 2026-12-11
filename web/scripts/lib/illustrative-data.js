'use strict';

/**
 * Philview's ILLUSTRATIVE listing data (Bench, 2026-10-09).
 *
 * PMDI could not supply real specifications or prices, and what production held contradicted
 * itself: every listing was 3 bed / 2 bath / 75 sqm, five had no description, one house was typed
 * Condominium, and two were priced below the bare lot they stand on. Bench decided the system
 * carries its own sample data instead, on three conditions that this file and its test hold:
 *
 * 1. **It is labelled.** The site shows `SAMPLE_DATA_NOTICE` (src/lib/sampleDataNotice.ts) in both
 *    footers and on every listing page; the manuscript says the same.
 * 2. **Every price follows from one rule**, so the set cannot contradict itself again:
 *
 *      price = lot area x LOT_RATE + floor area x BUILDING_RATE, rounded to the nearest 10,000
 *
 *    `LOT_RATE` is the rate the app already uses for a bare lot (`ESTATE_DEFAULT_PRICE_PER_SQM`,
 *    pinned equal by the test). `BUILDING_RATE` is the ONE invented constant; change it and every
 *    price moves together. A row may instead carry `confirmedPrice`: a figure Bench confirmed,
 *    kept as is, from which that row's floor area was derived.
 * 3. **Nothing a customer could act on wrongly is invented.** No payment channels, no bank
 *    details, no amenities: descriptions are built only from the numbers below and the storey
 *    count already on the record.
 *
 * Applied by `scripts/apply-illustrative-data.js` (dry-run by default). Plain data and pure
 * functions only, so the unit test can import it.
 */

const LOT_RATE = 34000;
const BUILDING_RATE = 38000;
const ROUND_TO = 10000;

/** One row per listing. `lotAreaSqm` is NOT written: it is what production must already hold. */
const LISTINGS = [
  { id: 'faquGAMpwTg9C8LnfQCE', name: 'Villa Hasen', block: 8, lotAreaSqm: 216, type: 'House and Lot', bedrooms: 4, bathrooms: 3, floorArea: 150 },
  { id: 'hmYrpTFeobqoxHLMMbAI', name: 'Malolos Home II', block: 8, lotAreaSqm: 216, type: 'House and Lot', bedrooms: 3, bathrooms: 2, floorArea: 110 },
  { id: 'nxgNe4jtnKj8TmQA9r1o', name: 'Le Top House', block: 8, lotAreaSqm: 216, type: 'House and Lot', bedrooms: 3, bathrooms: 2, floorArea: 125 },
  { id: 'sbs58wkNQjt6oQgpPbgH', name: 'Oakwood Quartz Mansion', block: 8, lotAreaSqm: 321, type: 'House and Lot', bedrooms: 5, bathrooms: 4, floorArea: 260 },
  { id: 'tCBn5FndsBBDWnAnb2MM', name: 'Tierra Vista', block: 14, lotAreaSqm: 262, type: 'House and Lot', bedrooms: 3, bathrooms: 2, floorArea: 95 },
  // 23,000,000 was confirmed by Bench on 2026-09-30. Its floor area is what the rule implies:
  // (23,000,000 - 299 x 34,000) / 38,000 = 337.7, taken as 340.
  { id: 'vIqa3caka6odbrgWPQnq', name: 'Summerfield Home', block: 14, lotAreaSqm: 299, type: 'House and Lot', bedrooms: 5, bathrooms: 5, floorArea: 340, confirmedPrice: 23000000 },
];

/** A lot whose `propertyId` names a listing that no longer exists. The link is removed. */
const DANGLING_LOT_LINKS = [{ lotId: 'blk8-lot8', propertyId: 'QUWFHuXj6jwNAdbSKHKE' }];

function lotPart(row) {
  return row.lotAreaSqm * LOT_RATE;
}

function housePart(row) {
  return row.floorArea * BUILDING_RATE;
}

function computePrice(row) {
  if (typeof row.confirmedPrice === 'number') return row.confirmedPrice;
  return Math.round((lotPart(row) + housePart(row)) / ROUND_TO) * ROUND_TO;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function word(n) {
  return NUMBER_WORDS[n] ?? String(n);
}

/**
 * The listing's description: the row's own numbers and nothing else. `stories` comes from the
 * production record (it was already there and is not part of this data set); without it the
 * sentence simply does not mention storeys.
 */
function describe(row, stories) {
  const storeys = Number.isInteger(stories) && stories > 0 ? `${word(stories)}-storey ` : '';
  return (
    `A ${storeys}house with ${word(row.bedrooms)} bedrooms and ${word(row.bathrooms)} bathrooms, ` +
    `${row.floorArea} sqm of floor area on a ${row.lotAreaSqm} sqm lot in Block ${row.block}, Malolos Heights Estate.`
  );
}

/** "3 Bedrooms", "2 bathrooms": a feature that restates a spec, and here contradicted the new one. */
const SPEC_SHAPED_FEATURE = /^\s*\d+\s*(?:bed(?:room)?s?|bath(?:room)?s?)\s*$/i;

function cleanFeatures(features) {
  return (Array.isArray(features) ? features : []).filter((f) => typeof f === 'string' && !SPEC_SHAPED_FEATURE.test(f));
}

/** The fields this data set owns on one `properties/{id}` document. */
function buildListingUpdate(row, current = {}) {
  return {
    type: row.type,
    bedrooms: row.bedrooms,
    bathrooms: row.bathrooms,
    floorArea: row.floorArea,
    price: computePrice(row),
    description: describe(row, Number(current.stories)),
    features: cleanFeatures(current.features),
  };
}

module.exports = {
  LOT_RATE,
  BUILDING_RATE,
  ROUND_TO,
  LISTINGS,
  DANGLING_LOT_LINKS,
  lotPart,
  housePart,
  computePrice,
  describe,
  cleanFeatures,
  buildListingUpdate,
};
