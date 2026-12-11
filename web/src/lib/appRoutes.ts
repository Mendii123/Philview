import type { User, UserRole } from "@/types/user";

type PublicPageId =
  | "home"
  | "about"
  | "our-story"
  | "featured-projects"
  | "buyers-guide"
  | "faqs"
  | "features"
  | "contact"
  | "properties"
  | "login"
  | "reset-password"
  | "verify-email"
  | "terms"
  | "privacy"
  | "cookies";

export type RouteInfo =
  | { scope: "public"; page: string }
  | { scope: "role"; role: UserRole; page: string }
  | { scope: "unknown"; page: "home" };

const PUBLIC_PAGE_PATHS: Record<PublicPageId, string> = {
  home: "/",
  about: "/our-story",
  "our-story": "/our-story",
  "featured-projects": "/featured-projects",
  "buyers-guide": "/buyers-guide",
  faqs: "/faqs",
  features: "/features",
  contact: "/contact",
  properties: "/properties",
  login: "/login",
  "reset-password": "/reset-password",
  "verify-email": "/verify-email",
  terms: "/terms",
  privacy: "/privacy",
  cookies: "/cookies",
};

const PUBLIC_PATH_TO_PAGE: Record<string, string> = {
  "/": "home",
  "/about": "about",
  "/our-story": "our-story",
  "/featured-projects": "featured-projects",
  "/buyers-guide": "buyers-guide",
  "/faqs": "faqs",
  "/features": "features",
  "/contact": "contact",
  "/properties": "properties",
  "/login": "login",
  "/reset-password": "reset-password",
  "/verify-email": "verify-email",
  "/terms": "terms",
  "/privacy": "privacy",
  "/cookies": "cookies",
};

const ROLE_PAGE_PATHS: Record<UserRole, Record<string, string>> = {
  owner: {
    dashboard: "/owner",
    directors: "/owner/directors",
    approvals: "/owner/approvals",
    profile: "/owner/profile",
  },
  director: {
    dashboard: "/director",
    management: "/director/management",
    appointments: "/director/appointments",
    properties: "/director/properties",
    "interior-approvals": "/director/interior-approvals",
    "create-staff": "/director/create-staff",
    approvals: "/director/approvals",
    profile: "/director/profile",
  },
  broker: {
    dashboard: "/broker",
    "appointment-requests": "/broker/appointments",
    inquiries: "/broker/inquiries",
    properties: "/broker/properties",
    profile: "/broker/profile",
  },
  accountant: {
    dashboard: "/accountant",
    clients: "/accountant/clients",
    appointments: "/accountant/appointments",
    properties: "/accountant/properties",
    inquiries: "/accountant/inquiries",
    documents: "/accountant/documents",
    profile: "/accountant/profile",
  },
  marketing: {
    dashboard: "/marketing",
    inquiries: "/marketing/inquiries",
    appointments: "/marketing/appointments",
    events: "/marketing/events",
    calendar: "/marketing/calendar",
    profile: "/marketing/profile",
  },
  client: {
    dashboard: "/client",
    properties: "/client/properties",
    myProperties: "/client/my-properties",
    wishlist: "/client/wishlist",
    balance: "/client/balance",
    appointments: "/client/appointments",
    inquiries: "/client/inquiries",
    documents: "/client/documents",
    interiors: "/client/interiors",
    company: "/client/company",
    profile: "/client/profile",
  },
};

const normalizePath = (pathname: string) => {
  if (!pathname || pathname === "/") return "/";
  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
};

export const getDefaultPathForRole = (role: UserRole) => ROLE_PAGE_PATHS[role].dashboard;

export const getPathForPage = (page: string, currentUser: User | null) => {
  if (page === "login") return PUBLIC_PAGE_PATHS.login;

  // Dynamic property detail: "property/:id" → "/properties/:id"
  if (page.startsWith("property/")) {
    return `/properties/${page.slice("property/".length)}`;
  }

  if (currentUser) {
    const roleRoutes = ROLE_PAGE_PATHS[currentUser.role];
    if (page in roleRoutes) {
      return roleRoutes[page];
    }
  }

  if (page in PUBLIC_PAGE_PATHS) {
    return PUBLIC_PAGE_PATHS[page as PublicPageId];
  }

  return currentUser ? getDefaultPathForRole(currentUser.role) : PUBLIC_PAGE_PATHS.login;
};

