/**
 * Content-Security-Policy for the Philview web app (Q38).
 *
 * **ENFORCED since 2026-09-30** (Bench: "do what you recommend on csp"). It shipped Report-Only from
 * Q38 until then, because a wrong CSP does not degrade a site, it breaks it — a missing `connect-src`
 * entry takes Firestore offline and with it every page. It was promoted only after a browser pass over
 * every surface came back clean (see `REPORT_ONLY`). Violations still go to `/api/csp-report`, now
 * as reports of things that were actually BLOCKED.
 *
 * **A quiet endpoint is NOT evidence that enforcing is safe.** Until 2026-09-23 the collector answered
 * every report batch over 64 KB with 413 — and Chrome batches a page's violations into one POST, so the
 * loudest pages (a Map View emits ~217) never reached the logs at all: 21 of 50 POSTs in 30 days. The
 * cap is fixed, but the check that actually settles it is a browser pass over every surface, reading
 * the console's report-only lines. That pass is how the Maps, model-viewer and fonts entries below
 * were found: they were MEASURED, where the rest were derived by reading the source.
 *
 * The provenance is recorded per-directive because the next person's hardest question will be "can I
 * delete this?" — and the answer is only ever safe when you know why it was added.
 *
 * Deliberately absent, with reasons:
 *   - Google Fonts **for our own type** — `next/font/google` (IBM Plex Sans, Sans Condensed and Mono
 *     in `layout.tsx`) **self-hosts at build time**, so our fonts are same-origin. The two Google
 *     Fonts origins below are granted for the Maps JavaScript API's OWN stylesheet and font files,
 *     in `style-src` and `font-src` only, and `csp.test.ts` pins both that scope and the premise.
 *   - `eatsuki14-philview-vision.hf.space` — the Hugging Face Space is called **server-side only**,
 *     from `/api/image-search`. The browser never talks to it, so it does not belong in `connect-src`.
 *   - Nonces/hashes instead of `'unsafe-inline'` — needs nonce plumbing through middleware; see
 *     `script-src`.
 */

/**
 * `false` since 2026-09-30, after the browser pass (every public route, Map View, the 3D tab, sign-in
 * with reCAPTCHA, all six roles' dashboards, the Director's 3D layout preview) found exactly one
 * violation, now granted below as `'unsafe-eval'`. Going back to `true` is the emergency switch if
 * enforcement ever breaks a surface: it stops blocking without losing the reports.
 */
export const REPORT_ONLY = false;

export const CSP_REPORT_PATH = "/api/csp-report";

type Directive = readonly [name: string, values: readonly string[]];

