package com.example.philview_mobile.ui.navigation

import androidx.compose.ui.platform.testTag

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import com.example.philview_mobile.messaging.PUSH_LOG_TAG
import com.example.philview_mobile.messaging.registerFcmToken
import com.example.philview_mobile.messaging.unregisterFcmToken
import com.example.philview_mobile.MainActivity
import androidx.compose.material3.Scaffold
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import com.example.philview_mobile.util.LegalDocumentIds
import com.example.philview_mobile.util.MoneyVisibility
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.navigation.NavHostController
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.dialog
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.DialogProperties
import com.example.philview_mobile.data.AppPreferences
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.ui.screens.VerifyEmailScreen
import com.example.philview_mobile.ui.screens.UpdateRequiredScreen
import com.example.philview_mobile.ui.screens.CustomerTutorialScreen
import com.example.philview_mobile.util.isCustomerRole
import com.example.philview_mobile.util.shouldShowTutorial
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.example.philview_mobile.ui.screens.readInstalledVersionCode
import com.example.philview_mobile.util.AndroidAppConfig
import com.example.philview_mobile.util.AppVersionGateDecision
import com.example.philview_mobile.util.decideAppVersionGate
import com.example.philview_mobile.util.gateConfigAfter
import com.example.philview_mobile.util.EmailVerification
import com.example.philview_mobile.util.ARCHIVED_ACCOUNT_MESSAGE
import com.example.philview_mobile.util.blockedMessage
import com.example.philview_mobile.util.decideAccountAccess
import com.example.philview_mobile.util.isDisabledAccountError
import com.example.philview_mobile.util.ChatContract
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.AppointmentPrefill
import com.example.philview_mobile.model.PropertyIntent
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.PhilviewBottomNav
import com.example.philview_mobile.ui.components.ChatFabDockSide
import com.example.philview_mobile.ui.components.SwipeableChatFab
import com.example.philview_mobile.ui.screens.ActivityScreen
import com.example.philview_mobile.ui.screens.AppointmentsScreen
import com.example.philview_mobile.ui.screens.ArViewerScreen
import com.example.philview_mobile.ui.screens.AuthScreen
import com.example.philview_mobile.ui.screens.BalanceScreen
import com.example.philview_mobile.ui.screens.MyPropertiesRoute
import com.example.philview_mobile.ui.screens.ChatbotScreen
import com.example.philview_mobile.ui.screens.DashboardScreen
import com.example.philview_mobile.ui.screens.DocumentRequestsScreen
import com.example.philview_mobile.ui.screens.FaqScreen
import com.example.philview_mobile.ui.screens.ImageSearchScreen
import com.example.philview_mobile.ui.screens.InquiriesScreen
import com.example.philview_mobile.ui.screens.InteriorRequestsScreen
import com.example.philview_mobile.ui.screens.LegalDocumentScreen
import com.example.philview_mobile.ui.screens.NotificationsScreen
import com.example.philview_mobile.ui.screens.PropertiesScreen
import com.example.philview_mobile.ui.screens.ProfileScreen
import com.example.philview_mobile.ui.screens.PropertyDetailScreen
import com.example.philview_mobile.ui.screens.WishlistScreen
import com.example.philview_mobile.ui.theme.PhilviewBlue
import com.example.philview_mobile.ui.theme.PhilviewRadius

import com.google.firebase.auth.FirebaseUser
import androidx.compose.runtime.rememberCoroutineScope
import com.example.philview_mobile.R
import com.example.philview_mobile.ui.screens.notifyStaffOfNewCustomer
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import com.example.philview_mobile.ui.theme.PhilviewRule
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import com.example.philview_mobile.util.tabSlideDirection
import com.example.philview_mobile.util.tabSwipeTarget

/**
 * Profile-sync failures (B55). Follows the one-`Philview*`-tag-per-subsystem convention that
 * `PhilviewAr` and `PhilviewEditor` already use: `adb logcat -s PhilviewProfile`.
 */
private const val PROFILE_LOG_TAG = "PhilviewProfile"

/** QA #20's update gate: `adb logcat -s PhilviewUpdate`. Its only failure is a config it could not read. */
private const val UPDATE_LOG_TAG = "PhilviewUpdate"

/** Tab-to-tab slide length: quick enough to feel like a swipe, long enough to read the direction. */
private const val TAB_SLIDE_MS = 280