export const getRouteInfo = (pathname: string): RouteInfo => {
  const normalizedPath = normalizePath(pathname);

  if (normalizedPath in PUBLIC_PATH_TO_PAGE) {
    return {
      scope: "public",
      page: PUBLIC_PATH_TO_PAGE[normalizedPath],
    };
  }

  // Dynamic property detail pages: /properties/:id
  const propertyDetailMatch = normalizedPath.match(/^\/properties\/([^/]+)$/);
  if (propertyDetailMatch) {
    return { scope: "public", page: `property-detail/${propertyDetailMatch[1]}` };
  }

  for (const [role, pagePaths] of Object.entries(ROLE_PAGE_PATHS) as Array<[UserRole, Record<string, string>]>) {
    const pageEntry = Object.entries(pagePaths).find(([, path]) => path === normalizedPath);
    if (pageEntry) {
      return {
        scope: "role",
        role,
        page: pageEntry[0],
      };
    }
  }

  return { scope: "unknown", page: "home" };
};

export const isProtectedRoute = (pathname: string) => getRouteInfo(pathname).scope === "role";

const ROLE_PAGE_LABELS: Record<UserRole, Record<string, string>> = {
  owner:     { dashboard: "Dashboard", directors: "Directors", approvals: "Accountant Activity" },
  director:  { dashboard: "Dashboard", management: "Management", appointments: "Appointments",
               properties: "Properties", "interior-approvals": "Interior Approvals", "create-staff": "New Staff", approvals: "Accountant Activity" },
  // Mock defense 2026-10-21 (M20): each role's tabs follow its scope §7 order, left to right; pages the
  // scope does not name (Appointments for the accountant, Document Requests) come after the ones it does.
  broker:    { dashboard: "Dashboard", inquiries: "Inquiries", "appointment-requests": "Appointments",
               properties: "Properties" },
  accountant:{ dashboard: "Dashboard", clients: "Customers", properties: "Properties",
               inquiries: "Inquiries", appointments: "Appointments", documents: "Document Requests" },
  marketing: { dashboard: "Dashboard", inquiries: "Inquiries", appointments: "Appointments", events: "Events", calendar: "Calendar" },
  // Q43: the client role deliberately has NO `profile` entry. The user menu beside the notification
  // bell already dispatches page id `profile`, so a tab here was a second control to the same
  // destination — verified rather than assumed from the labels, because a control that *works* is
  // not a control that is *correct*: both resolve to `/client/profile`.
  // Removing it does not affect routing. This map has exactly one consumer, `getNavItemsForRole`,
  // and never gates access; `ROLE_PAGE_PATHS` above still carries `client.profile`, which is what
  // keeps the page reachable. Mirrors mobile, where Profile came off the bottom nav and is reached
  // from the Dashboard avatar.
  // UPDATE 2026-09-17: that separate decision was taken — **no role has a `profile` tab now.**
  // Every role reaches Profile from the account menu beside the notification bell, which has
  // dispatched page id `profile` for all six roles the whole time (`Navigation.tsx`, "User
  // Profile"). Every `ROLE_PAGE_PATHS.*.profile` entry is UNCHANGED, so `/owner/profile`,
  // `/broker/profile` and the rest still resolve and `AppShell` still renders
  // `ProfileSettingsPage` before the role switch. Only the duplicate tab is gone.
  // The client also has NO `company` entry, for the same reason and by the same mechanism as
  // `profile` above: PublicFooter renders on every signed-in client route and already carries
  // Our Story, Contact Us, Buyer's Guide and FAQs -- the whole of what the Company tab
  // showed, since all three surfaces read the same `companyInfo.ts`. A nav tab was a second route
  // to content the footer never stops offering.
  // `ROLE_PAGE_PATHS.client.company` above is UNCHANGED and load-bearing: `/client/company` still
  // resolves, which matters because `company` is a NAV TARGET in BOTH chat routes, and on Android
  // it is the name its FAQ screen is reached under (`ChatbotScreen.kt`). Deleting the path would
  // break Philip on both platforms; deleting the label breaks nothing.
  client:    { dashboard: "Dashboard", properties: "Browse Properties", myProperties: "My Properties",
               balance: "Balance", appointments: "Appointments", inquiries: "My Inquiries",
               documents: "My Documents", interiors: "My Interior Requests" },
};

/** The nav label for a role page, or `undefined` for pages with no tab (profile, company, …). */
export const getRolePageLabel = (role: UserRole, page: string): string | undefined =>
  ROLE_PAGE_LABELS[role]?.[page];

export type NavItem = { id: string; label: string };

/** Every page id a role can reach (tabs and tab-less pages alike). Philip's page knowledge keys on this. */
export const getRolePageIds = (role: UserRole): string[] => Object.keys(ROLE_PAGE_PATHS[role] ?? {});

export const getNavItemsForRole = (role: UserRole): NavItem[] =>
  Object.entries(ROLE_PAGE_LABELS[role] ?? {}).map(([id, label]) => ({ id, label }));
