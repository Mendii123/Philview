'use client';

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { Navigation } from "@/components/Navigation";
import { LandingPage } from "@/components/LandingPage";
import { GetAppDock } from "@/components/home/GetAppDock";
import { CookieConsentBanner } from "@/components/CookieConsentBanner";
import { AppFooter } from "@/components/AppFooter";
import { PublicFooter } from "@/components/PublicFooter";
import { RouteFallback } from "@/components/RouteFallback";
import { NotFoundPage } from "@/components/NotFoundPage";
import { philipAccessFor } from "@/lib/philipChat";
import { clientActionPage } from "@/lib/chatAnnouncements";
import type { ChatAction, AppointmentPrefill, ClientAction } from "@/types/actions";
import { scheduleViewingAction } from "@/lib/scheduleViewing";
import { browseViewSearch, readBrowseView, type BrowseView } from "@/lib/browseView";
import { getDefaultPathForRole, getPathForPage, getRouteInfo } from "@/lib/appRoutes";
import { isLegalDocumentId } from "@/lib/legal";
import { useAuthSession } from "@/lib/useAuthSession";
import { rendersPageBeforeAuthResolves, syncSessionHint } from "@/lib/sessionHint";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type QuerySnapshot,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/lib/firebaseClient";
import type { AppNotification } from "@/lib/notifications";
import { clearAllNotifications, markAllNotificationsRead, markNotificationRead } from "@/lib/notifications";
import { toast } from "sonner";
import { Notice } from '@/components/Notice';

/*
 * CODE SPLITTING -- read before adding a static import back.
 *
 * `[[...slug]]/page.tsx` is the sole entry point for EVERY route, public marketing pages included,
 * so anything imported statically here ships to an anonymous visitor of `/`. Until 2026-09-15 that
 * meant all six staff dashboards (`AccountantDashboard.tsx` alone is 255 KB of source) plus every
 * marketing page: 2,025 KiB of JavaScript on the landing page, in one 1,408 KiB chunk.
 *
 * Two tiers, and the `ssr` flag is the difference:
 *   - PUBLIC pages keep `ssr: true` (the default). They are still split into their own chunks, but
 *     they still server-render, so the marketing site keeps its crawlable HTML. Do NOT set
 *     `ssr: false` on these -- it would hand Google an empty shell.
 *     **`ssr: true` alone was never enough (Q74):** until 2026-09-26 the auth gate below returned
 *     the loading card for every route during SSR, so no public body ever reached the server HTML.
 *     `rendersPageBeforeAuthResolves()` is what lets it through now -- see src/lib/sessionHint.ts.
 *   - AUTHENTICATED surfaces (the six dashboards, sign-in, profile, the chat widget) take
 *     `ssr: false`. Nothing behind a login needs to be crawlable, and skipping their SSR also keeps
 *     them out of the server module graph -- which is the same hazard the `'use client'` /
 *     native-dependency rule in DEVELOPER_GUIDE.md describes.
 *
 * `LandingPage`, `Navigation`, `AppFooter`, `NotFoundPage` and `CookieConsentBanner` stay static on
 * purpose: the first is `/` itself and the rest render on every route (or on any mistyped one), so
 * splitting them would only add a round-trip. `PublicFooter` is rendered by the public pages
 * themselves.
 */