@Composable
fun PhilviewApp(
    isDarkMode: Boolean,
    pendingArNavigation: MainActivity.PendingArNavigation? = null,
    onPendingArNavigationConsumed: () -> Unit = {},
    onToggleDarkMode: (Boolean) -> Unit
) {
    val auth = FirebaseProvider.auth
    var user by remember { mutableStateOf<UserProfile?>(null) }
    var isCheckingAuth by remember { mutableStateOf(true) }
    // B92: a signed-in customer who must verify their email first. Kept OUT of `user`, so nothing
    // below MainApp is reachable until `VerifyEmailScreen` clears it.
    var pendingVerification by remember { mutableStateOf<UserProfile?>(null) }
    // QA #1: `users/{uid}.role` for the signed-in account, and whether it has been read yet. Only
    // the auth-state listener resolves it -- `AuthScreen` hands over a profile before the role is
    // known -- so the customer tutorial waits for this rather than guessing from a sign-in.
    var userRole by remember { mutableStateOf<String?>(null) }
    var isRoleResolved by remember { mutableStateOf(false) }
    // Scope audit 2026-10-18: why the last sign-in was refused (archived or staff), shown by AuthScreen.
    var authBlockMessage by remember { mutableStateOf<String?>(null) }

    /** Signs out an account this app must not serve, through the same path as Logout. */
    fun refuseSignIn(message: String) {
        authBlockMessage = message
        user = null
        pendingVerification = null
        unregisterFcmToken(auth.currentUser?.uid) { auth.signOut() }
    }

    /** True when this Firebase session must verify first (mirror of web's rule; `role` from Firestore). */
    fun mustVerify(firebaseUser: FirebaseUser?, role: String?): Boolean =
        firebaseUser != null && EmailVerification.requires(
            role = role,
            emailVerified = firebaseUser.isEmailVerified,
            providerIds = firebaseUser.providerData.map { it.providerId },
            creationTimestampMs = firebaseUser.metadata?.creationTimestamp
        )

    val signupScope = rememberCoroutineScope()
    val signupContext = LocalContext.current
    val signupBaseUrl = remember { signupContext.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    DisposableEffect(Unit) {
        val listener = com.google.firebase.auth.FirebaseAuth.AuthStateListener { firebaseAuth ->
            val currentUser = firebaseAuth.currentUser
            if (currentUser == null) {
                user = null
                pendingVerification = null
                userRole = null
                isRoleResolved = false
                isCheckingAuth = false
            } else {
                // Cleared per sign-in so a second refusal with the same text still reaches AuthScreen.
                authBlockMessage = null
                // The website disables an archived account in Firebase Auth, which a session kept on
                // this device does not notice until it next talks to Auth. Ask now, so an archived
                // customer is signed out at launch with the reason rather than whenever a token expires.
                // Any other failure (offline, say) is ignored: the profile read below still decides.
                currentUser.reload().addOnFailureListener { error ->
                    if (isDisabledAccountError(error)) refuseSignIn(ARCHIVED_ACCOUNT_MESSAGE)
                }
                resolveUserProfile(currentUser) { profile, role, archived ->
                    // Signed out (or into another account) while the read was in flight: stale.
                    if (auth.currentUser?.uid != currentUser.uid) return@resolveUserProfile
                    // Archived accounts and staff accounts never reach MainApp -- and get no
                    // profile backfill below, which would write customer fields onto them.
                    val blockedMessage = decideAccountAccess(role, archived).blockedMessage()
                    if (blockedMessage != null) {
                        refuseSignIn(blockedMessage)
                        return@resolveUserProfile
                    }
                    userRole = role
                    isRoleResolved = true
                    // B92: cold start is this app's "reload" -- the path the website's check missed.
                    if (mustVerify(currentUser, role)) {
                        user = null
                        pendingVerification = profile
                    } else {
                        pendingVerification = null
                        user = profile
                    }
                    // B55: this discarded `onComplete` entirely -- the last site of the class B48
                    // swept out of the Firestore writes. It matters because
                    // `listenUserAccountProfile` returns an empty `UserAccountProfile()` for a
                    // missing document, so a silently rejected backfill shows the customer zeroed
                    // financials with no error anywhere. Its twin at `AuthScreen.kt:101` reports;
                    // this relaunch path did not.
                    //
                    // Deliberately logged rather than surfaced, and that decision is the fix --
                    // do not "improve" it into a banner. This runs on every auth state change,
                    // including every cold start, so a transient network failure would put an
                    // error in front of a customer on app launch for something they cannot act on.
                    // There is also no error surface at this level: the branch below renders a
                    // spinner, `AuthScreen`, or the whole `MainApp`, and nothing else.
                    FirestoreRepository.ensureUserProfile(
                        profile,
                        onCreated = { name, email -> signupScope.launch { notifyStaffOfNewCustomer(signupBaseUrl, profile.id, name, email) } }
                    ) { _, ex ->
                        if (ex != null) {
                            Log.w(
                                PROFILE_LOG_TAG,
                                "Profile backfill failed for ${profile.id}; account screens may " +
                                    "show zeroed financials until the next successful sign-in",
                                ex
                            )
                        }
                    }
                    isCheckingAuth = false
                }
            }
        }
        auth.addAuthStateListener(listener)
        onDispose { auth.removeAuthStateListener(listener) }
    }

    // Push registration, keyed on the ACCOUNT rather than the token.
    //
    // `PhilviewMessagingService.onNewToken` only fires when FCM issues or rotates a token, which is
    // the wrong event: on a device whose token was issued long ago, signing in would record nothing
    // and that account would simply never be reachable by push. Keying on `user?.id` records the
    // existing token against whoever just signed in.
    //
    // The permission request rides along because there is no point holding a token for a device
    // that is not allowed to show anything. Asking here rather than at first launch means the
    // customer is already signed in and the prompt has visible context.
    val context = LocalContext.current
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        // Nothing to retract on denial: a declined prompt is a preference, not a failure, and the
        // in-app bell and Notifications screen keep working either way. Logged so a silent absence
        // of pushes is answerable from logcat.
        Log.i(PUSH_LOG_TAG, if (granted) "notifications permitted" else "notifications declined")
    }
    LaunchedEffect(user?.id) {
        // Respondent feedback item 10: a sign-out or a different account starts with amounts hidden.
        MoneyVisibility.hide()
        val signedInId = user?.id ?: return@LaunchedEffect
        registerFcmToken(signedInId)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    // QA #20: the hard update gate, decided before sign-in and above every branch below, so a
    // build PMDI has retired is stopped at the door (Bench, 2026-10-01: block, not remind). It
    // FAILS OPEN: no config, an unreadable or malformed one, a cold start offline, or an installed
    // version the package manager will not report all let the customer in -- the gate must never
    // be what locks anyone out of a working build. Every one of those rules is in
    // util/AppVersionGate.kt; this only wires it up.
    val installedVersionCode = remember(context) { readInstalledVersionCode(context) }
    var appUpdateConfig by remember { mutableStateOf<AndroidAppConfig?>(null) }
    DisposableEffect(Unit) {
        val registration = FirestoreRepository.listenAndroidAppConfig(
            onUpdate = { read -> appUpdateConfig = gateConfigAfter(appUpdateConfig, read) },
            onError = { error ->
                // Logged, never surfaced: the customer can do nothing about it, and the answer to
                // "the gate could not be read" is to let them in.
                Log.w(UPDATE_LOG_TAG, "update config unreadable; not gating this launch", error)
                appUpdateConfig = null
            }
        )
        onDispose { registration.remove() }
    }
    val blockingUpdateConfig = appUpdateConfig?.takeIf {
        decideAppVersionGate(installedVersionCode, it) == AppVersionGateDecision.BLOCK
    }

    if (blockingUpdateConfig != null) {
        UpdateRequiredScreen(config = blockingUpdateConfig)
    } else if (isCheckingAuth) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = PhilviewBlue)
        }
    } else if (pendingVerification != null) {
        VerifyEmailScreen(
            profile = pendingVerification!!,
            onVerified = { verified ->
                pendingVerification = null
                user = verified
            },
            onSignOut = {
                pendingVerification = null
                auth.signOut()
            }
        )
    } else if (user == null) {
        // B92: sign-in and sign-up land here too. The role is not known yet, so this treats the
        // account as a customer; the auth-state listener re-resolves with the real role and signs
        // out an archived or staff account. A profile handed over after that refusal (or after any
        // sign-out) is ignored, or MainApp would open with nobody signed in.
        AuthScreen(onLogin = { profile ->
            if (auth.currentUser?.uid != profile.id || authBlockMessage != null) {
                return@AuthScreen
            } else if (user?.id == profile.id) {
                // The auth listener already loaded this account from Firestore; AuthScreen's profile
                // only guesses the name from the Auth display name or the email ("demo+client").
                return@AuthScreen
            } else if (mustVerify(auth.currentUser, null)) {
                pendingVerification = profile
            } else {
                user = profile
            }
        }, blockedMessage = authBlockMessage)
    } else {
        // QA #1: the customer tutorial, shown once per device after a CUSTOMER signs in (and only
        // past the email-verification gate above, since this branch is MainApp), and replayable
        // from Profile & Settings. Drawn OVER MainApp rather than instead of it, so finishing a
        // replay lands back on Profile; MainApp is hidden from accessibility while it shows, so
        // TalkBack cannot wander into the screen underneath. Who sees it is util/CustomerTutorial.kt.
        val isCustomer = isRoleResolved && isCustomerRole(userRole)
        var isTutorialVisible by remember { mutableStateOf(false) }
        LaunchedEffect(user?.id, isRoleResolved, userRole) {
            if (isRoleResolved &&
                shouldShowTutorial(userRole, AppPreferences.isCustomerTutorialSeen(context))
            ) {
                isTutorialVisible = true
            }
        }
        Box(modifier = Modifier.fillMaxSize()) {
            Box(
                modifier = if (isTutorialVisible) {
                    Modifier.fillMaxSize().clearAndSetSemantics { }
                } else {
                    Modifier.fillMaxSize()
                }
            ) {
                MainApp(
                    user = user!!,
                    // B66: drop this device's push token BEFORE signing out, not after and not alongside.
                    // `users/{uid}/fcmTokens` is self-access only, so the delete has to be issued while
                    // this account is still signed in -- and until 2026-08-28 nothing dropped it at all,
                    // so the previous account's notification titles and bodies kept arriving on the
                    // handset after someone else signed in.
                    //
                    // `unregisterFcmToken` always calls back, including on failure and on a 3s timeout, so
                    // a token that cannot be cleared never becomes a customer who cannot log out. All
                    // three logout entry points (the Profile dialog, the chatbot's `logout` action, and
                    // the chat sheet) funnel through here, so this is the only place it has to be right.
                    onLogout = {
                        val uid = auth.currentUser?.uid
                        signupScope.launch {
                            // QG-15: before signing out, while the rules still allow it. A slow network
                            // must not hold up signing out, hence the cap (web's is the same 2 s). `finally`:
                            // this scope dies with the screen, and a rotation during the wait must not
                            // leave a customer who pressed Logout still signed in.
                            try {
                                if (uid != null) {
                                    withTimeoutOrNull(2_000) { runCatching { FirestoreRepository.archiveCurrentConversation(uid) } }
                                }
                            } finally {
                                unregisterFcmToken(uid) { auth.signOut() }
                            }
                        }
                    },
                    onUserUpdated = { updated -> user = updated },
                    isDarkMode = isDarkMode,
                    pendingArNavigation = pendingArNavigation,
                    onPendingArNavigationConsumed = onPendingArNavigationConsumed,
                    onToggleDarkMode = onToggleDarkMode,
                    // Customers only: staff use the web dashboards, and the tour describes the customer app.
                    onReplayTutorial = if (isCustomer) {
                        { isTutorialVisible = true }
                    } else {
                        null
                    }
                )
            }
            if (isTutorialVisible) {
                CustomerTutorialScreen(
                    onFinish = {
                        AppPreferences.setCustomerTutorialSeen(context, true)
                        isTutorialVisible = false
                    }
                )
            }
        }
    }
}

