/** Customer UI instructions, checked against both renderers. No account data or executable writes. */
import { CLIENT_PAGE_HELP } from '@/lib/siteHelp';
export type GuidePlatform = 'web' | 'android';
export type GuideLocation = { target: string; where: string; how: string };
export type CustomerFeatureGuide = {
  id: string;
  title: string;
  aliases: readonly string[];
  signedIn?: boolean;
  propertyRelated?: boolean;
  web: GuideLocation;
  android: GuideLocation;
};

const location = (target: string, where: string, how: string): GuideLocation => ({ target, where, how });

export const CUSTOMER_FEATURE_GUIDES: readonly CustomerFeatureGuide[] = [
  { id: 'password-change', title: 'Change your password', aliases: ['change password', 'update password', 'password change', 'palitan password'], signedIn: true,
    web: location('profile', 'Profile Settings', 'Open the account menu beside the notification bell, choose User Profile, and use the password section. Enter your current and new passwords, then confirm the change.'),
    android: location('menu', 'Profile & Settings', 'On Home, tap your profile avatar, then Change Password. Enter your current password, new password and confirmation, then confirm the change.') },
  { id: 'profile-edit', title: 'Edit your profile', aliases: ['edit profile', 'change name', 'change phone', 'phone number', 'edit account'], signedIn: true,
    web: location('profile', 'Profile Settings', 'Open the account menu beside the bell and choose User Profile. Edit your name or phone number and save your changes. Your sign-in email is read-only here.'),
    android: location('menu', 'Profile & Settings', 'On Home, tap your profile avatar and choose Edit Profile. Edit your name or phone number and save your changes. Your sign-in email is read-only here.') },
  { id: 'profile-photo', title: 'Profile photo', aliases: ['profile photo', 'profile picture', 'avatar', 'change photo'], signedIn: true,
    web: location('profile', 'Profile Settings', 'Open User Profile from the account menu beside the bell. Use the profile-photo control to choose an image; allow the upload to finish.'),
    android: location('menu', 'Profile & Settings', 'Tap your profile avatar on Home, then the profile-photo control to choose an image. Allow the upload to finish.') },
  { id: 'appearance', title: 'Dark mode', aliases: ['dark mode', 'light mode', 'night mode', 'theme', 'appearance'],
    web: location('profile', 'the appearance control', 'Use the Sun/Moon control in the account menu. Signed-out visitors have the theme icon in the header.'),
    android: location('menu', 'Profile & Settings', 'Tap your profile avatar on Home. Under Appearance, use Dark Mode to switch the theme.') },
  { id: 'money-visibility', title: 'Show or hide amounts', aliases: ['show amounts', 'hide amounts', 'eye button', 'money visibility', 'hidden balance'], signedIn: true,
    web: location('balance', 'Balance', 'Use the eye control in the top navigation to show or hide monetary amounts. Hidden amounts are masked throughout the customer financial screens.'),
    android: location('balance', 'Balance', 'Use the eye control labelled Show amounts or Hide amounts on Home or Balance. It changes the visibility of amounts throughout this app session.') },
  { id: 'document-copy', title: 'Request a document copy', aliases: ['request document', 'request copy', 'document copy', 'photocopy', 'copy of contract'], signedIn: true,
    web: location('documents', 'My Documents', 'Open My Documents, choose Request a Document Copy, select the document type, add the required note, and send the request. Only photocopies are requested; the accounting team reviews them.'),
    android: location('documents', 'My Documents', 'Open Activity, then My Documents. Tap Request Document (the plus control), select the type, add the required note, and submit the request. Only photocopies are requested; the accounting team reviews them.') },
  { id: 'document-cancel', title: 'Cancel a document request', aliases: ['cancel request', 'cancel document', 'withdraw document'], signedIn: true,
    web: location('documents', 'My Documents', 'Find the request in My Documents and use Cancel request while it is still awaiting review. Requests the accounting team has already acted on cannot be cancelled here.'),
    android: location('documents', 'My Documents', 'Open Activity, then My Documents. Find the waiting request and use its cancel control. Once the accounting team has acted on it, cancellation is unavailable.') },
  { id: 'quotations', title: 'View or respond to a quotation', aliases: ['accept quotation', 'decline quotation', 'view quotation', 'quotations', 'quotation response'], signedIn: true,
    web: location('balance', 'Balance', 'Open Balance and scroll to Quotations. Open the quotation, read its terms, and use Accept or Decline when a response is available. Review the confirmation before proceeding.'),
    android: location('balance', 'Balance', 'Tap Balance and scroll to Quotations. Open the quotation, read its terms, and use Accept or Decline when a response is available. Review the confirmation before proceeding.') },
  { id: 'statement-export', title: 'Export your statement', aliases: ['export statement', 'print statement', 'download statement', 'statement export', 'statement of account'], signedIn: true,
    web: location('balance', 'Balance', 'Open Balance and use Export statement. Re-authenticate when asked, then use the print view to print or save a PDF. There is no online payment checkout.'),
    android: location('balance', 'Balance', 'Tap Balance and use the statement export control at the top. Re-authenticate when asked, then choose a printer or Save as PDF in the Android print dialog. There is no online payment checkout.') },
  { id: 'payment-schedule', title: 'Your payment schedule', aliases: ['payment schedule', 'monthly dues', 'upcoming payments', 'due dates', 'transaction history'], signedIn: true,
    web: location('balance', 'Balance', 'Open Balance to see the payment schedule, upcoming dues and recorded transactions. The team records payments; this screen does not accept online payments.'),
    android: location('balance', 'Balance', 'Tap Balance to see the payment schedule, upcoming dues and recorded transactions. The team records payments; this screen does not accept online payments.') },
  { id: 'purchase-progress', title: 'Track your purchase', aliases: ['purchase progress', 'purchase steps', 'buying progress', 'property progress'], signedIn: true,
    web: location('myProperties', 'My Properties', 'Open My Properties and choose your property to see the purchase steps and the progress recorded by the team.'),
    android: location('myProperties', 'My Properties', 'Tap Balance, then View my properties. Choose your property to see the purchase steps and the progress recorded by the team.') },
  { id: 'appointment-booking', title: 'Book an appointment', aliases: ['book appointment', 'schedule appointment', 'appointment form', 'book viewing', 'schedule viewing'], signedIn: true,
    web: location('appointments', 'Appointments', 'Open Appointments and the booking form. Choose the consultation type, property when applicable, date, available time, notes and contact preference. Review the request before submitting; the team confirms it.'),
    android: location('appointments', 'Appointments', 'Tap Appointment and open the booking form. Choose the consultation type, property when applicable, date, available time, notes and contact preference. Review the request before submitting; the team confirms it.') },
  { id: 'appointment-cancel', title: 'Cancel an appointment', aliases: ['cancel appointment', 'cancel booking', 'appointment cancellation'], signedIn: true,
    web: location('appointments', 'Appointments', 'Open Appointments, find the relevant request and use its Cancel control when available. Read the confirmation before cancelling.'),
    android: location('appointments', 'Appointments', 'Tap Appointment, find the relevant request and use its Cancel control when available. Read the confirmation before cancelling.') },
  { id: 'appointment-reschedule', title: 'Reschedule an appointment', aliases: ['reschedule appointment', 'reschedule booking', 'change appointment date', 'move appointment'], signedIn: true,
    web: location('appointments', 'Appointments', 'Ask Philip to reschedule, naming the appointment and your preferred new date and time. Review and confirm the proposed change. Opening Appointments alone does not change a booking.'),
    android: location('appointments', 'Appointments', 'Ask Philip to reschedule, naming the appointment and your preferred new date and time. Review and confirm the proposed change. Opening Appointments alone does not change a booking.') },
  { id: 'human-inquiry', title: 'Contact the appropriate team', aliases: ['send inquiry', 'human assistance', 'staff reply', 'contact broker', 'contact accountant', 'contact marketing'], signedIn: true,
    web: location('inquiries', 'My Inquiries', 'Ask Philip your question and request the appropriate team when you need a person. Confirm the proposed inquiry before sending it. My Inquiries shows the question, replies and status; it has no separate new-inquiry form.'),
    android: location('inquiries', 'My Inquiries', 'Ask Philip your question and request the appropriate team when you need a person. Confirm the proposed inquiry before sending it. Open Activity, then My Inquiries, to read replies and status.') },
  { id: 'property-save', title: 'Save a property', aliases: ['save property', 'save house', 'heart button', 'add favorite', 'remove favorite', 'remove saved'], signedIn: true,
    web: location('wishlist', 'Saved Properties', 'Use the heart on a property to save it. Open Saved Properties from Browse Properties to find saved listings. Tap the heart again to remove a save.'),
    android: location('wishlist', 'Saved Properties', 'Use the heart on a property to save it. In Properties, tap Saved properties in the top bar to see your saves. Tap the heart again to remove a save.') },
  { id: 'property-compare', title: 'Compare properties', aliases: ['compare properties', 'compare houses', 'property comparison', 'compare button'], propertyRelated: false,
    web: location('properties', 'Browse Properties', 'In Browse Properties, select two or three available listings for comparison, then open Compare. A property held by another customer is not offered for comparison.'),
    android: location('properties', 'Properties', 'Open Properties on the List tab. Select two or three available listings for comparison, then open Compare. A property held by another customer is not offered for comparison.') },
  { id: 'loan-calculator', title: 'Loan calculator', aliases: ['loan calculator', 'mortgage calculator', 'calculate loan', 'estimate monthly', 'payment calculator'], propertyRelated: true,
    web: location('properties', 'a property detail page', 'Open an available property from Browse Properties and find its Loan Calculator. Enter the payment assumptions to see an illustrative estimate; it is not a financing approval or a confirmed quotation.'),
    android: location('properties', 'a property detail page', 'Tap an available property in Properties and find its Loan Calculator. Enter the payment assumptions to see an illustrative estimate; it is not a financing approval or a confirmed quotation.') },
  { id: 'property-map', title: 'Property map and lot outlines', aliases: ['property map', 'lot map', 'map view', 'site plan', 'lot highlight', 'lot outline', 'estate map'],
    web: location('properties', 'Browse Properties', 'Open Browse Properties and switch to Map View. Select a highlighted lot to see its status and linked design. Map outlines come from stored parcel boundaries; adding a property pin alone does not create a boundary. A flat site plan is shown when Google Maps cannot load.'),
    android: location('properties', 'Properties', 'Tap Properties, then Map. Drag or pinch to explore and tap a highlighted lot to see its status and linked design. Outlines come from stored parcel boundaries; a property pin alone does not create one. A flat plan is available when Google Maps cannot load.') },
  { id: 'property-filters', title: 'Property search and filters', aliases: ['property filters', 'filter properties', 'search properties', 'available properties', 'clear filters'],
    web: location('properties', 'Browse Properties', 'Open Browse Properties and use its search and filter controls to narrow the listings. Clear the filters to restore the full list. Map View has status filters for the lots.'),
    android: location('properties', 'Properties', 'Tap Properties and use Search and the filter controls on the List tab. Clear the filters to restore the full list. The Map tab has status filters for the lots.') },
  { id: 'property-details', title: 'Property details and 3D preview', aliases: ['property details', 'house details', '3d preview', '3d model', 'property photos'], propertyRelated: true,
    web: location('properties', 'a property detail page', 'Open a listing from Browse Properties for its photos and available details. Use the 3D model control when a model is supplied; the fullscreen control expands the viewer.'),
    android: location('properties', 'a property detail page', 'Tap a listing in Properties for its photos and available details. View in AR is available when the property has a compatible model and your device supports AR.') },
  { id: 'ar-viewing', title: 'View a property in AR', aliases: ['view in ar', 'ar viewer', 'augmented reality', 'ar viewing'], propertyRelated: true,
    web: location('properties', 'a property detail page', 'The website has a 3D preview. AR uses the Philview Android app: open a property there and tap View in AR when available. It needs a supported camera device and a compatible model.'),
    android: location('ar_viewer', 'the AR viewer', 'Open a property and tap View in AR when available. Allow camera access, find a supported surface and place the model. AR needs a supported device and a compatible property model.') },
  { id: 'furniture-editor', title: 'Interior and furniture customization', aliases: ['customize interior', 'furniture editor', 'place furniture', 'interior customization', 'arrange furniture'], propertyRelated: true,
    web: location('interiors', 'My Interior Requests', 'Create and submit furniture layouts in the Android app. My Interior Requests on the website shows submitted layouts and review status, with a 3D preview; the website does not run the Unity furniture editor.'),
    android: location('ar_viewer', 'the AR viewer', 'Open a supported property in AR and enter its furniture customization flow. Choose the floor, arrange furniture, save the layout and return to AR. Review the design before submitting it for the team to review; structural changes are not supported.') },
  { id: 'interior-status', title: 'Interior request status', aliases: ['interior request status', 'submitted designs', 'design review', 'interior requests'], signedIn: true,
    web: location('interiors', 'My Interior Requests', 'Open My Interior Requests to see your submitted design, its floors and the team review status.'),
    android: location('interiors', 'My Interior Requests', 'Open Activity, then My Interior Requests, to see your submitted design, its floors and the team review status.') },
  { id: 'notification-read', title: 'Read notifications', aliases: ['mark all read', 'mark notifications read', 'read notifications', 'notification bell'], signedIn: true,
    web: location('notifications', 'Notifications', 'Use the bell in the top navigation to open Notifications. Opening a notification takes you to its record. Mark all read marks the notification list as read.'),
    android: location('notifications', 'Notifications', 'Tap the notification bell on Home. Opening a notification takes you to its record. Use Mark all read to mark the list as read.') },
  { id: 'notification-delete', title: 'Delete notifications', aliases: ['clear notifications', 'delete notifications', 'clear all notifications'], signedIn: true,
    web: location('notifications', 'Notifications', 'Open the bell and use Clear all. Read the inline confirmation before deleting the notifications.'),
    android: location('notifications', 'Notifications', 'Open Notifications from the Home bell. Use the notification delete or clear control and review any confirmation shown.') },
  { id: 'chat-history', title: 'Past conversations', aliases: ['past conversations', 'chat history', 'old conversations', 'conversation history'], signedIn: true,
    web: location('chat_history', 'Past conversations', 'Open Ask Philip and choose Past conversations. You can reopen or delete a saved conversation. Signed-in conversations are shared with the Android app and kept for 90 days.'),
    android: location('chat_history', 'Past conversations', 'Open Ask Philip and choose Past conversations. You can reopen or delete a saved conversation. Signed-in conversations are shared with the website and kept for 90 days.') },
  { id: 'new-conversation', title: 'Start a new conversation', aliases: ['new conversation', 'new chat', 'start fresh chat'], signedIn: true,
    web: location('chat_history', 'Philip', 'Use New conversation in Ask Philip. Your previous conversation is retained under Past conversations instead of being discarded.'),
    android: location('chat_history', 'Philip', 'Use New conversation in Ask Philip. Your previous conversation is retained under Past conversations instead of being discarded.') },
  { id: 'image-search', title: 'Search by photo', aliases: ['image search', 'search by photo', 'photo search', 'upload image', 'paste image', 'camera search', 'send you image', 'send image', 'send photo', 'upload photo'],
    web: location('image_search', 'Philip photo search', 'Open Ask Philip and use the photo button beside the message box, or paste an image into the chat. Select a supported image no larger than 5 MB. Results suggest similar current listings, not a guarantee of an exact match.'),
    android: location('image_search', 'Image Search', 'Open Properties, tap Search, then Search by photo. Choose a photo or use the camera and allow the permission when asked. Results suggest similar current listings, not a guarantee of an exact match.') },
  { id: 'app-download', title: 'Install the Android app', aliases: ['download app', 'install app', 'android app', 'apk', 'get app'],
    web: location('home', 'the homepage app download', 'On the homepage, use Get the app or the Android download QR code to download the APK. Allow installation from your browser when Android asks. Philview is not on Google Play and has no iPhone app.'),
    android: location('dashboard', 'Home', 'You are already using the Android app. For another phone, use the Android download link or QR on philview.org. There is no iPhone app.') },
  { id: 'password-reset', title: 'Reset a forgotten password', aliases: ['forgot password', 'reset password', 'forgotten password'],
    web: location('reset-password', 'Reset password', 'Use Forgot password? on the sign-in page, enter your email and follow the reset link sent to your inbox. The confirmation does not reveal whether an account exists.'),
    android: location('menu', 'Profile & Settings', 'On the sign-in screen, use Forgot password? and enter your email. If you are already signed in, Change Password is in Profile & Settings. Follow the reset email instructions.') },
];

