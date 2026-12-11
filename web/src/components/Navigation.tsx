'use client';
import React, { useState, useEffect } from 'react';
import type { User } from '@/types/user';
import { getNavItemsForRole } from '@/lib/appRoutes';
// The same key the inline <head> script reads to apply `.dark` before first paint (Q74).
import { DARK_MODE_STORAGE_KEY } from '@/lib/sessionHint';
import { Button } from './ui/button';
import { NavLink } from './NavLink';
import { AmountsToggle } from './AmountsToggle';
import { Switch } from './ui/switch';
import { Separator } from './ui/separator';
import { cn } from './ui/utils';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';
import type { AppNotification } from '@/lib/notifications';
import { setNotificationFocus } from '@/lib/notificationFocus';
import { getNotificationTargetPage } from '@/lib/notificationTargets';
import { isImportantNotification } from '@/lib/notificationKind';
import { NotificationIcon, NotificationLegend } from './NotificationIcon';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { approvalTypesFor } from '@/lib/approvalScope';
import { db } from '@/lib/firebaseClient';
import {
  Home,
  LogOut,
  Menu,
  Moon,
  Sun,
  UserCircle,
  HelpCircle,
  BookOpen,
  Phone,
  Bell,
  ChevronDown,
  Mail,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from './ui/sheet';

const philviewLogo = '/philview-logo.png';
// QA #10: the reverse (white-wordmark) artwork, copied from Android's
// res/drawable/philview_logo_light.png, so dark mode needs no white plate behind the mark.
const philviewLogoLight = '/philview-logo-light.png';

/**
 * The PhilView mark for the current theme. Both images are always rendered and CSS shows one
 * (`.dark` is set on <html> by the inline head script before first paint), because this header
 * is server-rendered and a theme read from localStorage in React would mismatch on hydration.
 *
 * **`loading="lazy"` is what stops the hidden one downloading.** An eager `<img>` is fetched even
 * under `display: none`, so every visitor on every route was paying for both PNGs (~150 KB each)
 * beside the homepage's LCP poster. A lazy image with no layout box is never fetched; the visible
 * one sits in the header, inside the viewport, and loads at once. Do not "fix" this to `eager`.
 *
 * **`loading` must come BEFORE `src` in the JSX.** Where this header is rendered on the client
 * (`/login`, every signed-in page) React sets the attributes in prop order, and a `src` assigned
 * to a still-eager image starts the download before `loading="lazy"` lands. Measured: with `src`
 * first the hidden mark was fetched on `/login` and not on the server-rendered homepage.
 */
function PhilviewMark({ alt, className }: { alt: string; className: string }) {
  return (
    <>
      <img loading="lazy" decoding="async" width={649} height={218} src={philviewLogo} alt={alt} className={cn(className, 'dark:hidden')} />
      <img loading="lazy" decoding="async" width={649} height={218} src={philviewLogoLight} alt={alt} className={cn(className, 'hidden dark:block')} />
    </>
  );
}

const PUBLIC_NAV_ITEMS = [
  { id: 'home', label: 'Home', matches: ['home'] },
  // Same order as the footer's Quick Links then Resources, so the two read as one map (QA 2026-10-13:
  // the catalogue was in the footer and missing here).
  { id: 'properties', label: 'Properties & Lots', matches: ['properties'] },
  { id: 'features', label: 'Features', matches: ['features'] },
  { id: 'our-story', label: 'Our Story', matches: ['our-story', 'about'] },
  { id: 'featured-projects', label: 'Featured Projects', matches: ['featured-projects'] },
  { id: 'buyers-guide', label: "Buyer's Guide", matches: ['buyers-guide'] },
  { id: 'faqs', label: 'FAQs', matches: ['faqs'] },
  { id: 'contact', label: 'Contact Us', matches: ['contact'] },
];

/**
 * Always folded into a "More" menu on the desktop bar. They used to show inline from 2xl (1536 px),
 * but the column stays 1280 px wide, so nine items did not fit: the Philstar logo was squeezed to
 * 27 px instead (QA 2026-10-18).
 */
const SECONDARY_NAV_IDS = new Set(['buyers-guide', 'faqs']);

interface NavigationProps {
  currentUser: User | null;
  onLogout: () => void;
  onNavigate: (page: string) => void;
  /** The URL `onNavigate(page)` goes to, so each item can be a real link (Q90). */
  hrefFor: (page: string) => string;
  currentPage: string;
  onOpenLogin: () => void;
  notifications?: AppNotification[];
  notificationsOpen: boolean;
  onNotificationsOpenChange: (open: boolean) => void;
  unreadCount?: number;
  onMarkNotificationRead?: (id: string) => void;
  onMarkAllNotificationsRead?: () => void;
  onClearAllNotifications?: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0]?.toUpperCase() ?? '?';
  return ((parts[0][0] ?? '') + (parts[parts.length - 1][0] ?? '')).toUpperCase();
}