@Composable
private fun MainApp(
    user: UserProfile,
    onLogout: () -> Unit,
    onUserUpdated: (UserProfile) -> Unit,
    isDarkMode: Boolean,
    pendingArNavigation: MainActivity.PendingArNavigation?,
    onPendingArNavigationConsumed: () -> Unit,
    onToggleDarkMode: (Boolean) -> Unit,
    onReplayTutorial: (() -> Unit)?
) {
    val navController = rememberNavController()
    val navBackStackEntry by navController.currentBackStackEntryAsState()
    val rawRoute = navBackStackEntry?.destination?.route ?: AppRoute.Dashboard.route
    var contentRoute by rememberSaveable { mutableStateOf(rawRoute) }
    var contentPropertyId by rememberSaveable { mutableStateOf<String?>(null) }
    var isChatFabExpanded by remember { mutableStateOf(true) }
    var isPropertiesMapVisible by remember { mutableStateOf(false) }
    var isChatFabHidden by rememberSaveable { mutableStateOf(true) }
    var chatFabDockSide by rememberSaveable { mutableStateOf(ChatFabDockSide.End) }
    var chatFabAutoResetToken by remember { mutableIntStateOf(0) }
    var appointmentPrefill by remember { mutableStateOf<AppointmentPrefill?>(null) }
    var scrollToResponses by remember { mutableStateOf(false) }
    // Whether the Appointments screen was *pushed* (Dashboard) rather than *selected* (tab), which
    // decides if it draws a back arrow. It has to be tracked here because the two are identical
    // from the back stack's point of view: the tab navigates with `popUpTo(startDestination)`,
    // which pops above Dashboard and keeps it, so both entries sit one deep with Dashboard below.
    //
    // Deliberately a flag rather than a route argument. A `appointments?showBack=` route would make
    // `rawRoute` -- and therefore `contentRoute` -- the arg *pattern*, which is compared by identity
    // against `showBottomNavRoutes`, `showChatFabRoutes` and `bottomNavItems`. Missing those lists
    // would silently drop the tab bar and the Ask Philip FAB and leave the tab unhighlighted, which
    // is the bug the comment on `showBottomNavRoutes` below records for Menu. This flag keeps
    // `contentRoute` exactly "appointments" and matches how `scrollToResponses` and
    // `appointmentPrefill` already carry "how did we get here" into this same screen.
    //
    // A plain delegated `Boolean`, matching `scrollToResponses` and `appointmentPrefill` beside it.
    //
    // Worth recording because it was briefly held as a `MutableState` on a wrong diagnosis: while
    // B65 was still live, the arrow never appeared with a `Boolean`, and that was misread as the
    // value going stale inside the `composable {}` content lambda. It was not. The B65 navigation
    // was restoring a previously-saved Appointments entry, so the composition on screen was not the
    // one this value had just been written for. **Controlled after the B65 fix: a plain `Boolean`
    // shows the arrow correctly and passes the whole sweep**, and the two siblings above -- read the
    // same way, from the chatbot -- were verified working on device at the same time. There is no
    // stale-capture problem here to design around.
    var appointmentsWasPushed by remember { mutableStateOf(false) }
    var propertyIntent by remember { mutableStateOf<PropertyIntent?>(null) }

    // Menu stays in this set even though it is no longer a tab: it is reached
    // from the top-bar avatar, and losing the bottom bar on the way into
    // settings would strand the customer with only the system back gesture.
    // The five bottom-nav tabs, and only those. `AppRoute.Menu` used to be
    // here because Menu *was* the fifth tab; once Activity took that slot and
    // Profile moved behind the Dashboard avatar, leaving Menu in this set drew
    // a tab bar with nothing highlighted (`isActive` compares against
    // `bottomNavItems`, which no longer contains "menu"). Profile now behaves
    // like every other detail screen: no tab bar, its own back arrow.
    val showBottomNavRoutes = setOf(
        AppRoute.Dashboard.route,
        AppRoute.Properties.route,
        AppRoute.Appointments.route,
        AppRoute.Balance.route,
        AppRoute.Activity.route
    )

    // Deliberately a *separate* set, even though it starts as a superset.
    // These two lists answer different questions — "is this a tab?" and "should
    // the assistant be reachable here?" — and they were the same `Set` until
    // 2026-08-13, so removing Profile from the tab bar silently took the Ask
    // Philip FAB off Profile with it. Keep them apart even when they agree.
    val showChatFabRoutes = showBottomNavRoutes + setOf(
        AppRoute.Menu.route,
        AppRoute.MyProperties.route,
        AppRoute.Wishlist.route,
        AppRoute.Faq.route,
        AppRoute.Notifications.route,
        AppRoute.Inquiries.route,
        AppRoute.DocumentRequests.route,
        AppRoute.InteriorRequests.route,
        AppRoute.PropertyDetail.routeWithArgs,
        AppRoute.Legal.routeWithArgs
    )

    LaunchedEffect(rawRoute, navBackStackEntry?.arguments?.getString(AppRoute.PropertyDetail.ARG_PROPERTY_ID)) {
        // Keep the underlying content route stable when showing the chat as a dialog overlay.
        if (rawRoute != AppRoute.Chatbot.route) {
            contentRoute = rawRoute
            // Detail-page context only: the AR viewer owns its own changeable property picker.
            contentPropertyId = if (rawRoute == AppRoute.PropertyDetail.routeWithArgs)
                navBackStackEntry?.arguments?.getString(AppRoute.PropertyDetail.ARG_PROPERTY_ID) else null
        }
    }

    LaunchedEffect(contentRoute) {
        if (contentRoute != AppRoute.Balance.route) {
            isChatFabExpanded = true
        }
    }

    LaunchedEffect(chatFabAutoResetToken) {
        if (chatFabAutoResetToken <= 0) return@LaunchedEffect
        delay(5_000)
        isChatFabHidden = true
    }

    LaunchedEffect(pendingArNavigation) {
        val request = pendingArNavigation ?: return@LaunchedEffect
        navController.navigate(
            AppRoute.ArViewer.createRoute(
                propertyId = request.propertyId,
                floorKey = request.floorKey,
                refreshToken = request.refreshToken
            )
        ) {
            popUpTo(navController.graph.findStartDestination().id) {
                saveState = false
            }
            launchSingleTop = true
            restoreState = false
        }
        onPendingArNavigationConsumed()
    }

    // ONE definition of "switch to a bottom-nav tab". This exact block was duplicated five times
    // (the bottom bar, and the chatbot's appointments / balance / properties / dashboard routes),
    // and B65 came from a *sixth* path -- the Dashboard's "View All" -- doing a plain `navigate()`
    // into a tab destination instead.
    //
    // Why a plain push into a tab destination is a bug rather than a style choice: it leaves
    // `[Dashboard, Appointments]`, and the next tab tap's
    // `popUpTo(startDestination) { saveState = true }` then *saves* that popped entry while
    // `restoreState = true` *restores* it on the way to Dashboard -- so Home lands straight back on
    // Appointments and the only way out is the system back gesture. Route every tab navigation
    // through here; never hand-roll the block again.
    val navigateToTab: (String) -> Unit = { route ->
        navController.navigateToMainTab(route)
    }


    Scaffold(
        bottomBar = {
            // Only navigation reserves height. Philip floats over content.
            Column(
                modifier = if (contentRoute !in showBottomNavRoutes) {
                    Modifier.navigationBarsPadding()
                } else Modifier
            ) {
                if (contentRoute in showBottomNavRoutes) {
                    PhilviewBottomNav(
                        currentRoute = contentRoute,
                        items = bottomNavItems,
                        modifier = Modifier.testTag("philview-bottom-nav"),
                        onNavigate = { route ->
                            // Cleared on ANY tab tap -- including a tap on Appointments while it is
                            // already showing, which is why this sits *outside* the guard below.
                            // Selecting the tab is the customer saying "this is my top-level screen
                            // now", so the pushed-from-Dashboard back arrow ends there.
                            appointmentsWasPushed = false
                            if (route != contentRoute) {
                                navigateToTab(route)
                            }
                        }
                    )
                }
            }
        }
    ) { paddingValues ->
        val layoutDirection = LocalLayoutDirection.current
        val startPadding =
            if (layoutDirection == LayoutDirection.Ltr) {
                paddingValues.calculateLeftPadding(layoutDirection)
            } else {
                paddingValues.calculateRightPadding(layoutDirection)
            }
        val endPadding =
            if (layoutDirection == LayoutDirection.Ltr) {
                paddingValues.calculateRightPadding(layoutDirection)
            } else {
                paddingValues.calculateLeftPadding(layoutDirection)
            }
        val tabRoutes = remember { bottomNavItems.map { it.route } }
        Box(
            modifier = Modifier
                .fillMaxSize()
                // We manage status bar padding per-screen (top bars/headers) so the UI can
                // draw behind the status bar without a blank band above.
                .padding(
                    start = startPadding,
                    end = endPadding,
                    bottom = paddingValues.calculateBottomPadding()
                )
                .testTag("philview-content")
                // Swipe left/right on a tab = the neighbouring tab (util/TabSwipe.kt). The parent
                // sees a drag only when no Compose child took it first. The native Google Map
                // does not reliably consume Compose drags, so its visible tab explicitly opts out.
                .then(
                    if (contentRoute in showBottomNavRoutes &&
                        !(contentRoute == AppRoute.Properties.route && isPropertiesMapVisible)
                    ) {
                        Modifier.pointerInput(contentRoute) {
                            val distanceThreshold = size.width * 0.22f
                            val velocityThreshold = 900.dp.toPx()
                            val tracker = VelocityTracker()
                            var dragX = 0f
                            detectHorizontalDragGestures(
                                onDragStart = {
                                    dragX = 0f
                                    tracker.resetTracking()
                                },
                                onHorizontalDrag = { change, amount ->
                                    dragX += amount
                                    tracker.addPosition(change.uptimeMillis, change.position)
                                },
                                onDragEnd = {
                                    val target = tabSwipeTarget(
                                        tabs = tabRoutes,
                                        current = contentRoute,
                                        dragX = dragX,
                                        velocityX = tracker.calculateVelocity().x,
                                        distanceThresholdPx = distanceThreshold,
                                        velocityThresholdPx = velocityThreshold
                                    )
                                    if (target != null) {
                                        // As a tab tap does: the pushed-from-Dashboard arrow ends.
                                        appointmentsWasPushed = false
                                        navigateToTab(target)
                                    }
                                }
                            )
                        }
                    } else {
                        Modifier
                    }
                )
        ) {
            PhilviewNavHost(
                navController = navController,
                user = user,
                onLogout = onLogout,
                onUserUpdated = onUserUpdated,
                isDarkMode = isDarkMode,
                onToggleDarkMode = onToggleDarkMode,
                onReplayTutorial = onReplayTutorial,
                onFabExpandedChange = { expanded -> isChatFabExpanded = expanded },
                onPropertyMapVisibilityChanged = { visible -> isPropertiesMapVisible = visible },
                appointmentPrefill = appointmentPrefill,
                onAppointmentPrefillConsumed = { appointmentPrefill = null },
                scrollToResponses = scrollToResponses,
                onScrolledToResponses = { scrollToResponses = false },
                appointmentsWasPushed = appointmentsWasPushed,
                onAppointmentsPushed = { appointmentsWasPushed = true },
                onNavigateToTab = navigateToTab,
                propertyIntent = propertyIntent,
                onPropertyIntentConsumed = { propertyIntent = null },
                onOpenAppointments = { prefill, showResponses ->
                    appointmentPrefill = prefill
                    scrollToResponses = showResponses
                    // A selection, not a push, so no back arrow.
                    appointmentsWasPushed = false
                    navigateToTab(AppRoute.Appointments.route)
                },
                onOpenBalance = { navigateToTab(AppRoute.Balance.route) },
                onOpenProperties = {
                    propertyIntent = null
                    navigateToTab(AppRoute.Properties.route)
                },
                onOpenPropertyIntent = { intent ->
                    propertyIntent = intent
                    navController.navigateToRequestedProperties()
                },
                onOpenDashboard = {
                    // Also where the Appointments back arrow goes, so the pushed state ends here.
                    appointmentsWasPushed = false
                    navigateToTab(AppRoute.Dashboard.route)
                },
                onOpenFaq = {
                    navController.navigate(AppRoute.Faq.route) {
                        popUpTo(navController.graph.findStartDestination().id) {
                            saveState = true
                        }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                onOpenAr = { propertyId ->
                    navController.navigate(AppRoute.ArViewer.createRoute(propertyId = propertyId)) {
                        popUpTo(navController.graph.findStartDestination().id) {
                            saveState = true
                        }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                onOpenMenu = {
                    navController.navigate(AppRoute.Menu.route) {
                        popUpTo(navController.graph.findStartDestination().id) {
                            saveState = true
                        }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                onOpenNotifications = {
                    navController.navigate(AppRoute.Notifications.route) {
                        popUpTo(navController.graph.findStartDestination().id) {
                            saveState = true
                        }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                onOpenImageSearch = {
                    navController.navigate(AppRoute.ImageSearch.route) {
                        popUpTo(navController.graph.findStartDestination().id) {
                            saveState = true
                        }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                currentRoute = contentRoute,
                currentPropertyId = contentPropertyId,
                modifier = Modifier.fillMaxSize()
            )
            if (contentRoute in showChatFabRoutes) {
                SwipeableChatFab(
                    expanded = isChatFabExpanded,
                    hidden = isChatFabHidden,
                    dockSide = chatFabDockSide,
                    onHiddenChange = { hidden ->
                        isChatFabHidden = hidden
                        if (!hidden) {
                            chatFabAutoResetToken++
                        }
                    },
                    onDockSideChange = { chatFabDockSide = it },
                    onOpenChat = {
                        // Reset to the default hidden state shortly after activation.
                        chatFabAutoResetToken++
                        navController.navigate(AppRoute.Chatbot.route)
                    },
                    modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(72.dp)
                )
            }
        }
    }
}

@Composable
private fun PhilviewNavHost(
    navController: NavHostController,
    user: UserProfile,
    onLogout: () -> Unit,
    onUserUpdated: (UserProfile) -> Unit,
    isDarkMode: Boolean,
    onToggleDarkMode: (Boolean) -> Unit,
    onReplayTutorial: (() -> Unit)?,
    onFabExpandedChange: (Boolean) -> Unit,
    onPropertyMapVisibilityChanged: (Boolean) -> Unit,
    appointmentPrefill: AppointmentPrefill?,
    onAppointmentPrefillConsumed: () -> Unit,
    scrollToResponses: Boolean,
    onScrolledToResponses: () -> Unit,
    appointmentsWasPushed: Boolean,
    onAppointmentsPushed: () -> Unit,
    onNavigateToTab: (String) -> Unit,
    propertyIntent: PropertyIntent?,
    onPropertyIntentConsumed: () -> Unit,
    onOpenAppointments: (AppointmentPrefill?, Boolean) -> Unit,
    onOpenBalance: () -> Unit,
    onOpenProperties: () -> Unit,
    onOpenPropertyIntent: (PropertyIntent?) -> Unit,
    onOpenDashboard: () -> Unit,
    onOpenFaq: () -> Unit,
    onOpenAr: (String?) -> Unit,
    onOpenMenu: () -> Unit,
    onOpenNotifications: () -> Unit,
    onOpenImageSearch: () -> Unit,
    currentRoute: String,
    currentPropertyId: String?,
    modifier: Modifier = Modifier
) {
    // The safe entry point for any navigation whose destination is decided at RUNTIME rather than
    // written at the call site -- a screen's generic `onNavigate(route)`, or a route derived from
    // data like `resolveNotificationRoute(notification.type)`.
    //
    // Those callers cannot know whether the route they are holding is a tab, so a plain push was
    // reaching tab destinations and stranding the customer exactly as B65 did. Two such paths were
    // live when this was added (2026-08-28): a notification of type `appointment` resolves to
    // Appointments and `payment` to Balance, both tabs, both pushed plainly.
    //
    // Asking `bottomNavItems` rather than naming screens is what keeps the class closed -- add a
    // sixth tab and this still covers it, where `if (route == "appointments")` would silently not.
    val navigateToRoute: (String) -> Unit = { route ->
        if (bottomNavItems.any { it.route == route }) {
            // Clear the detail screen we are leaving BEFORE the tab navigation, and clear it
            // without `saveState`.
            //
            // Found on device 2026-08-28, and it is a second face of B65 rather than the same one:
            // routing the tab navigation correctly was not enough. From
            // `[Dashboard, Notifications]`, `navigateToTab`'s own
            // `popUpTo(startDestination) { saveState = true }` *saves* the popped Notifications
            // entry, and the next Home tap's `restoreState = true` faithfully restores it -- so
            // tapping an appointment notification landed on Appointments correctly and then Home
            // went back to Notifications. The customer is stranded exactly as before, one screen
            // over.
            //
            // Popping first means the tab navigation starts from `[Dashboard]`, which is the
            // arrangement the Dashboard's own "View All" already proves correct.
            navController.popBackStack(navController.graph.findStartDestination().id, false)
            onNavigateToTab(route)
        } else {
            navController.navigate(route)
        }
    }

    val tabRoutes = remember { bottomNavItems.map { it.route } }
    NavHost(
        navController = navController,
        startDestination = AppRoute.Dashboard.route,
        modifier = modifier,
        // Tab to tab slides in the direction of travel (a swipe or a tap); everything else keeps
        // NavHost's own default cross-fade (700 ms).
        enterTransition = {
            when (tabSlideDirection(tabRoutes, initialState.destination.route, targetState.destination.route)) {
                1 -> slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.Left, tween(TAB_SLIDE_MS)) +
                    fadeIn(tween(TAB_SLIDE_MS))
                -1 -> slideIntoContainer(AnimatedContentTransitionScope.SlideDirection.Right, tween(TAB_SLIDE_MS)) +
                    fadeIn(tween(TAB_SLIDE_MS))
                else -> fadeIn(tween(700))
            }
        },
        exitTransition = {
            when (tabSlideDirection(tabRoutes, initialState.destination.route, targetState.destination.route)) {
                1 -> slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.Left, tween(TAB_SLIDE_MS)) +
                    fadeOut(tween(TAB_SLIDE_MS))
                -1 -> slideOutOfContainer(AnimatedContentTransitionScope.SlideDirection.Right, tween(TAB_SLIDE_MS)) +
                    fadeOut(tween(TAB_SLIDE_MS))
                else -> fadeOut(tween(700))
            }
        }
    ) {
        composable(AppRoute.Dashboard.route) {
            DashboardScreen(
                user = user,
                onNavigate = { route ->
                    // B65: a tab destination must NEVER be reached by a plain push, even from the
                    // Dashboard. Pushing one leaves a duplicate above the start destination that
                    // the next tab tap saves and then restores, which strands the customer on
                    // Appointments with a dead Home tab. Tabs go through `navigateToTab`; only
                    // genuine detail destinations (image search, profile, AR) get a plain push.
                    val isTabDestination = bottomNavItems.any { it.route == route }
                    if (isTabDestination) {
                        // Every Dashboard route into Appointments is still an *arrival from the
                        // Dashboard* -- "View All", "Schedule New Appointment", and a property
                        // card's "Book Visit" -- so all three earn the back arrow.
                        if (route == AppRoute.Appointments.route) {
                            onAppointmentsPushed()
                        }
                        onNavigateToTab(route)
                    } else {
                        navController.navigate(route)
                    }
                },
                onOpenNotifications = { navController.navigate(AppRoute.Notifications.route) }
            )
        }
        composable(AppRoute.Properties.route) {
            PropertiesScreen(
                user = user,
                onOpenAr = { property ->
                    navController.navigate(AppRoute.ArViewer.createRoute(propertyId = property.id))
                },
                // Appointments is a TAB -- a plain push here strands the customer (B65).
                onSchedule = { onNavigateToTab(AppRoute.Appointments.route) },
                // Image search is a detail destination, not a tab, so a plain push is correct here.
                onOpenImageSearch = { navController.navigate(AppRoute.ImageSearch.route) },
                // The wishlist is a detail destination too -- a plain push is correct.
                onOpenWishlist = { navController.navigate(AppRoute.Wishlist.route) },
                // A detail destination -- plain push, never navigateToTab (B65).
                onOpenDetail = { property ->
                    navController.navigate(AppRoute.PropertyDetail.createRoute(property.id))
                },
                intent = propertyIntent,
                onIntentConsumed = onPropertyIntentConsumed,
                onMapVisibilityChanged = onPropertyMapVisibilityChanged
            )
        }
        composable(AppRoute.Appointments.route) {
            AppointmentsScreen(
                user = user,
                prefill = appointmentPrefill,
                scrollToResponses = scrollToResponses,
                onPrefillConsumed = onAppointmentPrefillConsumed,
                onScrolledToResponses = onScrolledToResponses,
                // Null when this is the selected tab, so the three tab screens stay consistent.
                // Goes to the Dashboard the same way the Home tab does, rather than
                // popBackStack(), so there is exactly one way to arrive at the Dashboard and it
                // cannot drift from the tab's behaviour.
                onBack = if (appointmentsWasPushed) onOpenDashboard else null
            )
        }
        composable(AppRoute.Balance.route) {
            BalanceScreen(
                userId = user.id,
                customerName = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" ").ifBlank { user.email },
                customerEmail = user.email,
                onFabExpandedChange = onFabExpandedChange,
                onOpenMyProperties = { navController.navigate(AppRoute.MyProperties.route) }
            )
        }
        composable(AppRoute.MyProperties.route) {
            MyPropertiesRoute(
                userId = user.id,
                onBack = { navController.popBackStack() },
                onOpenProperty = { propertyId ->
                    navController.navigate(AppRoute.PropertyDetail.createRoute(propertyId))
                }
            )
        }
        composable(AppRoute.Activity.route) {
            ActivityScreen(
                user = user,
                onOpenInquiries = { navController.navigate(AppRoute.Inquiries.route) },
                onOpenDocumentRequests = { navController.navigate(AppRoute.DocumentRequests.route) },
                onOpenInteriorRequests = { navController.navigate(AppRoute.InteriorRequests.route) }
            )
        }
        composable(AppRoute.Menu.route) {
            ProfileScreen(
                user = user,
                onBack = { navController.popBackStack() },
                onNavigate = { route -> navController.navigate(route) },
                onLogout = onLogout,
                isDarkMode = isDarkMode,
                onToggleDarkMode = onToggleDarkMode,
                onProfileUpdated = onUserUpdated,
                onReplayTutorial = onReplayTutorial
            )
        }
        composable(
            route = AppRoute.ArViewer.routeWithArgs,
            arguments = listOf(
                navArgument(AppRoute.ArViewer.ARG_PROPERTY_ID) {
                    nullable = true
                    defaultValue = ""
                },
                navArgument(AppRoute.ArViewer.ARG_FLOOR_KEY) {
                    nullable = true
                    defaultValue = ""
                },
                navArgument(AppRoute.ArViewer.ARG_REFRESH_TOKEN) {
                    nullable = true
                    defaultValue = ""
                }
            )
        ) { backStackEntry ->
            val propertyId =
                backStackEntry.arguments?.getString(AppRoute.ArViewer.ARG_PROPERTY_ID)
                    ?.takeIf { it.isNotBlank() }
            val floorKey =
                backStackEntry.arguments?.getString(AppRoute.ArViewer.ARG_FLOOR_KEY)
                    ?.takeIf { it.isNotBlank() }
            val refreshToken =
                backStackEntry.arguments?.getString(AppRoute.ArViewer.ARG_REFRESH_TOKEN)
                    ?.takeIf { it.isNotBlank() }
            ArViewerScreen(
                user = user,
                propertyId = propertyId,
                initialFloorKey = floorKey,
                refreshToken = refreshToken,
                onBack = { navController.popBackStack() }
            )
        }
        composable(AppRoute.ImageSearch.route) {
            ImageSearchScreen(
                onNavigate = { route -> navController.navigate(route) },
                onBack = { navController.popBackStack() },
                autoLaunchCamera = false
            )
        }
        composable(
            route = AppRoute.ImageSearch.routeWithArgs,
            arguments = listOf(
                navArgument(AppRoute.ImageSearch.ARG_AUTO_LAUNCH_CAMERA) {
                    type = NavType.BoolType
                    defaultValue = false
                }
            )
        ) { backStackEntry ->
            val autoLaunchCamera =
                backStackEntry.arguments?.getBoolean(AppRoute.ImageSearch.ARG_AUTO_LAUNCH_CAMERA) ?: false
            ImageSearchScreen(
                onNavigate = { route -> navController.navigate(route) },
                onBack = { navController.popBackStack() },
                autoLaunchCamera = autoLaunchCamera
            )
        }
        dialog(
            route = AppRoute.Chatbot.route,
            dialogProperties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(12.dp)
            ) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    // Was a raw `RoundedCornerShape(24.dp)`. At near-fullscreen this was the
                    // single most rounded surface in the app and the loudest remaining
                    // default-component tell on mobile. On the token now, so it squares with
                    // everything else and follows any later softening.
                    shape = RoundedCornerShape(PhilviewRadius.xl),
                    // `tonalElevation` stays (it tints, it does not cast). The 12.dp drop
                    // shadow was deferred by the square-surfaces commit until web could move
                    // in the same pass -- it has now, so this is paid off: rules, not blur.
                    // A border replaces it because this Surface is a near-fullscreen panel
                    // over the previous screen, and tone alone would not mark where it ends.
                    tonalElevation = 6.dp,
                    border = BorderStroke(PhilviewRule.width, MaterialTheme.colorScheme.outlineVariant),
                    color = MaterialTheme.colorScheme.surface
                ) {
                    val dismissChat: () -> Unit = { navController.popBackStack() }
                    ChatbotScreen(
                        user = user,
                        onClose = dismissChat,
                        onLogout = {
                            dismissChat()
                            onLogout()
                        },
                        onOpenAppointments = { prefill, showResponses ->
                            dismissChat()
                            onOpenAppointments(prefill, showResponses)
                        },
                        onOpenBalance = {
                            dismissChat()
                            onOpenBalance()
                        },
                        onOpenProperties = { intent ->
                            dismissChat()
                            onOpenPropertyIntent(intent)
                        },
                        onOpenDashboard = {
                            dismissChat()
                            onOpenDashboard()
                        },
                        onOpenFaq = {
                            dismissChat()
                            onOpenFaq()
                        },
                        onOpenAr = { propertyId ->
                            dismissChat()
                            onOpenAr(propertyId)
                        },
                        onOpenMenu = {
                            dismissChat()
                            onOpenMenu()
                        },
                        onOpenNotifications = {
                            dismissChat()
                            onOpenNotifications()
                        },
                        onOpenImageSearch = {
                            dismissChat()
                            onOpenImageSearch()
                        },
                        // Runtime target: Activity is a tab; the other account destinations are details.
                        onOpenAccountScreen = { destination ->
                            dismissChat()
                            val route = when (destination) {
                                ChatContract.Destination.INQUIRIES -> AppRoute.Inquiries.route
                                ChatContract.Destination.DOCUMENTS -> AppRoute.DocumentRequests.route
                                ChatContract.Destination.INTERIORS -> AppRoute.InteriorRequests.route
                                ChatContract.Destination.MY_PROPERTIES -> AppRoute.MyProperties.route
                                ChatContract.Destination.WISHLIST -> AppRoute.Wishlist.route
                                ChatContract.Destination.ACTIVITY -> AppRoute.Activity.route
                                ChatContract.Destination.TERMS -> AppRoute.Legal.createRoute(LegalDocumentIds.TERMS)
                                ChatContract.Destination.PRIVACY -> AppRoute.Legal.createRoute(LegalDocumentIds.PRIVACY)
                                else -> null
                            }
                            if (route != null) navigateToRoute(route)
                        },
                        currentRoute = currentRoute,
                        currentPropertyId = currentPropertyId
                    )
                }
            }
        }
        composable(AppRoute.Faq.route) {
            FaqScreen(
                onNavigate = { route -> navController.navigate(route) },
                onBack = { navController.popBackStack() }
            )
        }
        composable(AppRoute.Notifications.route) {
            NotificationsScreen(
                user = user,
                onBack = { navController.popBackStack() },
                // Route comes from `resolveNotificationRoute(type)`, so it is decided by DATA:
                // `appointment` and `payment` resolve to Appointments and Balance, both TABS.
                // A plain push there strands the customer (B65).
                onNavigate = navigateToRoute
            )
        }
        composable(AppRoute.Inquiries.route) {
            InquiriesScreen(user = user, onBack = { navController.popBackStack() })
        }
        composable(AppRoute.DocumentRequests.route) {
            DocumentRequestsScreen(user = user, onBack = { navController.popBackStack() })
        }
        composable(AppRoute.InteriorRequests.route) {
            InteriorRequestsScreen(user = user, onBack = { navController.popBackStack() })
        }
        composable(
            route = AppRoute.PropertyDetail.routeWithArgs,
            arguments = listOf(
                navArgument(AppRoute.PropertyDetail.ARG_PROPERTY_ID) { type = NavType.StringType }
            )
        ) { backStackEntry ->
            PropertyDetailScreen(
                user = user,
                propertyId = backStackEntry.arguments
                    ?.getString(AppRoute.PropertyDetail.ARG_PROPERTY_ID)
                    .orEmpty(),
                onBack = { navController.popBackStack() },
                onOpenAr = { property ->
                    navController.navigate(AppRoute.ArViewer.createRoute(propertyId = property.id))
                },
                // Appointments is a TAB -- a plain push here strands the customer (B65).
                onSchedule = { onNavigateToTab(AppRoute.Appointments.route) }
            )
        }
        composable(
            route = AppRoute.Legal.routeWithArgs,
            arguments = listOf(
                navArgument(AppRoute.Legal.ARG_DOCUMENT_ID) { type = NavType.StringType }
            )
        ) { backStackEntry ->
            LegalDocumentScreen(
                documentId = backStackEntry.arguments
                    ?.getString(AppRoute.Legal.ARG_DOCUMENT_ID)
                    .orEmpty(),
                onBack = { navController.popBackStack() }
            )
        }
        composable(AppRoute.Wishlist.route) {
            WishlistScreen(
                user = user,
                onBack = { navController.popBackStack() },
                // A detail destination -- plain push, never navigateToTab (B65).
                onOpenDetail = { property ->
                    navController.navigate(AppRoute.PropertyDetail.createRoute(property.id))
                },
                onOpenAr = { property ->
                    navController.navigate(AppRoute.ArViewer.createRoute(propertyId = property.id))
                },
                // Appointments is a TAB -- a plain push here strands the customer (B65).
                onSchedule = { onNavigateToTab(AppRoute.Appointments.route) }
            )
        }
    }
}

private fun resolveUserProfile(
    firebaseUser: FirebaseUser,
    /**
     * The profile, the `users/{uid}.role` (null if the document could not be read) and whether the
     * account is archived (false if it could not be read -- the website also disables it in Auth).
     */
    onResolved: (UserProfile, String?, Boolean) -> Unit
) {
    val uid = firebaseUser.uid
    val fallbackEmail = firebaseUser.email.orEmpty()
    val fallbackName = firebaseUser.displayName?.takeIf { it.isNotBlank() }
        ?: fallbackEmail.substringBefore("@").ifBlank { "User" }
    val userDoc = FirebaseProvider.firestore.collection("users").document(uid)
    userDoc.get()
        .addOnSuccessListener { snapshot ->
            val name = snapshot.getString("name")?.takeIf { it.isNotBlank() } ?: fallbackName
            val email = snapshot.getString("email")?.takeIf { it.isNotBlank() } ?: fallbackEmail
            val photoUrl = snapshot.getString("photoUrl")?.takeIf { it.isNotBlank() }
                ?: snapshot.getString("avatarUrl")?.takeIf { it.isNotBlank() }
                ?: firebaseUser.photoUrl?.toString().orEmpty()
            val phone = snapshot.getString("phone")?.takeIf { it.isNotBlank() }
                ?: firebaseUser.phoneNumber.orEmpty()
            val (first, middle, last) = splitName(name)
            onResolved(
                UserProfile(
                    id = uid,
                    firstName = if (first.isNotBlank()) first else fallbackName,
                    middleInitial = middle,
                    lastName = last,
                    email = email,
                    phone = phone,
                    photoUrl = photoUrl
                ),
                snapshot.getString("role"),
                snapshot.getBoolean("archived") == true
            )
        }
        .addOnFailureListener {
            val (first, middle, last) = splitName(fallbackName)
            onResolved(
                UserProfile(
                    id = uid,
                    firstName = if (first.isNotBlank()) first else fallbackName,
                    middleInitial = middle,
                    lastName = last,
                    email = fallbackEmail,
                    phone = firebaseUser.phoneNumber.orEmpty(),
                    photoUrl = firebaseUser.photoUrl?.toString().orEmpty()
                ),
                null,
                false
            )
        }
}

private fun splitName(fullName: String): Triple<String, String, String> {
    val parts = fullName.trim().split("\\s+".toRegex()).filter { it.isNotBlank() }
    val first = parts.firstOrNull().orEmpty()
    val last = if (parts.size > 1) parts.last() else ""
    val middle = if (parts.size > 2) parts[1].take(1).uppercase() else ""
    return Triple(first, middle, last)
}
