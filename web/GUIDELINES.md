# GUIDELINES

## Scope Guardrails

The system must conform to the approved PHILVIEW thesis scope.

Explicit exclusions:
- Online or automated payments
- AI-driven approvals or decision-making
- Property ownership transfer logic
- Structural or exterior AR modifications
- Autonomous customer commitments

## AI Safety and Escalation

- AI responses must be factual, conservative, and scoped.
- When confidence < 100%, escalate to broker/accountant.
- Never auto-resolve:
  - Financial disputes
  - Legal questions
  - Contract-related concerns
- All escalations must be logged and traceable.

## Data Integrity Rules

- Financial data is read-only for customers.
- Archived accounts must not be queried by default.
- Role-based access must be enforced in Firestore rules, not UI only.

## Architecture
- `src/app/[[...slug]]/page.tsx` is the sole entry point; it renders `AppShell`, which maps the URL
  to a page via `getRouteInfo()` (`src/lib/appRoutes.ts`). **`onNavigate` performs REAL navigation,
  not a local-state swap** -- this line said the opposite until 2026-09-14.
  `AppShell.handleNavigate()` calls `router.push(getPathForPage(...))` and `currentPage` is a
  `useMemo` derived from `usePathname()`, so every page is deep-linkable and back/forward-correct.
  Guard redirects use `router.replace()` so a bounced URL leaves no history entry. Do not "fix" this
  into local state.
- Role dashboards live in `src/components/dashboards/`; role IDs are in `src/types/user.ts`.
- Navigation items are centralized in `src/components/Navigation.tsx`.
- Shared UI lives in `src/components/ui/`; prefer these components over ad hoc markup.

## Data and Firebase
- Use helpers in `src/lib/` for Firestore access instead of inline queries.
- Keep data shapes aligned with `src/components/data/mockData.ts` and `src/types`.
- `src/lib/userProfile.ts` enforces profile defaults; respect the archived flag in user docs.
- Seed scripts in `scripts/` require `GOOGLE_APPLICATION_CREDENTIALS`.

## Chat assistant
- **There are TWO routes.** `/api/chat` is the web chatbot and returns `{ reply, action?, actions? }`
  -- the plural `actions[]` arrived with the web/mobile parity work and this file still said
  `{ reply, action }` until 2026-09-14. `/api/mobile-agent` serves Android and returns `actions[]`
  against a Zod schema. Both talk to the MCP server at `MCP_FIREBASE_URL`.
- **Adding an action touches SIX places, plus a seventh special case.** The four-item list that stood
  here omitted the three that fail *silently*, so following it shipped a per-platform capability
  difference rather than a build error. **See `DEVELOPER_GUIDE.md`'s Chat Agent section** for the full list and why each one matters.
- Keep action payloads small and serializable.

## UI and styling
- Tailwind CSS v4 with tokens defined in `src/app/globals.css`.
- Prefer theme classes like `bg-primary` and `text-muted-foreground`.
- Use Philstar brand colors from CSS variables; avoid new hex colors unless needed.
- Fonts are configured in `src/app/layout.tsx`: **IBM Plex Sans, IBM Plex Sans Condensed and
  IBM Plex Mono** (`layout.tsx:2`) -- one superfamily, three cuts, self-hosted at build time by
  `next/font/google`.
  **This line has now been wrong TWICE, which is the whole reason it carries a warning.** It said
  "Geist" until 2026-09-14, inherited from the untouched `create-next-app` README; it was corrected
  that day to `Fraunces` + `Space_Grotesk`, and the Plex swap landed in the same window -- so the
  correction was stale the moment it shipped. **Trust the header comment in `src/lib/csp.ts` over this
  file:** it names the three cuts, and says why the two Google Fonts origins it does allow serve only
  Google Maps' own stylesheet and font files -- never our type. `csp.test.ts` names no family; it pins
  those origins to `style-src`/`font-src` and out of every other directive, and pins `layout.tsx` to
  `next/font`. (Until 2026-09-23 this cited `csp.ts:15` and said the origins were absent from the
  policy; Q53 granted them to Maps that day.) Avoid new font stacks.
- Add `use client` to components that use hooks or browser-only APIs.

## Quality
- TypeScript is strict; avoid `any` and keep props typed.
- Use `@/` imports (TS path alias in `tsconfig.json`).
- **Before merging, all three, and none of them is optional:** `npm run lint`,
  **`npx tsc --noEmit`** and **`npm run test`**. CI runs them as separate steps.
  **A green Vitest run does not typecheck** -- Vitest strips types with esbuild, so a real type error
  passes a fully green suite. This line said only "run lint when possible" until 2026-09-14.
