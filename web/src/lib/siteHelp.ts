/**
 * What each customer page is for and how to do things on Philview, in one place (Bench, 2026-10-04:
 * every site change used to need a hand-written Philip update). Philip's corpus builds one passage per
 * entry (`site:page:<id>` / `site:feature:<id>`), and `siteHelp.test.ts` fails when a page in
 * `appRoutes.ts` has no entry here. **Adding a customer page = one entry in this file.** Keep each line
 * true to the UI: name the buttons as they are labelled.
 *
 * Page names match the website. The Android app has the same customer screens under the same names
 * (Balance, Appointments, My Inquiries, My Documents, My Properties), plus the AR viewer.
 */
export type ClientPageHelp = { title: string; does: string; aliases?: string[] };

export const CLIENT_PAGE_HELP: Record<string, ClientPageHelp> = {
  dashboard: {
    title: 'Dashboard',
    does: 'Your overview after signing in: your balance, recent appointments and featured properties at a glance.',
    aliases: ['dashboard', 'home page', 'overview'],
  },
  properties: {
    title: 'Browse Properties',
    does: 'House designs and lots at Malolos Heights Estate. Search and filter, switch between grid and Map View (Map View is the estate site plan: every lot and its status), open a listing for its photos, price, specs and 3D model, book a viewing from its page, and tap the heart to save it.',
    aliases: ['browse', 'listings', 'search properties', 'map view', 'filter', 'site plan', 'lot map', 'subdivision plan'],
  },
  myProperties: {
    title: 'My Properties',
    does: 'The properties you are buying, with each step of the purchase (reservation to title) as our team records it, and any payment due.',
    aliases: ['my properties', 'purchase progress', 'my house', 'what i bought'],
  },
  wishlist: {
    title: 'Saved Properties',
    does: 'Properties you saved with the heart on Browse Properties, to come back to. Tap the heart again to remove one.',
    aliases: ['saved', 'wishlist', 'favorites', 'favourites', 'heart'],
  },
  balance: {
    title: 'Balance',
    does: 'Your balance, payment schedule, transactions and quotations (view-only; payments are made with PMDI, never online). Accept or decline a quotation in its Quotations section.',
    aliases: ['balance', 'payments', 'finances', 'financial', 'transactions', 'statement', 'quotation', 'how much do i owe'],
  },
  appointments: {
    title: 'My Appointments',
    does: 'Site visits and consultations you requested, and staff responses. Book a new one with the booking form (pick the consultation type: property, Payment/Balance, or Venues & Events) and cancel one you have. To move one to another date or time, ask Philip to reschedule it.',
    aliases: ['appointments', 'booking', 'book', 'viewing', 'consultation', 'reschedule', 'cancel appointment'],
  },
  inquiries: {
    title: 'My Inquiries',
    does: 'Questions Philip passed to our team because he could not answer them, and the team\'s replies. There is no form to fill in here: ask Philip, and he passes on what he cannot answer.',
    aliases: ['inquiries', 'my questions', 'replies', 'response'],
  },
  documents: {
    title: 'My Documents',
    does: 'Request a photocopy of a contract or financial document ("Request a Document Copy") and follow each request. While a request is still awaiting review you can withdraw it with "Cancel request"; once the accounting team has acted on it, it can no longer be cancelled.',
    aliases: ['documents', 'document request', 'photocopy', 'copy of contract', 'cancel document request'],
  },
  interiors: {
    title: 'My Interior Requests',
    does: 'The interior designs you submitted from the Philview Android app (furniture placed in AR), one per property with every floor, and PMDI\'s review of each. You can view a design in 3D here. Designs are made and submitted in the Android app.',
    aliases: ['interior', 'interior request', 'furniture design', 'my design', '3d design'],
  },
  company: {
    title: 'Company Information',
    does: 'About Philstar Marketing & Development Inc. (PMDI) and how to reach us: offices, hotlines and email.',
    aliases: ['company', 'about', 'contact', 'offices'],
  },
  profile: {
    title: 'Profile Settings',
    does: 'Your name and phone number, and changing your password. Open it from the account menu beside the notification bell.',
    aliases: ['profile', 'account settings', 'change password', 'edit name', 'phone number'],
  },
};

export type SiteFeatureHelp = { id: string; title: string; how: string; aliases: string[] };

export const SITE_FEATURE_HELP: readonly SiteFeatureHelp[] = [
  {
    id: 'notifications',
    title: 'Notifications',
    how: 'The bell at the top shows your notifications. Opening one takes you to its record. "Mark all read" marks every notification read, and "Clear all" deletes them all.',
    aliases: ['notifications', 'bell', 'alerts', 'clear notifications', 'mark as read'],
  },
  {
    id: 'philip-history',
    title: 'Conversations with Philip',
    how: 'In Philip\'s chat, "New conversation" starts a fresh chat and keeps the old one under "Past conversations", where you can reopen, continue or delete it. Signed-in conversations are shared between the website and the app, and kept for 90 days.',
    aliases: ['chat history', 'past conversations', 'new conversation', 'delete chat'],
  },
  {
    id: 'password',
    title: 'Password and sign-in',
    how: 'Change your password on Profile Settings. If you forgot it, use "Forgot password?" on the sign-in page to get a reset link by email.',
    aliases: ['password', 'forgot password', 'reset password', 'cannot sign in', 'login problem'],
  },
  {
    id: 'android-app',
    title: 'The Philview Android app',
    how: 'Get the Android app from the homepage ("Get the app" or "Download the app", with a QR code): it downloads the app file (APK) directly to your phone. Philview is not on the Google Play Store, and there is no iPhone app. To see a house in AR, open the property in the Android app and tap "View in AR" (interior and furniture only); your saved designs then appear as interior requests.',
    aliases: ['download app', 'android app', 'mobile app', 'apk', 'install app', 'ar'],
  },
  {
    id: 'public-pages',
    title: 'Pages anyone can open',
    how: "Without signing in: Browse Properties, Featured Projects, the Buyer's Guide, FAQs, Features, Our Story, and the Contact page (a form that reaches our team). Sign in to see your own balance, appointments, documents and properties.",
    aliases: ['contact page', 'contact form', 'faq', 'faqs', 'buyers guide', 'our story', 'featured projects', 'without signing in'],
  },
  {
    id: 'language',
    title: 'Language',
    how: 'The website and the app are in English. Philip understands Filipino and Taglish, and replies in English.',
    aliases: ['filipino', 'tagalog', 'taglish', 'language', 'english', 'wika'],
  },
  {
    id: 'dark-mode',
    title: 'Dark mode',
    how: 'Switch between light and dark with the Sun/Moon control: in the menu when signed in, or the icon in the header when signed out.',
    aliases: ['dark mode', 'night mode', 'theme', 'light mode'],
  },
];
