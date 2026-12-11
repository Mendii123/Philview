/**
 * Q74 -- public pages serve their real body in the server HTML, and a signed-in visitor still never
 * sees signed-out content before their own chrome arrives.
 *
 * **The defect.** `useAuthSession` starts `isAuthInitializing` at `true` and only Firebase's
 * `onAuthStateChanged` flips it, which never fires during SSR. `AppShell` returned the *Loading your
 * workspace* card for as long as that flag was true, so EVERY route's server HTML was that card
 * (measured on philview.org 2026-09-25: 12,281-12,326 bytes, one `<h1>`, and it was the card). The
 * `ssr: true` tier on the nine public pages never produced crawlable HTML.
 *
 * **Why the gate existed, and why simply dropping it would be wrong.** Auth state is only knowable in
 * the browser, and only asynchronously (Firebase keeps the session in IndexedDB). A signed-in visitor
 * to a public route gets a completely different header (the role nav, not the two-tier marketing
 * nav) and, on `/login`, a redirect to their dashboard. Rendering the signed-out page first would
 * show them a frame of the wrong page, then swap it.
 *
 * **The design, in three parts:**
 *
 * 1. `rendersPageBeforeAuthResolves()` -- public routes render their page while auth is pending, on
 *    the server AND on the client's first render (so hydration matches). `/login` is excluded: it is
 *    the one public route that redirects a signed-in user, and its form is `ssr: false` anyway, so
 *    there is no crawlable body to gain there. Role and unknown routes keep the card, unchanged.
 *
 * 2. `SESSION_HINT_SCRIPT` -- a tiny inline script in `<head>` (`app/layout.tsx`) that runs before
 *    the body is parsed, reads the SYNCHRONOUS signals that a session probably exists, and marks
 *    `<html data-session-hint>`. The CSS in `globals.css` then shows the card over the page and hides
 *    the page, until `AppShell` drops `data-auth-pending` once auth resolves. A crawler or a no-JS
 *    client runs no script and gets the full page; an anonymous visitor gets it at first paint.
 *
 * 3. `AppShell` keeps the attribute TRUE to the resolved session afterwards. This is not optional:
 *    `AppShell` REMOUNTS on every client-side navigation (a new `[[...slug]]` param is a new segment
 *    key -- measured 2026-09-26, the `<nav>` node is replaced and the card re-appears), so auth
 *    re-initialises on each one, long after this script ran. Without the sync, someone who signed in
 *    during this page load would see the signed-out header on every public page they then opened.
 *
 * **What a hint can and cannot see.** Only storage that can be read synchronously:
 *   - `philview-remember-until` (`rememberMe.ts`), stamped by every email sign-in with the "remember
 *     me" box ticked -- the default. Firebase itself keeps that session in IndexedDB, which a
 *     blocking script cannot read.
 *   - Firebase's own `firebase:authUser:<apiKey>:[DEFAULT]` key in sessionStorage (an email sign-in
 *     WITHOUT "remember me" uses session persistence) or localStorage (a remembered one, until the
 *     next page load migrates it to IndexedDB). `[DEFAULT]` only: a `secondary` app once created staff
 *     accounts in the browser (removed 2026-10-01; the server creates them now), and a stale key
 *     from it must still not count as a session.
 * A **Google** sign-in or a fresh **sign-up** lives only in IndexedDB and leaves no such trace, so on
 * a brand-new page load those users see the public page with the signed-out header until auth
 * resolves, then their own header. That is a header swap, never a page-to-dashboard swap -- no
 * public route but `/login` redirects a signed-in user, and `/login` keeps the card. Part 3 covers
 * them for the rest of the page load. Closing that last gap would need a NEW storage key, which the
 * Cookie Policy (`legalDocuments.json`) enumerates -- a policy change, not a code one.
 *
 * **A wrong hint is cheap in both directions.** A false positive (say, a leftover stamp with no live
 * session) shows the card until auth resolves -- exactly what every visitor saw before Q74. A false
 * negative is the header swap above.
 *
 * **Dark mode rides along** because it has the same problem for the same reason: `.dark` used to be
 * applied only by `Navigation`'s effect, after hydration. With real content now painted from the
 * server HTML, a dark-mode reader would see the whole page in light mode first. The script applies
 * the class before first paint; `Navigation` reads the same key and toggles the same class, so the
 * two agree.
 *
 * **CSP.** This is an inline script with no nonce, allowed only by `script-src 'unsafe-inline'` --
 * the same allowance Next's own inline bootstrap scripts live under. A nonce or hash source in
 * `script-src` makes browsers IGNORE `'unsafe-inline'`, so whoever adds nonce plumbing must give this
 * script the nonce too. `sessionHint.test.ts` fails if `csp.ts` gains a nonce/hash while this script
 * has none.
 */
