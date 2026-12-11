# Philview — Web

Next.js real-estate platform for **Philstar Marketing & Development Inc. (PMDI)**, built as an
academic thesis system for the **Malolos Heights Estate** development.

Live at **https://philview.org**.

> Until 2026-09-14 this file was verbatim `create-next-app` boilerplate — its only commit was
> `89f2ab4 Initial commit from Create Next App`. It mentioned neither Philview, PMDI, Firebase nor
> the thesis, and three of its instructions were actively wrong here (edit `app/page.tsx`, deploy on
> Vercel, "loads Geist"). If you find it quoted anywhere as onboarding material, that is stale.

## What this is

A multi-platform system — this folder is the **web** half.

| | |
|---|---|
| **Web** (this folder) | Five staff dashboards (owner, director, broker, accountant, marketing) + the customer portal + the public marketing site |
| **Android** | Customer-facing app in [`../mobile/`](../mobile/), **same Firebase backend** |
| **Shared** | Firestore data model, Auth, Storage, the Philip AI logic, and the appointment / inquiry / notification flows |

**Any change to a Firestore field, a collection, an API-route contract, or a notification flow
affects the Android app too.** Ask that question before implementing.

## Documentation — start here, in this order

1. **[`DEVELOPER_GUIDE.md`](./docs/DEVELOPER_GUIDE.md)** — the real architecture document, and by far the most detailed:
   routing, auth/session flow, data-access helpers, every API route, Firestore collections, the
   commands, environment variables, and the non-obvious details that have cost outages.
2. **`PHILVIEW_System_Scope.md`** — authoritative thesis scope. **Section 14 is the
   out-of-scope list; read it before adding any feature.**
3. **[`GUIDELINES.md`](./GUIDELINES.md)** — scope guardrails and coding standards.

Where any of these disagree, **`DEVELOPER_GUIDE.md` and the code win.**

## Quick start

```bash
npm install
npm run dev          # Turbopack dev server on http://localhost:3000
```

`npm run dev` talks to **real production Firestore**, not an emulator. A new Firestore rule must be
deployed before it works even locally.

## Validate a change — all three, none optional

```bash
npm run lint
npx tsc --noEmit     # Vitest strips types and never checks them; a real type error
                     # passes a fully green suite. CI runs this as its own step.
npm run test         # Vitest; single file: npx vitest run src/__tests__/<name>.test.ts
npx playwright test  # E2E, read-only against real demo accounts
```

## Hard scope constraints

- No online payments or payment gateways
- No autonomous AI approvals — Philip escalates to staff
- AR is **mobile-only** and **interior/furniture-only** (no structural or exterior changes, and
  §14 puts AR-on-web out of scope — `src/types/model-viewer.d.ts` enforces this at typecheck time)
- Philip never fabricates prices, availability, or policies
- Financial data is read-only for clients
- Archived accounts are blocked from login

## Deployment

Firebase App Hosting (Cloud Run, `asia-southeast1`). **Deploys are manual — pushing to `main` ships
nothing.** See the Commands section of `DEVELOPER_GUIDE.md` for the deploy command and the
verify-by-behaviour procedure that must follow it.