// --- public pages: split, but still server-rendered ---
const PropertiesPage = dynamic(
  () => import("@/components/PropertiesPage").then((m) => m.PropertiesPage),
  { loading: () => <RouteFallback /> },
);
const PropertyDetailPage = dynamic(
  () => import("@/components/PropertyDetailPage").then((m) => m.PropertyDetailPage),
  { loading: () => <RouteFallback /> },
);
const AboutPage = dynamic(
  () => import("@/components/AboutPage").then((m) => m.AboutPage),
  { loading: () => <RouteFallback /> },
);
const FeaturedProjectsPage = dynamic(
  () => import("@/components/FeaturedProjectsPage").then((m) => m.FeaturedProjectsPage),
  { loading: () => <RouteFallback /> },
);
const BuyersGuidePage = dynamic(
  () => import("@/components/BuyersGuidePage").then((m) => m.BuyersGuidePage),
  { loading: () => <RouteFallback /> },
);
// ssr: true like every other public page -- this one exists to be found, so it needs crawlable HTML,
// and since Q74 it has it: `curl /features` returns the page body, not the loading card.
const FeaturesPage = dynamic(
  () => import("@/components/FeaturesPage").then((m) => m.FeaturesPage),
  { ssr: true, loading: () => <RouteFallback /> },
);
const FaqsPage = dynamic(
  () => import("@/components/FaqsPage").then((m) => m.FaqsPage),
  { loading: () => <RouteFallback /> },
);
const VerifyEmailPage = dynamic(
  () => import("@/components/VerifyEmailPage").then((m) => m.VerifyEmailPage),
  { ssr: true, loading: () => <RouteFallback /> },
);
const ResetPasswordPage = dynamic(
  () => import("@/components/ResetPasswordPage").then((m) => m.ResetPasswordPage),
  { loading: () => <RouteFallback /> },
);
const ContactPage = dynamic(
  () => import("@/components/ContactPage").then((m) => m.ContactPage),
  { loading: () => <RouteFallback /> },
);
const LegalDocumentPage = dynamic(
  () => import("@/components/LegalDocumentPage").then((m) => m.LegalDocumentPage),
  { loading: () => <RouteFallback /> },
);

// --- authenticated surfaces: split and client-only ---
const AuthPage = dynamic(
  () => import("@/components/AuthPage").then((m) => m.AuthPage),
  { ssr: false, loading: () => <RouteFallback /> },
);
const ProfileSettingsPage = dynamic(
  () => import("@/components/ProfileSettingsPage").then((m) => m.ProfileSettingsPage),
  { ssr: false, loading: () => <RouteFallback /> },
);
const ClientDashboard = dynamic(
  () => import("@/components/dashboards/ClientDashboard").then((m) => m.ClientDashboard),
  { ssr: false, loading: () => <RouteFallback /> },
);
const BrokerDashboard = dynamic(
  () => import("@/components/dashboards/BrokerDashboard").then((m) => m.BrokerDashboard),
  { ssr: false, loading: () => <RouteFallback /> },
);
const AccountantDashboard = dynamic(
  () => import("@/components/dashboards/AccountantDashboard").then((m) => m.AccountantDashboard),
  { ssr: false, loading: () => <RouteFallback /> },
);
const CompanyOwnerDashboard = dynamic(
  () => import("@/components/dashboards/CompanyOwnerDashboard").then((m) => m.CompanyOwnerDashboard),
  { ssr: false, loading: () => <RouteFallback /> },
);
const DirectorDashboard = dynamic(
  () => import("@/components/dashboards/DirectorDashboard").then((m) => m.DirectorDashboard),
  { ssr: false, loading: () => <RouteFallback /> },
);
const MarketingCoordinatorDashboard = dynamic(
  () =>
    import("@/components/dashboards/MarketingCoordinatorDashboard").then(
      (m) => m.MarketingCoordinatorDashboard,
    ),
  { ssr: false, loading: () => <RouteFallback /> },
);
// The chat widget is a floating bubble, never the page itself, so it has no fallback -- showing a
// placeholder where a FAB will appear would be worse than showing nothing for a moment.
const Chatbot = dynamic(
  () => import("@/components/Chatbot").then((m) => m.Chatbot),
  { ssr: false },
);

/**
 * The "Loading your workspace" card, in two placements (Q74 -- src/lib/sessionHint.ts):
 *   - as the WHOLE response while auth resolves on a role route, an unknown route or `/login`,
 *     exactly as every route used to get it;
 *   - as an `overlay` inside the real page on every other public route. CSS keeps it hidden unless
 *     `<html>` carries `data-session-hint`, i.e. unless a signed-in session probably exists.
 * The overlay's title is a `<p>`, not an `<h1>`: it sits in the server HTML of every public page, and
 * must not become that page's first heading for a crawler.
 */