import type { RouteInfo } from "@/lib/appRoutes";
import { REMEMBER_ME_KEY } from "@/lib/rememberMe";

/** Set on `<html>` by the script below and kept current by `AppShell`. Styled in `globals.css`. */
export const SESSION_HINT_ATTRIBUTE = "data-session-hint";

/** `Navigation`'s dark-mode switch persists here; the script reads it to apply `.dark` pre-paint. */
export const DARK_MODE_STORAGE_KEY = "philview-dark-mode";

/** Firebase Auth's persisted-user key is `firebase:authUser:<apiKey>:<appName>`. */
export const FIREBASE_AUTH_USER_PREFIX = "firebase:authUser:";
export const FIREBASE_DEFAULT_APP_SUFFIX = ":[DEFAULT]";

/**
 * True when `AppShell` should render the route's real page while auth is still resolving -- on the
 * server (so the HTML carries the body) and on the client's first render (so hydration matches).
 */
export function rendersPageBeforeAuthResolves(route: RouteInfo): boolean {
  return route.scope === "public" && route.page !== "login";
}

/**
 * The inline `<head>` script. ES5 on purpose (it runs before any bundle and is never transpiled), and
 * every storage access is wrapped SEPARATELY: storage throws rather than returning null in a private
 * window or with site data blocked -- `window.sessionStorage` itself can throw on access -- and one
 * unreadable store must neither stop the page rendering nor hide a signal found in another. Each read
 * fails toward NO hint, i.e. the public page: if a store is unreadable, Firebase cannot have
 * persisted a session in it either.
 */
export const SESSION_HINT_SCRIPT = [
  "(function(){",
  "var d=document.documentElement;",
  `var p=${JSON.stringify(FIREBASE_AUTH_USER_PREFIX)},x=${JSON.stringify(FIREBASE_DEFAULT_APP_SUFFIX)};`,
  "function scan(get){try{var st=get();for(var i=0;i<st.length;i++){var k=st.key(i);",
  "if(k&&k.indexOf(p)===0&&k.slice(-x.length)===x)return true}}catch(e){}return false}",
  `try{if(localStorage.getItem(${JSON.stringify(DARK_MODE_STORAGE_KEY)})==="true")d.classList.add("dark")}catch(e){}`,
  "var s=false;",
  `try{s=Number(localStorage.getItem(${JSON.stringify(REMEMBER_ME_KEY)}))>Date.now()}catch(e){}`,
  "if(!s)s=scan(function(){return sessionStorage})||scan(function(){return localStorage});",
  `if(s)d.setAttribute(${JSON.stringify(SESSION_HINT_ATTRIBUTE)},"");`,
  "})();",
].join("");

/**
 * Keeps the hint true to the resolved session, for the remounts described in part 3 above. Called
 * by `AppShell` only once auth has resolved -- never while it is pending, when the hint is all there
 * is to go on.
 */
export function syncSessionHint(root: Pick<Element, "setAttribute" | "removeAttribute">, signedIn: boolean): void {
  if (signedIn) root.setAttribute(SESSION_HINT_ATTRIBUTE, "");
  else root.removeAttribute(SESSION_HINT_ATTRIBUTE);
}