const words = (text: string) => text.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/\b(?:my|your|the|a|an|our|i)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Longest complete phrase wins; generic real-estate questions never match a partial word. */
export function findCustomerFeature(message: string): CustomerFeatureGuide | undefined {
  const text = ` ${words(message)} `;
  return CUSTOMER_FEATURE_GUIDES.flatMap(guide => guide.aliases.map(alias => ({ guide, alias: words(alias) })))
    .filter(({ alias }) => text.includes(` ${alias} `))
    .sort((a, b) => b.alias.length - a.alias.length)[0]?.guide;
}

export function isCustomerHelpQuestion(message: string): boolean {
  return /^(?:(?:hi|hello|please|philip)[,!\s]+)*(?:where\b|how (?:do|can|to)\b|what (?:button|page|screen|tab)\b|saan\b|paano\b|can(?:not|'t)? i\b|(?:can you )?(?:tell|show)(?: me)? (?:where|how)\b)/i.test(message.trim());
}

export type GuideHistoryTurn = { role: string; content: string };

export function featureForHelp(message: string, history: readonly GuideHistoryTurn[] = []): CustomerFeatureGuide | undefined {
  const direct = findCustomerFeature(message);
  if (direct || !isCustomerHelpQuestion(message) || !/\b(?:that|this|there|it|button|feature)\b/i.test(message)) return direct;
  for (const turn of [...history].slice(-4).reverse()) {
    const previous = findCustomerFeature(turn.content);
    if (previous) return previous;
  }
  return undefined;
}

export function canonicalCustomerPage(page: string): string {
  const route = page.split(/[/?]/)[0];
  const aliases: Record<string, string> = { 'my-properties': 'myProperties', 'document-requests': 'documents', 'interior-requests': 'interiors', faq: 'company', 'image-search': 'image_search', 'ar-viewer': 'ar_viewer' };
  return aliases[route] ?? route;
}

/** Relevant UI facts are independent of policy retrieval; web controls never leak into Android help. */
export function customerGuideKnowledge(message: string, platform: GuidePlatform, history: readonly GuideHistoryTurn[] = [], currentPage?: string): string {
  const feature = featureForHelp(message, history);
  const page = currentPage ? canonicalCustomerPage(currentPage) : undefined;
  const onPage = page && isCustomerHelpQuestion(message)
    ? CUSTOMER_FEATURE_GUIDES.filter(guide => guide[platform].target === (page === 'property-detail' ? 'properties' : page)).slice(0, 6) : [];
  const guides = [...new Map([...(feature ? [feature] : []), ...onPage].map(guide => [guide.id, guide])).values()];
  if (!guides.length) return '';
  return `Philview ${platform === 'web' ? 'website' : 'Android app'} user guide (controls for THIS client):\n` +
    guides.map(guide => `${guide.title}: ${guide[platform].how}`).join('\n');
}

const ANDROID_PAGES: Record<string, { title: string; where: string; does?: string }> = {
  dashboard: { title: 'Home', where: 'Tap Home in the bottom navigation.' },
  properties: { title: 'Properties', where: 'Tap Properties in the bottom navigation.' },
  appointments: { title: 'Appointments', where: 'Tap Appointment in the bottom navigation.' },
  balance: { title: 'Balance', where: 'Tap Balance in the bottom navigation.' },
  menu: { title: 'Profile & Settings', where: 'Tap your profile avatar on Home.', does: 'Edit Profile and Change Password are here, along with Appearance, support and account controls.' },
  activity: { title: 'Activity', where: 'Tap Activity in the bottom navigation.', does: 'This gathers My Inquiries, My Documents and My Interior Requests with their status.' },
  inquiries: { title: 'My Inquiries', where: 'Open Activity, then My Inquiries.' },
  documents: { title: 'My Documents', where: 'Open Activity, then My Documents.' },
  interiors: { title: 'My Interior Requests', where: 'Open Activity, then My Interior Requests.' },
  myProperties: { title: 'My Properties', where: 'Tap Balance, then View my properties.' },
  wishlist: { title: 'Saved Properties', where: 'Open Properties, then Saved properties in the top bar.' },
  company: { title: 'FAQs', where: 'Tap your profile avatar on Home, then FAQ.', does: 'Read common questions and the company contact information.' },
  notifications: { title: 'Notifications', where: 'Tap the notification bell on Home.', does: 'Read account alerts and open the record associated with a notification.' },
  image_search: { title: 'Image Search', where: 'Open Properties, tap Search, then Search by photo.', does: 'Choose a photo or use the camera to look for similar listings.' },
  ar_viewer: { title: 'the AR viewer', where: 'Open a supported property and tap View in AR.', does: 'A supported device, camera permission and a compatible model are required.' },
  chat_history: { title: 'Past conversations', where: 'Open Ask Philip and choose Past conversations.', does: 'Reopen or delete saved conversations, retained for 90 days.' },
  terms: { title: 'Terms and Conditions', where: 'Open Profile & Settings, then Terms and Conditions.', does: 'Read the current draft platform terms.' },
  privacy: { title: 'Privacy Policy', where: 'Open Profile & Settings, then Privacy Policy.', does: 'Read the current draft privacy policy.' },
};

const WEB_PUBLIC_PAGES: Record<string, string> = {
  home: 'the homepage', 'our-story': 'Our Story', 'featured-projects': 'Featured Projects',
  'buyers-guide': "the Buyer's Guide", faqs: 'FAQs', features: 'Features', contact: 'Contact',
  terms: 'Terms and Conditions', privacy: 'Privacy Policy', cookies: 'the Cookie Policy',
  login: 'Sign in', 'reset-password': 'Reset password', 'verify-email': 'Email verification',
};

export function customerPageHelp(target: string, platform: GuidePlatform): { title: string; where: string; does: string } | undefined {
  if (platform === 'android') {
    const entry = ANDROID_PAGES[target];
    if (!entry) return undefined;
    return { ...entry, does: entry.does ?? CLIENT_PAGE_HELP[target]?.does ?? '' };
  }
  const feature = CUSTOMER_FEATURE_GUIDES.find(guide => ['notifications', 'chat_history', 'image_search'].includes(target) && guide.web.target === target);
  if (feature) return { title: feature.web.where, where: feature.web.how, does: '' };
  const help = CLIENT_PAGE_HELP[target];
  if (help) {
    const where = target === 'profile' ? 'Open the account menu beside the bell and choose User Profile.'
      : target === 'wishlist' ? 'Open Browse Properties and choose Saved Properties.'
        : target === 'company' ? 'The footer links Our Story and Contact; Philip can also open Company Information.'
          : `Open ${help.title} from the customer navigation.`;
    return { title: help.title, where, does: help.does };
  }
  const title = WEB_PUBLIC_PAGES[target];
  return title ? { title, where: `Open ${title} using the website navigation or footer links.`, does: '' } : undefined;
}