/** A saved customer photo uses the existing square frame; unreadable/missing photos keep initials. */
function AccountPhoto({ photoUrl, initials, className }: { photoUrl?: string; initials: string; className: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = photoUrl?.trim();
  return <div className={cn('overflow-hidden', className)}>
    {url && failedUrl !== url ? (
      // eslint-disable-next-line @next/next/no-img-element -- original profile image, no optimizer (DEVELOPER_GUIDE.md)
      <img src={url} alt="Your profile photo" className="h-full w-full object-cover" decoding="async" onError={() => setFailedUrl(url)} />
    ) : initials}
  </div>;
}

function formatRelativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days}d ago`;
  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return 'just now';
}

interface UserMenuContentProps {
  currentUser: User;
  initials: string;
  isDark: boolean;
  toggleDark: (val: boolean) => void;
  onNavigate: (page: string) => void;
  hrefFor: (page: string) => string;
  onClose: () => void;
  onSignOutClick: () => void;
}

function UserMenuContent({
  currentUser,
  initials,
  isDark,
  toggleDark,
  onNavigate,
  hrefFor,
  onClose,
  onSignOutClick,
}: UserMenuContentProps) {
  // A link closes the sheet itself: under SheetClose its preventDefault() would stop the close.
  const go = (page: string) => () => {
    onClose();
    onNavigate(page);
  };
  return (
    <div className="flex flex-col h-full">
      {/* User header */}
      <div className="p-6 bg-surface-deep text-white">
        <div className="flex items-center gap-3">
          <AccountPhoto photoUrl={currentUser.photoUrl} initials={initials}
            className="h-12 w-12 rounded-control bg-primary flex items-center justify-center font-bold text-lg flex-shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold leading-tight truncate">{currentUser.name}</p>
            <p className="text-xs text-white/60 capitalize mt-0.5">{currentUser.role}</p>
            <p className="text-xs text-white/40 truncate mt-0.5">{currentUser.email}</p>
          </div>
        </div>
      </div>

      {/* Scrollable menu body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1">
        {/* Account */}
        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest px-2 pt-1 pb-1">
          Account
        </p>
        <Button asChild variant="ghost" className="w-full justify-start gap-3 h-10">
          <NavLink href={hrefFor('profile')} onNavigate={go('profile')}>
            <UserCircle className="h-4 w-4 shrink-0" />
            User Profile
          </NavLink>
        </Button>


        <Separator className="my-3" />

        {/* Preferences */}
        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest px-2 pb-1">
          Preferences
        </p>
        <div className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-accent transition-colors">
          <div className="flex items-center gap-3 text-sm">
            {isDark ? <Moon className="h-4 w-4 shrink-0" /> : <Sun className="h-4 w-4 shrink-0" />}
            Dark Mode
          </div>
          <Switch
            checked={isDark}
            onCheckedChange={toggleDark}
            aria-label="Toggle dark mode"
          />
        </div>

        <Separator className="my-3" />

        {/* Support */}
        <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest px-2 pb-1">
          Support
        </p>
        <Button asChild variant="ghost" className="w-full justify-start gap-3 h-10">
          <NavLink href={hrefFor('buyers-guide')} onNavigate={go('buyers-guide')}>
            <BookOpen className="h-4 w-4 shrink-0" />
            Buyer&apos;s Guide
          </NavLink>
        </Button>
        <Button asChild variant="ghost" className="w-full justify-start gap-3 h-10">
          <NavLink href={hrefFor('faqs')} onNavigate={go('faqs')}>
            <HelpCircle className="h-4 w-4 shrink-0" />
            FAQs
          </NavLink>
        </Button>
        <Button asChild variant="ghost" className="w-full justify-start gap-3 h-10">
          <NavLink href={hrefFor('contact')} onNavigate={go('contact')}>
            <Phone className="h-4 w-4 shrink-0" />
            Contact Us
          </NavLink>
        </Button>
      </div>

      {/* Sign out — pinned to bottom */}
      <div className="p-4 border-t">
        <SheetClose asChild>
          <Button
            variant="outline"
            className="w-full justify-start gap-3 text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
            onClick={onSignOutClick}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            Sign out
          </Button>
        </SheetClose>
      </div>
    </div>
  );
}

export function Navigation({
  currentUser,
  onLogout,
  onNavigate,
  hrefFor,
  currentPage,
  onOpenLogin,
  notifications = [],
  notificationsOpen,
  onNotificationsOpenChange: setNotificationsOpen,
  unreadCount = 0,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearAllNotifications,
}: NavigationProps) {
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true';
  });
  const [approvalCount, setApprovalCount] = useState(0);
  // Controlled, not SheetClose: the links in them call preventDefault() (see NavLink).
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const goFromMenu = (page: string) => () => {
    setMenuOpen(false);
    onNavigate(page);
  };
  // Clear all asks inline, inside the popover: an AlertDialog opened from the popover would close
  // the popover (outside click) and unmount itself with it.
  const [confirmingClear, setConfirmingClear] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // The badge counts exactly what that role's Approvals page lists (src/lib/approvalScope.ts).
  const approvalRole = currentUser?.role;
  useEffect(() => {
    if (!currentUser) return;
    const types = approvalTypesFor(approvalRole);
    // A role that reviews nothing (the Director since 2026-10-20) gets no badge, and no query:
    // Firestore throws on an empty `in` list, which took the whole page down.
    if (types && types.length === 0) return;
    const q = types
      ? query(collection(db, 'pendingApprovals'), where('status', '==', 'pending'), where('type', 'in', [...types]))
      : query(collection(db, 'pendingApprovals'), where('status', '==', 'pending'));
    const unsub = onSnapshot(q, (snap) => setApprovalCount(snap.size));
    return unsub;
  }, [currentUser?.id, approvalRole]);

  const toggleDark = (val: boolean) => {
    setIsDark(val);
    localStorage.setItem(DARK_MODE_STORAGE_KEY, String(val));
    document.documentElement.classList.toggle('dark', val);
  };

  // QA #10: the signed-out toggle reads the class it flips, the same thing its icon is keyed on,
  // rather than `isDark`, so the control and what it shows can never disagree.
  const toggleDarkFromPage = () => toggleDark(!document.documentElement.classList.contains('dark'));

  if (!currentUser) {
    // A listing's own page belongs to Properties & Lots, as on the signed-in bar below.
    const publicPage = currentPage.startsWith('property-detail/') ? 'properties' : currentPage;
    return (
      <header className="border-b bg-background shadow-sm sticky top-0 z-50">
        <div className="bg-surface-deep text-white/70 text-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-1 flex flex-row items-center justify-between gap-2">
            <div className="flex flex-wrap gap-4">
              <a
                href="https://www.facebook.com/philstar.official.com.ph"
                className="hover:text-white"
                target="_blank"
                rel="noreferrer"
              >
                Facebook
              </a>
              <a
                href="https://www.instagram.com/philstar.marketing"
                className="hover:text-white"
                target="_blank"
                rel="noreferrer"
              >
                Instagram
              </a>
            </div>
            <a href="mailto:inquiries@philstarmarketing.com.ph" className="inline-flex items-center gap-1.5 hover:text-white">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">inquiries@philstarmarketing.com.ph</span>
              <span className="sm:hidden">Email us</span>
            </a>
          </div>
        </div>
        <nav aria-label="Primary" className="bg-background">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-4 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <NavLink
                  href={hrefFor('home')}
                  onNavigate={() => onNavigate('home')}
                  className="flex min-w-0 items-center rounded-control transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="PhilView, go to homepage"
                >
                  <PhilviewMark alt="PhilView" className="h-10 w-auto max-w-full object-contain" />
                </NavLink>
                <div className="w-px h-5 shrink-0 bg-border" />
                {/* Web Testing Backlog §1.1 -- this logo rendered but had no link at all,
                    unlike its sibling above it. Matches the PhilView logo's own behavior
                    (navigate home) rather than introducing a new external-link decision. */}
                <NavLink
                  href={hrefFor('home')}
                  onNavigate={() => onNavigate('home')}
                  className="flex min-w-0 items-center rounded-control transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Philstar Marketing and Development, go to homepage"
                >
                  <img src="/philstar-logo.png" alt="Philstar Marketing Development Inc." className="h-8 w-auto max-w-full object-contain opacity-90 dark:opacity-100 dark:[filter:drop-shadow(0_0_0.5px_#0b1626)]" />
                </NavLink>
              </div>
              <div className="hidden xl:flex items-center justify-end gap-1 whitespace-nowrap">
                {PUBLIC_NAV_ITEMS.map((item) => (
                  <Button
                    key={item.id}
                    asChild
                    variant={item.matches.includes(publicPage) ? 'default' : 'ghost'}
                    className={cn('px-2.5', SECONDARY_NAV_IDS.has(item.id) && 'hidden')}
                  >
                    <NavLink
                      href={hrefFor(item.id)}
                      onNavigate={() => onNavigate(item.id)}
                      aria-current={item.matches.includes(publicPage) ? 'page' : undefined}
                    >
                      {item.id === 'home' ? <Home className="h-4 w-4 mr-2" /> : null}
                      {item.label}
                    </NavLink>
                  </Button>
                ))}
                {/* Popover, not DropdownMenu: Navigation is on every page and already ships Radix
                    Popover, so this adds no new dependency to the landing bundle. */}
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant={PUBLIC_NAV_ITEMS.some((i) => SECONDARY_NAV_IDS.has(i.id) && i.matches.includes(publicPage)) ? 'default' : 'ghost'}
                      className="px-3"
                    >
                      More
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-44 p-1">
                    <nav aria-label="More pages" className="flex flex-col">
                      {PUBLIC_NAV_ITEMS.filter((i) => SECONDARY_NAV_IDS.has(i.id)).map((item) => (
                        <Button key={item.id} asChild variant="ghost" className="justify-start">
                          <NavLink
                            href={hrefFor(item.id)}
                            onNavigate={() => onNavigate(item.id)}
                            aria-current={item.matches.includes(publicPage) ? 'page' : undefined}
                          >
                            {item.label}
                          </NavLink>
                        </Button>
                      ))}
                    </nav>
                  </PopoverContent>
                </Popover>
                {/* QA #10: signed-out visitors had no way to change the theme (the only toggle was
                    in the signed-in account sheet). CSS picks the icon, never `isDark`: this header
                    is server-rendered, so a state-driven icon would mismatch on hydration in dark
                    mode. The label is static for the same reason. */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-1"
                  aria-label="Toggle dark mode"
                  title="Toggle dark mode"
                  onClick={toggleDarkFromPage}
                >
                  <Moon className="size-5 dark:hidden" aria-hidden="true" />
                  <Sun className="hidden size-5 dark:block" aria-hidden="true" />
                </Button>
                <Button className="ml-2" onClick={onOpenLogin}>Get Started</Button>
              </div>
              <div className="shrink-0 xl:hidden">
                <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                  <SheetTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="Open menu">
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="right" className="w-[88vw] sm:max-w-sm p-0">
                    <SheetHeader className="border-b p-4">
                      <SheetTitle>Menu</SheetTitle>
                      <SheetDescription>Navigate Philview</SheetDescription>
                    </SheetHeader>
                    <div className="px-4 py-4 space-y-2 overflow-y-auto">
                      {PUBLIC_NAV_ITEMS.map((item) => (
                        <Button
                          key={item.id}
                          asChild
                          variant={item.matches.includes(publicPage) ? 'default' : 'ghost'}
                          className="w-full justify-start h-auto py-3 whitespace-normal"
                        >
                          <NavLink
                            href={hrefFor(item.id)}
                            onNavigate={goFromMenu(item.id)}
                            aria-current={item.matches.includes(publicPage) ? 'page' : undefined}
                          >
                            {item.id === 'home' ? <Home className="h-4 w-4 mr-2" /> : null}
                            {item.label}
                          </NavLink>
                        </Button>
                      ))}
                      {/* QA #10: not a SheetClose, so the visitor sees the theme change. The
                          visible text is swapped by CSS and is the accessible name (a display:none
                          span is not part of it), so it is right in both themes without React
                          reading the theme. */}
                      <Button
                        variant="ghost"
                        className="w-full justify-start h-auto py-3"
                        onClick={toggleDarkFromPage}
                      >
                        <Moon className="h-4 w-4 mr-2 dark:hidden" aria-hidden="true" />
                        <Sun className="hidden h-4 w-4 mr-2 dark:block" aria-hidden="true" />
                        <span className="dark:hidden">Switch to dark mode</span>
                        <span className="hidden dark:inline">Switch to light mode</span>
                      </Button>
                      <SheetClose asChild>
                        <Button className="w-full justify-start h-auto py-3" onClick={onOpenLogin}>
                          Get Started
                        </Button>
                      </SheetClose>
                    </div>
                  </SheetContent>
                </Sheet>
              </div>
            </div>
          </div>
        </nav>
      </header>
    );
  }

  const navItems = getNavItemsForRole(currentUser.role);
  // Q87 M2: a listing page is a public route, so no tab matched it and the portal looked left
  // behind. It belongs to Browse Properties.
  const activePage = currentPage.startsWith('property-detail/') ? 'properties' : currentPage;

  const initials = getInitials(currentUser.name);

  return (
    <>
      <nav aria-label="Primary" className="bg-background shadow-sm border-b sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-3">
            {/* Logo */}
            <div className="flex items-center shrink-0">
              <NavLink
                href={hrefFor('dashboard')}
                onNavigate={() => onNavigate('dashboard')}
                className="flex items-center rounded-control transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Go to dashboard"
              >
                <PhilviewMark alt="Philstar Marketing Development Inc." className="h-10 w-auto max-w-[220px]" />
              </NavLink>
            </div>

            {/* Desktop nav items */}
            {/* Staff QA 2026-10-28: the Director's many items wrapped the last one onto a second
                line at laptop widths (the bar is max-w-7xl, so 1280 and 1366 are the same width). A long
                list is set tighter instead, and the row never wraps. */}
            <div className="hidden xl:flex items-center gap-1 flex-nowrap min-w-0 flex-1 justify-end mr-2">
              {navItems.map((item) => (
                <Button
                  key={item.id}
                  asChild
                  variant={activePage === item.id ? 'default' : 'ghost'}
                  size="sm"
                  className={navItems.length > 6 ? 'h-8 whitespace-nowrap px-2 text-[13px]' : 'h-8 whitespace-nowrap'}
                >
                  <NavLink
                    href={hrefFor(item.id)}
                    onNavigate={() => onNavigate(item.id)}
                    aria-current={activePage === item.id ? 'page' : undefined}
                  >
                  {item.id === 'approvals' ? (
                    <span className="relative inline-flex items-center">
                      {item.label}
                      {approvalCount > 0 && (
                        <span className="absolute -top-1 -right-4 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-control h-4 w-4 flex items-center justify-center">
                          {approvalCount > 9 ? '9+' : approvalCount}
                        </span>
                      )}
                    </span>
                  ) : item.label}
                  </NavLink>
                </Button>
              ))}
            </div>

            {/* Right side: burger for user menu (always visible when authenticated) */}
            <div className="flex items-center gap-2">
              {/* Mobile-only: nav items burger */}
              <div className="xl:hidden">
                <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
                  <SheetTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Open navigation">
                      <Menu className="h-5 w-5" />
                    </Button>
                  </SheetTrigger>
                  <SheetContent side="left" className="w-[72vw] sm:max-w-xs p-0">
                    <SheetHeader className="border-b p-4">
                      <SheetTitle>Navigation</SheetTitle>
                      <SheetDescription className="sr-only">Portal navigation links</SheetDescription>
                    </SheetHeader>
                    <div className="px-4 py-4 space-y-1 overflow-y-auto">
                      {navItems.map((item) => (
                        <Button
                          key={item.id}
                          asChild
                          variant={activePage === item.id ? 'default' : 'ghost'}
                          className="w-full justify-start h-auto py-3 whitespace-normal"
                        >
                          <NavLink
                            href={hrefFor(item.id)}
                            onNavigate={goFromMenu(item.id)}
                            aria-current={activePage === item.id ? 'page' : undefined}
                          >
                            {item.id === 'approvals' ? (
                              <span className="relative inline-flex items-center">
                                {item.label}
                                {approvalCount > 0 && (
                                  <span className="absolute -top-1 -right-4 bg-destructive text-destructive-foreground text-[10px] font-bold rounded-control h-4 w-4 flex items-center justify-center">
                                    {approvalCount > 9 ? '9+' : approvalCount}
                                  </span>
                                )}
                              </span>
                            ) : item.label}
                          </NavLink>
                        </Button>
                      ))}
                    </div>
                  </SheetContent>
                </Sheet>
              </div>

              {/* Respondent feedback 2026-10-27 (item 10): show or hide every amount, hidden by default. */}
              {/* Marketing is shown no amounts, so the switch would do nothing there (QG-21). */}
              {currentUser.role !== 'marketing' ? <AmountsToggle /> : null}

              {/* Notification bell */}
              <Popover
                open={notificationsOpen}
                onOpenChange={(open) => {
                  setNotificationsOpen(open);
                  if (!open) setConfirmingClear(false);
                }}
              >
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" className="relative" aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
                    <Bell className="h-5 w-5" />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-control bg-primary text-[10px] font-medium text-primary-foreground">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto p-0" align="end">
                  {confirmingClear ? (
                    <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
                      <span className="text-sm font-semibold">Clear all notifications?</span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-auto px-2 py-1 text-xs"
                          onClick={() => setConfirmingClear(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          className="h-auto px-2 py-1 text-xs"
                          onClick={() => {
                            setConfirmingClear(false);
                            onClearAllNotifications?.();
                          }}
                        >
                          Clear all
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
                      <span className="text-sm font-semibold">Notifications</span>
                      <div className="flex items-center gap-1">
                        {unreadCount > 0 && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto px-2 py-1 text-xs"
                            onClick={onMarkAllNotificationsRead}
                          >
                            Mark all read
                          </Button>
                        )}
                        {notifications.length > 0 && onClearAllNotifications && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-auto px-2 py-1 text-xs"
                            onClick={() => setConfirmingClear(true)}
                          >
                            Clear all
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                        No notifications yet
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className={cn(
                            'w-full border-b px-4 py-3 text-left transition-colors last:border-0 hover:bg-muted/50',
                            !n.read && 'bg-primary/5'
                          )}
                          onClick={() => {
                            onMarkNotificationRead?.(n.id);
                            const target = getNotificationTargetPage(n.type, currentUser.role, n.relatedId);
                            if (target) {
                              // The page opened takes this once and opens THAT record.
                              setNotificationFocus(n.relatedId ? { type: n.type, id: n.relatedId } : null);
                              setNotificationsOpen(false);
                              onNavigate(target);
                            }
                          }}
                        >
                          <div className="flex gap-3">
                            <NotificationIcon type={n.type} important={isImportantNotification(n)} />
                            <div className="min-w-0">
                              <p className={cn('text-sm', !n.read && 'font-medium')}>
                                {isImportantNotification(n) ? <span className="sr-only">Needs attention: </span> : null}
                                {n.title}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">{n.message}</p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {formatRelativeTime(n.createdAt)}
                              </p>
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                  {/* Mock defense 2026-10-21 (M2): the key to the icons. */}
                  <details className="border-t">
                    <summary className="cursor-pointer px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
                      What the icons mean
                    </summary>
                    <NotificationLegend />
                  </details>
                </PopoverContent>
              </Popover>

              {/* User menu burger — desktop + mobile */}
              <Sheet open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Open account menu"
                    className="relative"
                  >
                    <AccountPhoto photoUrl={currentUser.photoUrl} initials={initials}
                      className="h-7 w-7 rounded-control bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="w-[300px] sm:w-[320px] p-0 flex flex-col">
                  <SheetHeader className="sr-only">
                    <SheetTitle>Account menu</SheetTitle>
                    <SheetDescription>Manage your account, preferences, and sign out</SheetDescription>
                  </SheetHeader>
                  <UserMenuContent
                    currentUser={currentUser}
                    initials={initials}
                    isDark={isDark}
                    toggleDark={toggleDark}
                    onNavigate={onNavigate}
                    hrefFor={hrefFor}
                    onClose={() => setAccountMenuOpen(false)}
                    onSignOutClick={() => setIsLogoutDialogOpen(true)}
                  />
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </nav>

      <AlertDialog open={isLogoutDialogOpen} onOpenChange={setIsLogoutDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out of your account?</AlertDialogTitle>
            <AlertDialogDescription>
              You are currently signed in as {currentUser.name}. You will need to sign in again to access your role dashboard.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction onClick={onLogout}>Confirm sign out</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
