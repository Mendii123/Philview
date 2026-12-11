package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.runtime.Composable
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import com.example.philview_mobile.util.requestVerificationEmail
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.example.philview_mobile.ui.components.PasswordRequirements
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialException
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewLogo
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.components.TurnstileBox
import com.example.philview_mobile.util.typePersonName
import com.example.philview_mobile.util.ACCOUNT_TEXT_MAX_LENGTH
import com.example.philview_mobile.util.TURNSTILE_LOAD_TIMEOUT_MS
import com.example.philview_mobile.util.TurnstileStatus
import com.example.philview_mobile.util.captchaAllowsSignIn
import com.example.philview_mobile.util.turnstileBlock
import com.example.philview_mobile.util.PasswordReset
import com.example.philview_mobile.util.signInErrorMessage
import com.example.philview_mobile.util.capAccountText
import com.example.philview_mobile.util.capMiddleInitial
import com.example.philview_mobile.util.validatePasswordStrength
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.UserProfileChangeRequest
import java.net.HttpURLConnection
import java.net.URL
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.json.JSONObject
import com.example.philview_mobile.ui.theme.PhilviewStatus

@Composable
fun AuthScreen(
    /** Why PhilviewApp just signed this account out (archived or staff), or null. */
    blockedMessage: String? = null,
    onLogin: (UserProfile) -> Unit
) {
    val colorScheme = MaterialTheme.colorScheme
    var isLogin by remember { mutableStateOf(true) }
    var showPassword by remember { mutableStateOf(false) }
    var authError by remember { mutableStateOf<String?>(null) }
    val errorViewport = remember { BringIntoViewRequester() }
    LaunchedEffect(authError) {
        if (!authError.isNullOrBlank()) {
            // The error is inserted below Submit. Wait for its layout before scrolling it
            // above the keyboard, including asynchronous sign-in failures.
            withFrameNanos { }
            errorViewport.bringIntoView()
        }
    }
    // B94: the confirmation after "Forgot Password?" -- not an error, so it is not drawn as one.
    var authNotice by remember { mutableStateOf<String?>(null) }
    var isSendingReset by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var firstName by remember { mutableStateOf("") }
    var middleInitial by remember { mutableStateOf("") }
    var lastName by remember { mutableStateOf("") }
    // AuthScreen renders outside the NavHost (PhilviewApp.kt), so a signed-out user cannot be
    // navigated to AppRoute.Legal. The document opens in a Dialog instead, and the half-filled
    // form underneath keeps its state.
    var openLegalDocumentId by remember { mutableStateOf<String?>(null) }
    // Copied into the ordinary error line, so the next attempt replaces it like any other error.
    LaunchedEffect(blockedMessage) {
        if (blockedMessage != null) authError = blockedMessage
    }
    val context = LocalContext.current
    val auth = FirebaseProvider.auth
    val coroutineScope = rememberCoroutineScope()
    val webBaseUrl = remember(context) { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    val turnstileAction = if (isLogin) "signin" else "signup"
    var turnstileToken by remember { mutableStateOf("") }
    var turnstileAttempt by remember { mutableStateOf(0) }
    var isCheckingTurnstile by remember { mutableStateOf(false) }
    // A token is bound to its action, so switching tabs drops it.
    LaunchedEffect(turnstileAction) { turnstileToken = "" }
    var turnstileStatus by remember { mutableStateOf(TurnstileStatus.LOADING) }
    // A widget that never reports requires an explicit retry; it cannot authorize sign-in.
    LaunchedEffect(turnstileAction, turnstileAttempt) {
        turnstileStatus = TurnstileStatus.LOADING
        delay(TURNSTILE_LOAD_TIMEOUT_MS)
        if (turnstileStatus == TurnstileStatus.LOADING) turnstileStatus = TurnstileStatus.FAILED
    }
    val credentialManager = remember(context) {
        runCatching { CredentialManager.create(context) }.getOrNull()
    }
    val googleCredentialRequest = remember(context) {
        runCatching {
            val googleIdOption = GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(context.getString(R.string.default_web_client_id))
                .setAutoSelectEnabled(false)
                .build()
            GetCredentialRequest.Builder()
                .addCredentialOption(googleIdOption)
                .build()
        }.getOrNull()
    }
    val handleLoginSuccess: (UserProfile, Boolean) -> Unit = { profile, isSignUp ->
        FirestoreRepository.ensureUserProfile(
            profile,
            isSignUp = isSignUp,
            onCreated = { name, email -> coroutineScope.launch { notifyStaffOfNewCustomer(webBaseUrl, profile.id, name, email) } }
        ) { _, ex ->
            // Not over a refusal: a refused account is signed out mid-write, and that is not the news.
            if (ex != null && authError == null) {
                authError = "Signed in, but profile sync failed: ${ex.localizedMessage}"
            }
            onLogin(profile)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .navigationBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                // Plan 2026-09-27 (M3): appBar/onAppBar, not primary/onPrimary (B45) -- in dark mode `primary` is a
                // light accent, so this sign-in header was a pale slab on the dark page.
                .background(PhilviewStatus.colors.appBar)
                .statusBarsPadding()
                .padding(horizontal = 24.dp, vertical = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 16.dp),
                contentAlignment = Alignment.Center
            ) {
                PhilviewLogo(
                    // This header is `primary`, which is dark in the light
                    // theme and a light accent in dark — so the ink has to be
                    // derived, not fixed.
                    onBackground = PhilviewStatus.colors.appBar,
                    modifier = Modifier.height(64.dp)
                )
            }
            Text(
                text = "Philview Mobile",
                style = MaterialTheme.typography.titleLarge,
                color = PhilviewStatus.colors.onAppBar
            )
            Text(
                text = "Your Property Investment Partner",
                style = MaterialTheme.typography.bodyMedium,
                color = PhilviewStatus.colors.onAppBar.copy(alpha = 0.8f)
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp)
        ) {
            PhilviewCard(
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(24.dp)) {
                    Text(
                        text = if (isLogin) "Sign in to your account" else "Create Account",
                        style = MaterialTheme.typography.titleLarge,
                        color = colorScheme.onSurface
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = if (isLogin) {
                            "Sign in to access your property portfolio"
                        } else {
                            "Join Philstar to start your investment journey"
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant
                    )

                    Spacer(modifier = Modifier.height(20.dp))

                    OutlinedTextField(
                        value = email,
                        // QA #7: capped on sign-up only, as on web. This field is shared with sign-in,
                        // and an account created before the cap must never be locked out by it.
                        onValueChange = { email = if (isLogin) it else capAccountText(email, it) },
                        label = { Text("Email Address") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("auth_email")
                    )
                    Spacer(modifier = Modifier.height(12.dp))

                    if (!isLogin) {
                        OutlinedTextField(
                            value = firstName,
                            onValueChange = { firstName = capAccountText(firstName, typePersonName(it)) },
                            label = { Text("First Name") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("auth_first_name")
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        // QA #18: its own full-width row. Beside First Name at weight(0.4f) it got
                        // about 29% of the card, so "M.I. (Optional)" wrapped to "M.I. / (Opti /
                        // onal)" and the box grew taller than First Name. Full width, the label reads
                        // in full on one line; "Optional" moves to the supporting line; and the field
                        // takes one letter -- what sign-up saves anyway (take(1).uppercase()).
                        OutlinedTextField(
                            value = middleInitial,
                            onValueChange = { middleInitial = capMiddleInitial(it) },
                            label = { Text("Middle Initial") },
                            supportingText = { Text("Optional") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("auth_middle_initial")
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        OutlinedTextField(
                            value = lastName,
                            onValueChange = { lastName = capAccountText(lastName, typePersonName(it)) },
                            label = { Text("Last Name") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("auth_last_name")
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                    }
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password") },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("auth_password"),
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                    contentDescription = "Toggle password"
                                )
                            }
                        }
                    )
                    if (!isLogin) {
                        // Team QA 2026-10-27: the rules show from the start, not only after a failed submit.
                        PasswordRequirements(password = password)
                        Spacer(modifier = Modifier.height(12.dp))
                        // The same eye as Password (web's two fields share one switch too), so both
                        // can be checked against each other before submitting.
                        OutlinedTextField(
                            value = confirmPassword,
                            onValueChange = { confirmPassword = it },
                            label = { Text("Confirm Password") },
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("auth_confirm_password"),
                            visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                IconButton(onClick = { showPassword = !showPassword }) {
                                    Icon(
                                        imageVector = if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        contentDescription = "Toggle confirm password"
                                    )
                                }
                            }
                        )
                    }

                    if (isLogin) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.End
                        ) {
                            TextButton(
                                enabled = !isSendingReset,
                                modifier = Modifier.testTag("auth_forgot_password"),
                                onClick = {
                                    // B94: this was `onClick = { }`. Same flow as the website
                                    // (`util/PasswordReset.kt`): Philview's branded email through
                                    // /api/password-reset, Firebase's own when that answers 503.
                                    authNotice = null
                                    val emailError = PasswordReset.emailError(email)
                                    if (emailError != null) {
                                        authError = emailError
                                    } else {
                                        authError = null
                                        isSendingReset = true
                                        val resetEmail = PasswordReset.normalizeEmail(email)
                                        coroutineScope.launch {
                                            val step = runCatching { postPasswordReset(webBaseUrl, resetEmail) }
                                                .getOrElse { PasswordReset.Step.Failed(PasswordReset.UNREACHABLE_MESSAGE) }
                                            when (step) {
                                                is PasswordReset.Step.Sent -> authNotice = PasswordReset.SENT_MESSAGE
                                                is PasswordReset.Step.UseFirebaseFallback -> {
                                                    // An unknown address must read exactly like a known
                                                    // one, so the outcome is not reported either way.
                                                    sendFirebasePasswordReset(auth, resetEmail)
                                                    authNotice = PasswordReset.SENT_MESSAGE
                                                }
                                                is PasswordReset.Step.Failed -> authError = step.message
                                            }
                                            isSendingReset = false
                                        }
                                    }
                                }, shape = RectangleShape
                            ) {
                                Text(
                                    text = if (isSendingReset) "Sending…" else "Forgot Password?",
                                    color = colorScheme.primary
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(8.dp))
                    key(turnstileAction, turnstileAttempt) {
                        TurnstileBox(
                            baseUrl = webBaseUrl,
                            action = turnstileAction,
                            onToken = { turnstileToken = it },
                            onStatus = {
                                turnstileStatus = it
                                if (it == TurnstileStatus.FAILED) turnstileToken = ""
                            },
                        )
                    }
                    if (turnstileStatus == TurnstileStatus.FAILED) {
                        Text(
                            text = "The security check could not load. Retry to continue.",
                            style = MaterialTheme.typography.bodySmall,
                            color = colorScheme.error
                        )
                        TextButton(
                            onClick = {
                                authError = null
                                turnstileToken = ""
                                turnstileStatus = TurnstileStatus.LOADING
                                turnstileAttempt++
                            },
                            enabled = !isCheckingTurnstile,
                            shape = RectangleShape
                        ) { Text("Retry security check") }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    PrimaryButton(
                        text = if (isLogin) "Sign In" else "Create Account",
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("auth_primary"),
                        enabled = !isCheckingTurnstile,
                        onClick = {
                            if (isCheckingTurnstile) return@PrimaryButton
                            authError = null
                            authNotice = null
                            val trimmedEmail = email.trim()
                            val submittedPassword = password
                            val submittingLogin = isLogin
                            val submittedFirst = firstName.trim()
                            val submittedLast = lastName.trim()
                            val submittedAction = turnstileAction
                            val submittedToken = turnstileToken
                            // Signup only, never sign-in. The rule applies when a password is SET,
                            // not when it is used -- accounts created before this rule existed (and
                            // web accounts, which always had it) must still be able to log in.
                            val signupPasswordError =
                                if (isLogin) null else validatePasswordStrength(password)
                            val turnstileProblem = turnstileBlock(turnstileStatus, turnstileToken)
                            val normalizedMiddleInitial = middleInitial.trim().take(1).uppercase()
                            val displayName = listOf(
                                firstName.trim(),
                                normalizedMiddleInitial.takeIf { it.isNotBlank() }?.let { "${it}." } ?: "",
                                lastName.trim()
                            ).filter { it.isNotBlank() }.joinToString(" ")
                            if (trimmedEmail.isBlank() || password.isBlank()) {
                                authError = "Email and password are required."
                            } else if (!isLogin && (firstName.isBlank() || lastName.isBlank())) {
                                authError = "Please enter your full name."
                            } else if (!isLogin && displayName.length > ACCOUNT_TEXT_MAX_LENGTH) {
                                // QA #7: each part is capped, but the saved name joins them (as web does).
                                authError = "Your full name must be $ACCOUNT_TEXT_MAX_LENGTH characters or fewer."
                            } else if (!isLogin && password != confirmPassword) {
                                authError = "Passwords do not match."
                            } else if (signupPasswordError != null) {
                                authError = signupPasswordError
                            } else if (turnstileProblem != null) {
                                authError = turnstileProblem
                            } else {
                                isCheckingTurnstile = true
                                coroutineScope.launch {
                                    val allowed = captchaAllowsSignIn(webBaseUrl, submittedToken, submittedAction)
                                    // Single-use, so every attempt gets a fresh widget.
                                    turnstileToken = ""
                                    turnstileStatus = TurnstileStatus.LOADING
                                    turnstileAttempt++
                                    isCheckingTurnstile = false
                                    if (!allowed) {
                                        authError = "We could not verify you are human. Please try again."
                                    } else if (submittingLogin) {
                                        auth.signInWithEmailAndPassword(trimmedEmail, submittedPassword)
                                            .addOnSuccessListener { result ->
                                                authError = null
                                                val profile = buildProfileFromFirebase(
                                                    user = result.user,
                                                    fallbackEmail = trimmedEmail,
                                                    fallbackFirst = trimmedEmail.substringBefore("@").ifBlank { "User" },
                                                    fallbackLast = ""
                                                )
                                                handleLoginSuccess(profile, false)
                                            }
                                            .addOnFailureListener { ex ->
                                                authError = signInErrorMessage(ex, "Sign in failed.")
                                            }
                                    } else {
                                        auth.createUserWithEmailAndPassword(trimmedEmail, submittedPassword)
                                            .addOnSuccessListener { result ->
                                                authError = null
                                                result.user?.updateProfile(
                                                    UserProfileChangeRequest.Builder()
                                                        .setDisplayName(displayName)
                                                        .build()
                                                )
                                                // B92: the app never sent one before. PhilviewApp's gate shows
                                                // VerifyEmailScreen until the link is opened. Team QA 2026-10-25:
                                                // Philview's own email and page, Firebase's as the fallback.
                                                result.user?.let { created -> coroutineScope.launch { requestVerificationEmail(webBaseUrl, created) } }
                                                val createdProfile = UserProfile(
                                                    id = result.user?.uid ?: "1",
                                                    firstName = submittedFirst,
                                                    middleInitial = normalizedMiddleInitial,
                                                    lastName = submittedLast,
                                                    email = trimmedEmail,
                                                    photoUrl = result.user?.photoUrl?.toString().orEmpty()
                                                )
                                                handleLoginSuccess(createdProfile, true)
                                            }
                                            .addOnFailureListener { ex ->
                                                authError = ex.localizedMessage ?: "Sign up failed."
                                            }
                                    }
                                }
                            }
                        }
                    )

                    if (!authError.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = authError.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier
                                .testTag("auth_error")
                                .bringIntoViewRequester(errorViewport)
                                .semantics { liveRegion = LiveRegionMode.Polite }
                        )
                    }
                    if (!authNotice.isNullOrBlank()) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Text(
                            text = authNotice.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.testTag("auth_notice")
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))
                    Divider()
                    Spacer(modifier = Modifier.height(16.dp))

                    OutlineButton(
                        text = "Sign in with Google",
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !isCheckingTurnstile,
                        onClick = {
                            if (isCheckingTurnstile) return@OutlineButton
                            authError = null
                            val turnstileProblem = turnstileBlock(turnstileStatus, turnstileToken)
                            if (turnstileProblem != null) {
                                authError = turnstileProblem
                                return@OutlineButton
                            }
                            val manager = credentialManager
                            val request = googleCredentialRequest
                            if (manager == null || request == null) {
                                authError = "Google sign-in is not available on this device."
                                return@OutlineButton
                            }
                            val submittedToken = turnstileToken
                            val submittedAction = turnstileAction
                            isCheckingTurnstile = true
                            coroutineScope.launch {
                                val allowed = captchaAllowsSignIn(webBaseUrl, submittedToken, submittedAction)
                                turnstileToken = ""
                                turnstileStatus = TurnstileStatus.LOADING
                                turnstileAttempt++
                                isCheckingTurnstile = false
                                if (!allowed) {
                                    authError = "We could not verify you are human. Please try again."
                                    return@launch
                                }
                                try {
                                    val result = manager.getCredential(
                                        context = context,
                                        request = request
                                    )
                                    val credential = result.credential
                                    if (credential is CustomCredential &&
                                        credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                                    ) {
                                        val googleIdTokenCredential =
                                            GoogleIdTokenCredential.createFrom(credential.data)
                                        val idToken = googleIdTokenCredential.idToken
                                        if (idToken.isNullOrBlank()) {
                                            authError = "Google sign-in failed. Missing ID token."
                                            return@launch
                                        }
                                        val firebaseCredential = GoogleAuthProvider.getCredential(idToken, null)
                                        auth.signInWithCredential(firebaseCredential)
                                            .addOnSuccessListener { authResult ->
                                                authError = null
                                                val profile = buildProfileFromFirebase(
                                                    user = authResult.user,
                                                    fallbackEmail = email,
                                                    fallbackFirst = "User",
                                                    fallbackLast = ""
                                                )
                                                handleLoginSuccess(profile, false)
                                            }
                                            .addOnFailureListener { ex ->
                                                authError = signInErrorMessage(ex, "Google sign-in failed.")
                                            }
                                    } else {
                                        authError = "Google sign-in failed."
                                    }
                                } catch (ex: GetCredentialException) {
                                    authError = ex.localizedMessage ?: "Google sign-in failed."
                                }
                            }
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Outlined.Email,
                                contentDescription = null,
                                tint = colorScheme.primary
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                        }
                    )

                    Spacer(modifier = Modifier.height(12.dp))
                    LegalAgreementNotice(onOpenDocument = { openLegalDocumentId = it })

                    Spacer(modifier = Modifier.height(16.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (isLogin) "Don't have an account?" else "Already have an account?",
                            style = MaterialTheme.typography.bodyMedium
                        )
                        TextButton(
                            onClick = { isLogin = !isLogin },
                            enabled = !isCheckingTurnstile,
                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 0.dp),
                            modifier = Modifier
                                .defaultMinSize(minHeight = 0.dp, minWidth = 0.dp)
                                .testTag("auth_toggle_mode"), shape = RectangleShape
                        ) {
                            Text(
                                text = if (isLogin) "Sign Up" else "Sign In",
                                color = colorScheme.primary,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                }
            }
        }
    }

    openLegalDocumentId?.let { documentId ->
        Dialog(
            onDismissRequest = { openLegalDocumentId = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                LegalDocumentScreen(documentId = documentId, onBack = { openLegalDocumentId = null })
            }
        }
    }
}

private fun buildProfileFromFirebase(
    user: FirebaseUser?,
    fallbackEmail: String,
    fallbackFirst: String,
    fallbackLast: String
): UserProfile {
    val displayName = user?.displayName.orEmpty()
    val parts = displayName.trim().split("\\s+".toRegex()).filter { it.isNotBlank() }
    val first = parts.firstOrNull().orEmpty()
    val last = if (parts.size > 1) parts.last() else ""
    val middle = if (parts.size > 2) parts[1].take(1).uppercase() else ""
    val emailValue = user?.email ?: fallbackEmail
    return UserProfile(
        id = user?.uid ?: "1",
        firstName = if (first.isNotBlank()) first else fallbackFirst,
        middleInitial = middle,
        lastName = if (last.isNotBlank()) last else fallbackLast,
        email = emailValue,
        phone = user?.phoneNumber.orEmpty(),
        photoUrl = user?.photoUrl?.toString().orEmpty()
    )
}

/**
 * B94: asks the website for a password-reset email. Unauthenticated by design (the customer cannot
 * sign in), so there is no ID token. Throws when the server cannot be reached; the caller turns that
 * into [PasswordReset.UNREACHABLE_MESSAGE].
 */
private suspend fun postPasswordReset(baseUrl: String, email: String): PasswordReset.Step =
    withContext(Dispatchers.IO) {
        val connection = (URL("$baseUrl/api/password-reset").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 30000
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            connection.outputStream.use { it.write(JSONObject().put("email", email).toString().toByteArray()) }
            val status = connection.responseCode
            val errorText = if (status in 200..299) null else runCatching {
                connection.errorStream?.bufferedReader()?.use { it.readText() }
                    ?.let { JSONObject(it).optString("error") }
            }.getOrNull()
            PasswordReset.stepFor(status, errorText)
        } finally {
            connection.disconnect()
        }
    }

/** Firebase's own reset email (the 503 fallback). Resumes on completion whatever the outcome. */
private suspend fun sendFirebasePasswordReset(auth: FirebaseAuth, email: String) =
    suspendCancellableCoroutine<Unit> { continuation ->
        auth.sendPasswordResetEmail(email).addOnCompleteListener {
            if (continuation.isActive) continuation.resume(Unit)
        }
    }
