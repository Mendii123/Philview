# What production contains

> Moved verbatim from `DEVELOPER_GUIDE.md` on 2026-10-01, when that file reached its 150,000-byte limit for the third time. `DEVELOPER_GUIDE.md` keeps the binding rules and links here; **the detail lives here now, so new modules, routes and scripts in this area are documented in THIS file.** Same maintenance rules: every `file:line` is a snapshot, so state a claim as a value or a mechanism, and re-check the citations for the area you are about to change.

### What production actually contains (measured 2026-09-14)

**The table above is the schema; this is the data.** These numbers rot — **re-measure rather than cite them**; the method and the four conclusions are what last.

How to re-measure, all read-only Firebase MCP calls: `firestore_list_collections` (it lists only collections **holding at least one document** — an empty one does not appear, which is what makes the absences below readable), `firestore_list_documents` with a `mask`, `firestore_list_indexes`, `firebase_get_security_rules`, `apphosting_list_backends`.

**`properties` was SEVEN on 2026-09-14 and is SIX on 2026-10-10** (public REST, read-only; `lots` answered 16 through the same call, as the control). All six carry an `imageEmbedding`, so image search covers the catalogue, and since D5 (2026-09-15) **every listing carries a `lotId`** (six of the 16 lots carry the matching `propertyId`), written by `relocate-properties-to-estate.js` and NOT by the approval path, which has never run in production: `pendingApprovals` holds no `property_listing` at all.

**Empty collections mean different things.** **`transactions` and `paymentSchedules` were EMPTY on 2026-09-14 and are not since 2026-10-12:** the demo client holds one approved payment schedule and four approved transactions, entered through the real screens (accountant submits, Director approves), so `/api/approve-pending`'s two financial branches HAVE executed against production. Its dues sync (`syncScheduleDues`, B97) has run there too, on the transaction branch only: the first three transactions predate it and were reconciled once with Recalculate, and the fourth (approved 2026-10-12) moved the customer's total due and next payment date with no Recalculate. The sync's schedule branch has not run on production. `financial.ts`'s own `runTransaction` still has not run there, because no screen calls it. Both stay covered in the emulator since Q59 (2026-09-22). And **`rateLimits` empty is NOT evidence the limiter never ran** — its TTL reaps a counter up to ~24 h after expiry, so empty only means a quiet day; only a live 429 confirms it works.

**Re-verified rather than assumed:** the **MCP Cloud Run service is live** (`POST /mcp` → 200; a 406, or 405 on a bare `GET`, is the transport, not a fault). B83's composite index was verified `READY` on 2026-09-16.

**Nothing prunes `notifications/`.** ~~B83~~ is fixed, so the bell's 50 now means the newest 50 — but `demo+client@philview.local` held 27 on the account every session signs in with, and the row count only grows.

---

## The listings are illustrative since 2026-10-09

PMDI could not supply real specifications or prices, and production contradicted itself (measured that day: six listings, every one 3 bed / 2 bath / 75 sqm, five with no description, one house typed Condominium, two priced below the lot they stand on, and `lots/blk8-lot8` linked to a listing that no longer exists). Bench decided the system carries its own sample set.

- **The set and its rule:** `scripts/lib/illustrative-data.js`. Price = lot area x `ESTATE_DEFAULT_PRICE_PER_SQM` + floor area x a building rate, rounded to 10,000; one row keeps a price Bench confirmed. The building rate is the only invented constant.
- **Writing it:** `node scripts/apply-illustrative-data.js` reads production and prints the before and after for every field; `--apply` writes. It refuses when a listing's id, name or lot area is not what the set was built from, and is safe to run twice.
- **The label:** `SAMPLE_DATA_NOTICE` in both footers and under the hero of every listing page, mirrored on Android. Keep it while the data is illustrative.
- **Not in the set, on purpose:** payment channels, bank details, amenities. The FAQ `how-to-pay` answers from how the system works instead.
- **To check whether production holds the set:** run the script without `--apply`; "unchanged" on every listing means it does.
