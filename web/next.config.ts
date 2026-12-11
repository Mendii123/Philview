import type { NextConfig } from "next";
import { buildCsp, buildReportTo, CSP_HEADER_NAME } from "./src/lib/csp";

type FirebaseWebAppConfig = Partial<{
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId: string;
}>;

const readFirebaseWebAppConfig = (): FirebaseWebAppConfig => {
  const raw = process.env.FIREBASE_WEBAPP_CONFIG;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as FirebaseWebAppConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const pickString = (...values: unknown[]) => {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value;
  }
  return "";
};

const firebaseWeb = readFirebaseWebAppConfig();

/**
 * Security response headers.
 *
 * Added after checking what this app actually needs rather than from a checklist — and the check
 * mattered, because the backlog item that prompted it ("CORS and CSRF are absent") turned out not
 * to apply here at all: nothing in this app uses cookies, so there are no ambient credentials for
 * a CSRF to ride, and absent CORS headers is already the restrictive default.
 *
 * Every value below is chosen against a verified fact about the codebase:
 *   - nothing needs to embed this app, so framing is denied outright. The app embeds *other*
 *     origins (Maps/YouTube in `PropertyDetailPage`), which these headers do not affect —
 *     `frame-ancestors` governs who may frame US, not whom we may frame.
 *   - there is no `getUserMedia`, `navigator.geolocation` or `capture=` anywhere in `src`, so
 *     camera/microphone/geolocation are disabled. **If a web camera flow is ever added, update
 *     this list in the same commit or the feature will silently not work.**
 *
 * The full `Content-Security-Policy` comes from `src/lib/csp.ts` (enforced since 2026-09-30, after a
 * browser pass over every surface). This app loads Google Maps, reCAPTCHA, Firebase, YouTube and
 * Unsplash and Next injects inline scripts, so every origin there is measured or derived with a
 * reason recorded beside it.
 */
const SECURITY_HEADERS = [
  // Clickjacking. This matters more than it looks on a CRM: staff approve payments and respond to
  // quotations in one click, which is exactly what a framed UI redresses.
  { key: "X-Frame-Options", value: "DENY" },
  // Q38: the full policy, ENFORCED since 2026-09-30 -- which is why the separate
  // `Content-Security-Policy: frame-ancestors 'none'` header that used to sit here is gone: the full
  // policy carries `frame-ancestors 'none'` itself, and two headers of one name is a merge Next does
  // not promise. If `REPORT_ONLY` is ever flipped back to `true`, RESTORE that separate header in the
  // same commit, or clickjacking protection silently drops to X-Frame-Options alone.
  // See src/lib/csp.ts for what each origin is for.
  { key: CSP_HEADER_NAME, value: buildCsp() },
  { key: "Report-To", value: buildReportTo() },
  // Stops the browser second-guessing Content-Type. Relevant here because `glb-proxy` streams
  // upstream bytes back with a passed-through content type.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Paths carry record ids; this keeps full URLs from leaking to third-party origins.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Verified unused in `src` — see the note above before changing.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // One year, subdomains included. `preload` is deliberately omitted: it is hard to reverse and
  // requires submitting the domain to the browser preload list.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['@modelcontextprotocol/sdk', '@huggingface/inference'],
  /**
   * Stop advertising the framework in an `X-Powered-By: Next.js` response header.
   *
   * Low severity on its own -- the framework is inferable from `/_next/static/...` paths anyway --
   * but it is free to remove and it is the one header here that exists purely to help an attacker
   * narrow a version-specific exploit to try. Everything else in SECURITY_HEADERS is a control;
   * this was the only line that was pure disclosure.
   */
  poweredByHeader: false,
  /**
   * Turns off Next's image optimizer, which took the whole site down on 2026-09-04.
   *
   * Every HTML route began returning 500 immediately after a deploy, with App Hosting logging
   * `ERR_DLOPEN_FAILED: libvips-cpp.so.8.18.6: cannot open shared object file` and
   * `Failed to load external module sharp-...`. Next 16 loads `sharp` at startup to serve
   * `/_next/image`, and when its native libvips sibling is missing from the container the failure
   * is not confined to images -- server rendering dies for every request, on every route.
   *
   * Disabling it costs this app NOTHING, which is what makes this a fix rather than a workaround:
   * there are **zero** `next/image` imports in `src/`. Every image goes through
   * `components/figma/ImageWithFallback.tsx`, which renders a plain `<img>`. The optimizer was
   * never on a code path this app uses -- it was a startup dependency and an outage risk and
   * nothing else. If `next/image` is ever adopted, revisit this together with making sure the
   * container actually ships libvips.
   *
   * Not caused by a dependency change: `package.json` had not moved since 2026-09-01, which
   * predates the last healthy deploy, so the resolution changed underneath us at build time.
   * That also means the previous build would likely fail the same way if rebuilt today, which is
   * why the fix is forward rather than a rollback.
   */
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  env: {
    NEXT_PUBLIC_FIREBASE_API_KEY: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      firebaseWeb.apiKey
    ),
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      firebaseWeb.authDomain
    ),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      firebaseWeb.projectId
    ),
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      firebaseWeb.storageBucket
    ),
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      firebaseWeb.messagingSenderId
    ),
    NEXT_PUBLIC_FIREBASE_APP_ID: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      firebaseWeb.appId
    ),
    NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID: pickString(
      process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
      firebaseWeb.measurementId
    ),
  },
};

export default nextConfig;