const DIRECTIVES: readonly Directive[] = [
  ["default-src", ["'self'"]],

  [
    "script-src",
    [
      "https://challenges.cloudflare.com",
      "'self'",
      // Next injects inline hydration/bootstrap scripts. Removing this needs nonce plumbing through
      // middleware, which is a separate piece of work — not something to smuggle into this one.
      // Also allows the session-hint script in `app/layout.tsx` (Q74), which has no nonce. Adding a
      // nonce or hash source here makes browsers IGNORE 'unsafe-inline', so that script needs the
      // nonce in the same change — `sessionHint.test.ts` fails until it has one.
      "'unsafe-inline'",
      // MEASURED 2026-09-29, the one violation the enforcement pass found: `@gltf-transform/functions`
      // pulls in `ndarray-pixels` -> `ndarray-ops` -> `cwise-compiler`, which builds functions with
      // `Function(...)` AT IMPORT TIME. Both users need it: the Director's 3D layout preview
      // (`buildInteriorLayoutPreviewGlb.ts`) and the accountant's model upload
      // (`normalizePropertyModel.ts`, whose `metalRough` really does run the pixel code for B68).
      // Cost is small because 'unsafe-inline' above already admits inline script; enforcing the rest
      // of this policy (connect/frame/object/base/form) is worth far more than refusing eval. To drop
      // it: move gltf-transform into a Worker served with its own CSP, then delete this line.
      "'unsafe-eval'",
      // model-viewer, loaded as a type="module" script in `app/layout.tsx`.
      "https://ajax.googleapis.com",
      // reCAPTCHA loader — `recaptcha.ts` injects https://www.google.com/recaptcha/api.js
      "https://www.google.com",
      // reCAPTCHA's own internals load from gstatic.
      "https://www.gstatic.com",
      // Firebase Analytics (gtag). `firebaseClient.ts` calls getAnalytics() behind isSupported().
      "https://www.googletagmanager.com",
      // Firebase Auth's popup/redirect helper.
      "https://apis.google.com",
      // The Maps JavaScript API loader and its versioned chunks (`maps-api-v3/api/js/...`): the site
      // plan, the property map and the accountant's location picker. Measured 2026-09-23 — 12
      // violations on one Map View. Named, never `*.googleapis.com`: firebasestorage.googleapis.com
      // and storage.googleapis.com serve UPLOADED files, which must never be runnable script.
      "https://maps.googleapis.com",
    ],
  ],

  [
    "style-src",
    [
      "'self'",
      // Next and styled-jsx emit inline <style>. Same nonce caveat as script-src.
      "'unsafe-inline'",
      // The Maps JavaScript API injects its own Roboto stylesheet. Not for our fonts — see the header.
      "https://fonts.googleapis.com",
    ],
  ],

  [
    "font-src",
    [
      // next/font self-hosts ours, so same-origin plus data: URIs for any inlined glyphs.
      "'self'",
      "data:",
      // The font files that Maps stylesheet points at: 190 violations on one Map View.
      "https://fonts.gstatic.com",
    ],
  ],

  [
    "img-src",
    [
      "'self'",
      // URL.createObjectURL(file) previews in Chatbot and AccountantDashboard.
      "blob:",
      "data:",
      "https://images.unsplash.com",
      "https://firebasestorage.googleapis.com",
      "https://storage.googleapis.com",
      // Google account profile photos after a Google sign-in.
      "https://*.googleusercontent.com",
      // Map tiles/pins.
      "https://maps.gstatic.com",
      "https://www.gstatic.com",
      // Map imagery served from the API host itself: 13 violations on one Map View (2026-09-23).
      "https://maps.googleapis.com",
      // Analytics' tag-diagnostics beacon (`/td`), an image request made by the gtag script-src
      // already allows. Only ever fires after the cookie banner's Accept.
      "https://www.googletagmanager.com",
      // Firestore's WebChannel connectivity probe (`/images/cleardot.gif`): one violation per
      // dashboard load in the 2026-10-22 sweep, all six roles.
      "https://www.google.com",
    ],
  ],

  [
    "connect-src",
    [
      "https://challenges.cloudflare.com",
      "'self'",
      // Firestore, Identity Toolkit, Secure Token and Storage all live under googleapis.com. This is
      // the directive that takes the whole app down if it is wrong.
      "https://*.googleapis.com",
      // Firestore's realtime channel can fall back to a websocket.
      "wss://*.firebaseio.com",
      "https://*.firebaseio.com",
      // Google sign-in.
      "https://accounts.google.com",
      // reCAPTCHA v3's runtime beacons (`recaptcha/api2/clr`, `.../bcn`). XHRs the loader makes
      // itself, so reading `recaptcha.ts` can never find them — production reported 9 on /login.
      "https://www.google.com",
      // model-viewer fetches a GLB's embedded textures back out as blob: URLs: 26 violations per 3D
      // view, all raised inside model-viewer.min.js. Enforced without this, models lose textures.
      "blob:",
      // Firebase Analytics collection.
      "https://*.google-analytics.com",
      "https://*.analytics.google.com",
      // Reverse geocoding for property coordinates.
      "https://nominatim.openstreetmap.org",
    ],
  ],

  [
    "frame-src",
    [
      "https://challenges.cloudflare.com",
      "'self'",
      // reCAPTCHA challenge iframe.
      "https://www.google.com",
      // Map embeds in PropertyDetailPage (`maps.google.com/maps?...&output=embed`).
      "https://maps.google.com",
      // Video embeds in PropertyDetailPage.
      "https://www.youtube.com",
      "https://www.youtube-nocookie.com",
      // Firebase Auth signs in through a handler iframe on the authDomain.
      "https://*.firebaseapp.com",
      "https://accounts.google.com",
    ],
  ],

  // model-viewer decodes/parses off the main thread via blob workers.
  ["worker-src", ["'self'", "blob:"]],

  // Nothing legitimate here, and both are cheap, high-value lockdowns.
  ["object-src", ["'none'"]],
  ["base-uri", ["'self'"]],
  // The app posts only to itself; this blocks a form injected by an XSS from exfiltrating elsewhere.
  ["form-action", ["'self'"]],
  // Clickjacking. Until 2026-09-30 this rode in its own enforced header because the rest of the
  // policy was Report-Only; now that the policy is enforced it lives here only (next.config.ts).
  ["frame-ancestors", ["'none'"]],
];

/** Builds the header value. Kept pure and exported so tests assert the real string. */
export function buildCsp(reportPath: string = CSP_REPORT_PATH): string {
  const body = DIRECTIVES.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
  // `report-uri` is deprecated but still the only directive Safari and older Chrome honour;
  // `report-to` is the modern one. Emitting both is the standard belt-and-braces.
  return `${body}; report-uri ${reportPath}; report-to csp-endpoint`;
}

/** The `Report-To` header that names the group `report-to` above refers to. */
export function buildReportTo(reportPath: string = CSP_REPORT_PATH): string {
  return JSON.stringify({
    group: "csp-endpoint",
    max_age: 10886400,
    endpoints: [{ url: reportPath }],
  });
}

export const CSP_HEADER_NAME = REPORT_ONLY
  ? "Content-Security-Policy-Report-Only"
  : "Content-Security-Policy";

export { DIRECTIVES as CSP_DIRECTIVES };