function SessionRestoreCard({ overlay = false }: { overlay?: boolean }) {
  const Title = overlay ? "p" : "h1";
  return (
    <div className="page-bg min-h-screen px-4">
      <div className="mx-auto flex min-h-screen max-w-6xl items-center justify-center">
        <div className="w-full max-w-md rounded-surface border border-border bg-card/90 p-8 text-center shadow-xl backdrop-blur">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-primary-ink">Philview Portal</p>
          <Title className="mt-4 text-2xl font-semibold text-foreground">Loading your workspace</Title>
          <p className="mt-2 text-sm text-muted-foreground">
            Restoring your session and preparing the latest dashboard data.
          </p>
          <div className="mx-auto mt-6 h-1.5 w-40 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
          </div>
        </div>
      </div>
    </div>
  );
}

let persistedClientAction: ClientAction | null = null;

// Q87 N3: keep the client Browse view in the URL without a navigation (which would remount the
// dashboard and drop its search, sort and selected lot). Next syncs a native replaceState.
function writeBrowseView(view: BrowseView) {
  const search = browseViewSearch(view);
  if (window.location.search !== search) {
    window.history.replaceState(null, '', window.location.pathname + search);
  }
}

export function AppShell() {
  const router = useRouter();
  const pathname = usePathname();
  const routeInfo = useMemo(() => getRouteInfo(pathname), [pathname]);

  const [appointmentPrefill, setAppointmentPrefill] = useState<AppointmentPrefill>(null);
  // The action Philip hands to the dashboard. `router.push` to a path this catch-all treats as a
  // different page REMOUNTS AppShell, and plain state died with it: confirming a booking from a
  // property page navigated to Appointments and then did nothing at all, after Philip had said it
  // was sending the request (found 2026-10-02). Written through to the module so the dashboard on
  // the far side of the navigation still receives it. Set only by client event handlers, so it is
  // always null on the server; sign-in, sign-out and `onActionHandled` clear it.
  const [clientAction, setClientActionState] = useState<ClientAction | null>(() => persistedClientAction);
  const setClientAction = useCallback((action: ClientAction | null) => {
    persistedClientAction = action;
    setClientActionState(action);
  }, []);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isNotificationsOpen, setNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const clearUiState = useCallback(() => {
    setClientAction(null);
    setAppointmentPrefill(null);
  }, [setClientAction]);

  const { currentUser, setCurrentUser, isAuthInitializing, authFeedback, setAuthFeedback, handleLogin, handleLogout, pendingVerification, pendingSecondFactor, pendingPasswordChange } =
    useAuthSession({ onClearUiState: clearUiState });

  // Q74: keep `<html data-session-hint>` true to the session auth actually resolved to. The inline
  // script in layout.tsx only runs on a full page load, but this component REMOUNTS on every
  // client-side navigation and re-initialises auth each time, so the hint it set can go stale within
  // one page load -- a sign-in, a sign-out, or a Google session the script could not see. Only ever
  // written once auth has resolved: while it is pending, the hint is all there is to go on.
  useEffect(() => {
    if (isAuthInitializing) return;
    syncSessionHint(document.documentElement, currentUser !== null);
  }, [isAuthInitializing, currentUser]);

  /*
   * WARMING -- this is the other half of the code splitting above, and without it the split trades
   * a faster first load for a slower first navigation.
   *
   * Splitting means a chunk is fetched the moment a page is first rendered, so the reader watches
   * `RouteFallback` for as long as that request takes. These effects fetch the chunk *ahead* of the
   * click instead, during idle time, so by the time it is needed it is already in the browser cache
   * and the swap is instant. Nothing renders as a result of a warm -- `import()` only downloads and
   * evaluates the module.
   *
   * Warm only what the reader is actually likely to open next: on the public site that is the
   * property list, and for a signed-in user it is their own role's dashboard -- never all six, which
   * would put the whole pre-split payload back on the wire one step later.
   *
   * `requestIdleCallback` keeps the warm behind anything the browser still has to do for the page
   * the reader is looking at; Safari has no such API, hence the timeout fallback.
   */
  useEffect(() => {
    if (isAuthInitializing) return;

    const warm = () => {
      if (!currentUser) {
        void import("@/components/PropertiesPage");
        return;
      }
      switch (currentUser.role) {
        case "client":
          void import("@/components/dashboards/ClientDashboard");
          void import("@/components/Chatbot");
          break;
        case "broker":
          void import("@/components/dashboards/BrokerDashboard");
          break;
        case "accountant":
          void import("@/components/dashboards/AccountantDashboard");
          break;
        case "owner":
          void import("@/components/dashboards/CompanyOwnerDashboard");
          break;
        case "director":
          void import("@/components/dashboards/DirectorDashboard");
          break;
        case "marketing":
          void import("@/components/dashboards/MarketingCoordinatorDashboard");
          break;
      }
    };

    const idle = window.requestIdleCallback;
    if (typeof idle === "function") {
      const handle = idle(warm, { timeout: 3000 });
      return () => window.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(warm, 1200);
    return () => window.clearTimeout(timer);
  }, [isAuthInitializing, currentUser]);

  useEffect(() => {
    if (isAuthInitializing) return;

    if (!currentUser) {
      if (routeInfo.scope === "role") {
        router.replace("/login");
      }
      // An unknown URL is NOT redirected: it renders NotFoundPage at the address the visitor
      // typed (2026-09-26 UI audit). Only a role route bounces, because that is access control.
      return;
    }

    if (routeInfo.scope === "public" && routeInfo.page === "login") {
      router.replace(getDefaultPathForRole(currentUser.role));
      return;
    }

    if (routeInfo.scope === "role" && routeInfo.role !== currentUser.role) {
      router.replace(getDefaultPathForRole(currentUser.role));
      return;
    }

  }, [currentUser, isAuthInitializing, routeInfo, router]);

  // B83. This used to be `where(uid) + limit(50)` with NO `orderBy`, sorted by `createdAt` in JS
  // AFTER the truncation -- so Firestore returned the first 50 by document ID, and
  // `/api/notify-role` writes with an auto-ID, which is random rather than time-ordered. Past 50
  // notifications a user saw an arbitrary 50, not the newest 50, and `unreadCount` counted only
  // that subset: the badge could undercount and a brand-new notification could simply never appear.
  // Production held 363 notification documents when this was measured (2026-09-14).
  //
  // Ordering server-side needs the composite index (uid ASC, createdAt DESC) now declared in
  // `firestore.indexes.json` -- the first one this project has ever needed, which is why that file
  // and its `firebase.json` wiring arrived with this change.
  //
  // **The fallback is not defensive padding, it is the whole reason this could ship safely.** A
  // missing index fails at RUNTIME with `failed-precondition`, not at build time, and an unhandled
  // one would leave the bell permanently empty -- strictly worse than the bug being fixed. Rules and
  // indexes deploy separately from the app (`firebase deploy --only firestore:indexes`), and an
  // index also takes time to BUILD after deploying, so there is a real window where the ordered
  // query cannot be served even when everything was done in the right order. In that window this
  // degrades to exactly the old behaviour instead of breaking.
  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;
    let unsubCurrent: (() => void) | null = null;

    const applySnapshot = (snap: QuerySnapshot<DocumentData>) => {
      if (!isMounted) return;
      const loaded = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data({ serverTimestamps: 'estimate' }) as Omit<AppNotification, "id">),
          createdAt: (d.data({ serverTimestamps: 'estimate' }).createdAt as { toDate?: () => Date } | null)?.toDate?.() ?? new Date(),
        }))
        // Still sorted here even when the query is ordered: `createdAt` is written with a server
        // timestamp, so a just-created document arrives locally with `null` until the server
        // resolves it, and those rows must not jump around the list.
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      setNotifications(loaded);
      setUnreadCount(loaded.filter((n) => !n.read).length);
    };

    /** The pre-B83 query: correct for fewer than 50 notifications, arbitrary beyond that. */
    const subscribeUnordered = () => {
      unsubCurrent = onSnapshot(
        query(collection(db, "notifications"), where("uid", "==", currentUser.id), limit(50)),
        applySnapshot,
        (err) => console.error("Failed to subscribe notifications", err)
      );
    };

    unsubCurrent = onSnapshot(
      query(
        collection(db, "notifications"),
        where("uid", "==", currentUser.id),
        orderBy("createdAt", "desc"),
        limit(50)
      ),
      applySnapshot,
      (err) => {
        if ((err as { code?: string }).code === "failed-precondition") {
          console.warn(
            "notifications: composite index (uid, createdAt desc) not available yet -- " +
              "falling back to unordered. Deploy it with `firebase deploy --only firestore:indexes`.",
            err
          );
          if (isMounted) subscribeUnordered();
          return;
        }
        console.error("Failed to subscribe notifications", err);
      }
    );

    return () => {
      isMounted = false;
      unsubCurrent?.();
    };
  }, [currentUser]);

  const handleMarkNotificationRead = useCallback((id: string) => {
    markNotificationRead(id);
  }, []);

  const handleMarkAllNotificationsRead = useCallback(() => {
    if (currentUser) markAllNotificationsRead(currentUser.id);
  }, [currentUser]);

  const handleClearAllNotifications = useCallback(async () => {
    if (!currentUser) return;
    if (!(await clearAllNotifications(currentUser.id))) {
      toast.error("Couldn't clear your notifications. Please try again.");
    }
  }, [currentUser]);

  const currentPage = useMemo(() => {
    // An unknown URL is the 404 page, not any nav item -- falling through to "dashboard" lit up the
    // Dashboard tab above a "Page not found" heading (final review #0).
    if (routeInfo.scope === "unknown") return "not-found";
    if (!currentUser) {
      if (routeInfo.scope === "public") return routeInfo.page;
      return "login";
    }

    if (routeInfo.scope === "public") {
      return routeInfo.page;
    }

    if (routeInfo.scope === "role" && routeInfo.role === currentUser.role) {
      return routeInfo.page;
    }

    return "dashboard";
  }, [currentUser, routeInfo]);

  const handleNavigate = useCallback((page: string) => {
    setClientAction(null);
    router.push(getPathForPage(page, currentUser));
  }, [currentUser, router, setClientAction]);

  // Where handleNavigate(page) goes, so navigation can render real links (Q90).
  const hrefFor = useCallback((page: string) => getPathForPage(page, currentUser), [currentUser]);

  const handleChatAction = useCallback((action: ChatAction) => {
    if (action.type === "logout") {
      setNotificationsOpen(false);
      handleLogout();
      return;
    }

    if (action.type === "navigate") {
      if (action.target === "notifications") {
        if (currentUser) setNotificationsOpen(true);
        return;
      }
      if (action.target === "appointments") {
        const cancelPayload =
          action.payload &&
          typeof action.payload === "object" &&
          typeof (action.payload as { cancel?: unknown }).cancel === "object" &&
          (action.payload as { cancel?: Record<string, unknown> }).cancel
            ? (action.payload as { cancel?: Record<string, unknown> }).cancel
            : null;
        setAppointmentPrefill({
          propertyId: typeof action.payload?.propertyId === "string" ? action.payload.propertyId : undefined,
          date: typeof action.payload?.date === "string" ? action.payload.date : undefined,
          time: typeof action.payload?.time === "string" ? action.payload.time : undefined,
          autoSubmit: action.payload?.autoSubmit === true,
          nonce: typeof action.payload?.nonce === "string" ? action.payload.nonce : undefined,
          cancel: cancelPayload
            ? {
                appointmentId:
                  typeof cancelPayload.appointmentId === "string"
                    ? cancelPayload.appointmentId
                    : undefined,
                propertyName:
                  typeof cancelPayload.propertyName === "string"
                    ? cancelPayload.propertyName
                    : undefined,
                date:
                  typeof cancelPayload.date === "string"
                    ? cancelPayload.date
                    : undefined,
                time:
                  typeof cancelPayload.time === "string"
                    ? cancelPayload.time
                    : undefined,
              }
            : undefined,
        });
      } else {
        setAppointmentPrefill(null);
      }
      setClientAction(null);
      router.push(getPathForPage(action.target, currentUser));
      return;
    }

    if (action.type === "client") {
      setAppointmentPrefill(null);

      // show_property: go directly to the detail page if we have a propertyId
      if (action.name === "show_property" && typeof action.payload?.propertyId === "string" && action.payload.propertyId) {
        router.push(`/properties/${action.payload.propertyId}`);
        return;
      }

      // Shared with Philip's announcement line, so the page it names is the page it opens.
      const targetPage = clientActionPage(action.name);
      setClientAction(action);
      router.push(getPathForPage(targetPage, currentUser));
    }
  }, [handleLogout, router, currentUser, setClientAction]);

  // Q87 H1: a "Schedule Viewing" button opens the booking form for ITS property, through the same
  // module-level action Philip uses, because the navigation remounts the dashboard.
  const handleScheduleViewing = useCallback((propertyId: string) => {
    handleChatAction(scheduleViewingAction(propertyId));
  }, [handleChatAction]);

  // Every public page except sign-in carries the marketing footer; so does a 404 for a visitor.
  // Q87 M2: a signed-in user reading a listing keeps the workspace footer. The listing page is a
  // public route on purpose (Q74), so only its chrome follows the session.
  const signedInOnListing = Boolean(currentUser) && currentPage.startsWith("property-detail/");
  const showPublicFooter =
    ((routeInfo.scope === "public" && routeInfo.page !== "login") || (routeInfo.scope === "unknown" && !currentUser)) &&
    !signedInOnListing;

  const content = useMemo(() => {
    if (routeInfo.scope === "unknown") {
      return <NotFoundPage onNavigate={handleNavigate} signedIn={Boolean(currentUser)} />;
    }

    const publicContent = (() => {
      if (routeInfo.scope !== "public") return null;
      switch (currentPage) {
        case "home":
          return <LandingPage onNavigate={handleNavigate} philipAccess={philipAccessFor(currentUser?.role)} />;
        case "our-story":
        case "about":
          return <AboutPage onNavigate={handleNavigate} />;
        case "featured-projects":
          return <FeaturedProjectsPage onNavigate={handleNavigate} signedIn={currentUser !== null} />;
        case "buyers-guide":
          return <BuyersGuidePage onNavigate={handleNavigate} />;
        case "faqs":
          return <FaqsPage onNavigate={handleNavigate} />;
        case "reset-password":
          return <ResetPasswordPage onNavigate={handleNavigate} />;
        case "verify-email":
          return <VerifyEmailPage onNavigate={handleNavigate} />;
        case "features":
          return <FeaturesPage onNavigate={handleNavigate} />;
        case "contact":
          return <ContactPage onNavigate={handleNavigate} currentUser={currentUser} />;
        case "terms":
        case "privacy":
        case "cookies":
          return isLegalDocumentId(currentPage) ? (
            <LegalDocumentPage documentId={currentPage} onNavigate={handleNavigate} />
          ) : null;
        case "properties":
          return <PropertiesPage onNavigate={handleNavigate} signedIn={currentUser !== null} />;
        case "login":
          return (
            <div className="page-bg min-h-[calc(100dvh-4rem)] px-4 py-12 sm:px-6 lg:px-8">
              <div className="mx-auto flex min-h-[70dvh] max-w-6xl items-center justify-center">
                <div className="grid w-full gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
                  {/* Visible at every width: on a phone this column used to be hidden entirely, which
                      left the sign-in page with no <h1> at all (2026-09-26 UI audit). Only the
                      supporting copy folds away below lg. */}
                  <div>
                    <div className="max-w-md space-y-3 lg:space-y-5">
                      <p className="text-sm uppercase tracking-[0.3em] text-annotation-ink">Philview Portal</p>
                      <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground lg:text-4xl">
                        Secure access for customers and staff.
                      </h1>
                      <div className="hidden h-[3px] w-10 bg-annotation lg:block" />
                      <p className="hidden text-base leading-7 text-muted-foreground lg:block">
                        Sign in to continue to your role-based workspace, financial records, appointments, and customer support tools.
                      </p>
                    </div>
                  </div>
                  <div className="mx-auto w-full max-w-lg">
                    <AuthPage onLogin={handleLogin} pendingVerification={pendingVerification} pendingSecondFactor={pendingSecondFactor} pendingPasswordChange={pendingPasswordChange} />
                  </div>
                </div>
              </div>
            </div>
          );
        default:
          if (currentPage.startsWith("property-detail/")) {
            const propId = currentPage.slice("property-detail/".length);
            return (
              <PropertyDetailPage
                key={propId}
                propertyId={propId}
                onNavigate={handleNavigate}
                onScheduleViewing={handleScheduleViewing}
                isClient={currentUser?.role === "client"}
                showCustomerActions={!currentUser || currentUser.role === "client"}
                staffUserId={currentUser && currentUser.role !== "client" ? currentUser.id : undefined}
                isSignedIn={!!currentUser}
              />
            );
          }
          return null;
      }
    })();

    if (publicContent) {
      return publicContent;
    }

    if (!currentUser) {
      return <LandingPage onNavigate={handleNavigate} />;
    }

    if (currentPage === 'profile') {
      return (
        <ProfileSettingsPage
          currentUser={currentUser}
          onNavigate={handleNavigate}
          onProfileSaved={(changes) => setCurrentUser((prev) => (prev?.id === currentUser.id ? { ...prev, ...changes } : prev))}
        />
      );
    }

    switch (currentUser.role) {
      case "client":
        return (
          <ClientDashboard
            currentPage={currentPage}
            onNavigate={handleNavigate}
            appointmentPrefill={appointmentPrefill}
            onScheduleViewing={handleScheduleViewing}
            clientAction={clientAction}
            onActionHandled={() => setClientAction(null)}
            currentUser={currentUser}
            // Q87 N3: the Browse view lives in `?view=`. Read here, never in the dashboard.
            initialBrowseView={typeof window === 'undefined' ? 'grid' : readBrowseView(window.location.search)}
            onBrowseViewChange={writeBrowseView}
          />
        );
      case "broker":
        return <BrokerDashboard currentPage={currentPage} onNavigate={handleNavigate} />;
      case "accountant":
        return <AccountantDashboard currentPage={currentPage} currentUser={currentUser} />;
      case "owner":
        return <CompanyOwnerDashboard currentPage={currentPage} />;
      case "director":
        return <DirectorDashboard currentPage={currentPage} currentUser={currentUser} />;
      case "marketing":
        return <MarketingCoordinatorDashboard currentPage={currentPage} />;
      default:
        return <LandingPage onNavigate={handleNavigate} philipAccess={philipAccessFor(currentUser?.role)} />;
    }
  }, [appointmentPrefill, clientAction, currentPage, currentUser, handleLogin, handleNavigate, handleScheduleViewing, pendingPasswordChange, pendingSecondFactor, pendingVerification, routeInfo, setClientAction, setCurrentUser]);

  // Q74. Auth never resolves during SSR, so this flag is always true on the server. Role routes, unknown
  // routes and `/login` still get only the card -- each of them redirects a signed-in or signed-out
  // visitor once auth resolves, so rendering one first would flash the wrong page. Every other public
  // route falls through and renders its real page with the card as a CSS-gated overlay, so its server
  // HTML carries the body. The client's first render takes the same branch (the flag starts true there
  // too), which is what keeps hydration matching.
  if (isAuthInitializing && !rendersPageBeforeAuthResolves(routeInfo)) {
    return <SessionRestoreCard />;
  }

  // Public visitors and customers share the same floating assistant.
  const hasAssistant = currentUser?.role === "client" ||
    (!currentUser && routeInfo.scope === "public" && !["login", "reset-password", "verify-email"].includes(routeInfo.page));

  return (
    // `data-auth-pending` is what the `html[data-session-hint]` rules in globals.css key on: while
    // it is present and a session is hinted, the overlay shows and every sibling is hidden.
    <div
      className="flex min-h-screen flex-col bg-background"
      data-auth-pending={isAuthInitializing ? "" : undefined}
    >
      {/* Skip link: the first focusable thing on every route, visually hidden until focused.
          Without it a keyboard or screen-reader user tabs the whole nav on every navigation
          before reaching the page. `sr-only focus:not-sr-only` is the standard pattern; the
          high z-index is needed because the nav is sticky. */}
      <a
        href="#main-content"
        className="sr-only rounded-control bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100]"
      >
        Skip to main content
      </a>
      {/* Navigation owns only its own height; floating actions share one collision-free stack. */}
      <div className="sticky top-0 z-50">
        <Navigation
          currentUser={currentUser}
          onLogout={() => { setNotificationsOpen(false); handleLogout(); }}
          onNavigate={handleNavigate}
          hrefFor={hrefFor}
          currentPage={currentPage}
          onOpenLogin={() => router.push("/login")}
          notifications={notifications}
          notificationsOpen={isNotificationsOpen}
          onNotificationsOpenChange={setNotificationsOpen}
          unreadCount={unreadCount}
          onMarkNotificationRead={handleMarkNotificationRead}
          onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
          onClearAllNotifications={handleClearAllNotifications}
        />
      </div>
      {(hasAssistant || currentPage === "home") && !isAuthInitializing ? (
        <div className={`pointer-events-none fixed right-4 z-30 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-3 ${currentPage.startsWith("property-detail/") ? 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-6.5rem)]' : 'bottom-[calc(1rem+env(safe-area-inset-bottom))] max-h-[calc(100dvh-2rem)]'}`}>
          {hasAssistant && <Chatbot
            currentUser={currentUser}
            currentPage={currentPage}
            inFloatingStack
            onNavigate={handleNavigate}
            onLogout={handleLogout}
            onAction={handleChatAction}
          />}
          {currentPage === "home" && <GetAppDock embedded />}
        </div>
      ) : null}
      {authFeedback ? (
        <div className="fixed right-4 top-20 z-[60] w-[calc(100%-2rem)] max-w-md">
          {/* Was a three-way tinted Alert (emerald-50 / amber-50 washes under matching outlines)
              -- the shape Bench rejected on the status badge. Now a `Notice`: solid ground, the
              standard hairline, and the tone carried by equal-width edges. `shadow-lg` is kept and is not
              a drop shadow any more -- every shadow step is a hairline ring, so border + ring is
              the deliberate "this floats" doubling. */}
          <Notice
            tone={authFeedback.tone}
            className="shadow-lg"
            icon={authFeedback.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <AlertTriangle className="h-4 w-4" />
            )}
            title={authFeedback.title}
          >
            <div className="flex items-start justify-between gap-3">
              <div>{authFeedback.description}</div>
              <button
                type="button"
                aria-label="Dismiss authentication message"
                onClick={() => setAuthFeedback(null)}
                className="mt-0.5 rounded-control p-1 text-current/70 transition hover:bg-black/5 hover:text-current"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </Notice>
        </div>
      ) : null}
      {/* `flex-1` plus the flex column above is what pins PublicFooter to the bottom of the
          viewport on a SHORT page. Without it the wrapper is still forced to `min-h-screen`,
          so the footer stops directly under the content and leaves a band of dead background
          below it -- most visible on a client page with an empty list. */}
      <main id="main-content" tabIndex={-1} className={showPublicFooter ? "flex flex-1 flex-col" : "flex-1"}>{content}</main>
      {/* Web Testing Backlog §1.6 -- staff/client dashboards showed no footer at all. The 8
          public pages (Landing, About, Featured Projects, Buyer's Guide, FAQs,
          Contact, and the legal pages -- Terms/Privacy/Cookies, all one LegalDocumentPage)
          already render their own PublicFooter internally, so this would double it up there
          -- only add it for a logged-in role's own dashboard/profile view. */}
      {/* A signed-in workspace gets the slim app footer, not the marketing one (2026-09-26 UI audit,
          S13). Public pages still render PublicFooter themselves. */}
      {currentUser && (routeInfo.scope !== "public" || signedInOnListing) ? <AppFooter onNavigate={handleNavigate} hrefFor={hrefFor} role={currentUser.role} /> : null}
      {/* The marketing footer, rendered HERE -- after <main> -- rather than by each public page:
          a <footer> inside <main> is not a contentinfo landmark, so no public page had one (final
          review a8). `main` becomes a flex column on these routes and each page wrapper `flex-1`,
          which keeps the footer pinned to the bottom of a short page as `min-h-screen` did. */}
      {showPublicFooter ? <PublicFooter onNavigate={handleNavigate} hrefFor={hrefFor} /> : null}
      <CookieConsentBanner onNavigate={handleNavigate} />
      {/* Q74. Last child, so the page's own heading comes first in the server HTML. A conditional
          slot rather than a wrapper around the page: dropping it when auth resolves leaves every
          sibling where it was, so the page underneath is revealed, never remounted. */}
      {isAuthInitializing ? (
        <div className="session-restore-overlay" role="status">
          <SessionRestoreCard overlay />
        </div>
      ) : null}
    </div>
  );
}
