package com.example.philview_mobile.ui.screens

import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.example.philview_mobile.util.readExifOrientation
import com.example.philview_mobile.util.uprightBitmap
import android.net.Uri
import android.os.Build
import android.util.Log
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Chair
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.HelpOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.QuestionAnswer
import androidx.compose.material.icons.outlined.Replay
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.util.typePersonName
import com.example.philview_mobile.util.PROFILE_PHOTO_JPEG_QUALITY
import com.example.philview_mobile.util.PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE
import com.example.philview_mobile.util.profilePhotoTargetSize
import com.example.philview_mobile.util.validateProfilePhotoSize
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.OutlineButton
import com.example.philview_mobile.ui.components.PasswordField
import com.example.philview_mobile.ui.components.PasswordRequirements
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.PhilviewLogo
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.navigation.AppRoute
import com.example.philview_mobile.util.ACCOUNT_TEXT_MAX_LENGTH
import com.example.philview_mobile.util.LegalDocumentIds
import com.example.philview_mobile.util.appVersionLabel
import com.example.philview_mobile.util.capAccountText
import com.example.philview_mobile.util.capMiddleInitial
import com.example.philview_mobile.util.phoneNumberProblem
import com.example.philview_mobile.util.typePhoneNumber
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import com.example.philview_mobile.util.initials
import com.example.philview_mobile.util.validatePasswordChange
import com.google.firebase.auth.EmailAuthProvider
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException
import com.google.firebase.auth.UserProfileChangeRequest
import com.google.firebase.storage.StorageMetadata
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role

/**
 * Third `Philview*` log tag, after `PhilviewAr` and `PhilviewEditor`, and added for the
 * same reason both of those were: a failure that was invisible in the field (B51).
 *
 * `adb logcat -s PhilviewProfile`
 */
private const val PROFILE_LOG_TAG = "PhilviewProfile"

@Composable
fun ProfileScreen(
    user: UserProfile,
    onBack: () -> Unit,
    onNavigate: (String) -> Unit,
    onLogout: () -> Unit,
    isDarkMode: Boolean,
    onToggleDarkMode: (Boolean) -> Unit,
    onProfileUpdated: (UserProfile) -> Unit,
    // QA #1: replays the customer tutorial. Null hides the row -- `PhilviewApp` passes it for
    // customer accounts only, since the tour describes the customer app.
    onReplayTutorial: (() -> Unit)? = null
) {
    val colorScheme = MaterialTheme.colorScheme
    val context = LocalContext.current
    // QA #17: the installed build's real version for the footer (util/AppVersion.kt), read once.
    val installedVersionName = remember(context) { readInstalledVersionName(context) }
    // Team QA 2026-10-25: a profile or password change leaves a notice in the customer's own bell.
    val noticeScope = rememberCoroutineScope()
    val noticeBaseUrl = remember(context) { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    // B46: dialogs and edited profile fields survive activity recreation (rotation, and process
    // death while backgrounded). The keyed form keeps `user.id` as the reset input, so switching
    // account still re-seeds the fields.
    var showEditDialog by rememberSaveable { mutableStateOf(false) }
    var showLogoutDialog by rememberSaveable { mutableStateOf(false) }
    var firstName by rememberSaveable(user.id) { mutableStateOf(user.firstName) }
    var middleInitial by rememberSaveable(user.id) { mutableStateOf(user.middleInitial) }
    var lastName by rememberSaveable(user.id) { mutableStateOf(user.lastName) }
    var email by rememberSaveable(user.id) { mutableStateOf(user.email) }
    var phone by rememberSaveable(user.id) { mutableStateOf(user.phone) }
    var saveError by rememberSaveable { mutableStateOf<String?>(null) }
    var photoError by rememberSaveable { mutableStateOf<String?>(null) }
    // In-flight guards stay unsaved — restoring `true` would leave the control disabled with no
    // surviving callback to clear it.
    var isUploadingPhoto by remember { mutableStateOf(false) }
    var isSavingProfile by remember { mutableStateOf(false) }
    var showPasswordDialog by rememberSaveable { mutableStateOf(false) }
    // The three password fields are deliberately NOT saveable, unlike every other field here.
    // `rememberSaveable` round-trips through the saved-instance-state Bundle, which the system
    // may write to disk and include in diagnostics — plaintext credentials should not go there.
    // The cost is that a rotation mid-change empties the form; re-typing a password is a far
    // better outcome than persisting it. The dialog itself still reopens, just blank.
    var currentPassword by remember { mutableStateOf("") }
    var newPassword by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var passwordError by rememberSaveable { mutableStateOf<String?>(null) }
    var isChangingPassword by remember { mutableStateOf(false) }
    val displayName = listOf(
        user.firstName,
        user.middleInitial.trim().takeIf { it.isNotBlank() }?.let { "${it.uppercase()}." } ?: "",
        user.lastName
    ).filter { it.isNotBlank() }.joinToString(" ")
    val authUser = FirebaseProvider.auth.currentUser
    // Sign-in also runs through Google Credential Manager on AuthScreen, and a Google-only
    // account has no PhilView password to change — reauthenticate would just fail. Only offer
    // the row when the account actually carries an email/password credential.
    val hasPasswordSignIn = authUser?.providerData?.any {
        it.providerId == EmailAuthProvider.PROVIDER_ID
    } == true
    val authPhotoUrl = authUser?.photoUrl?.toString().orEmpty()
    val initialProfilePhotoUrl = remember(user.id, user.photoUrl, authPhotoUrl) {
        user.photoUrl.ifBlank { authPhotoUrl }
    }
    var profilePhotoUrl by remember(user.id, initialProfilePhotoUrl) {
        mutableStateOf(initialProfilePhotoUrl)
    }
    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val storageUserId = authUser?.uid?.takeIf { it.isNotBlank() } ?: user.id
        if (storageUserId.isBlank()) {
            photoError = "Unable to identify the signed-in user for photo upload."
            return@rememberLauncherForActivityResult
        }
        // Size is checked against the DECLARED length first, before anything is decoded: decoding
        // is where an enormous file costs real memory, so rejecting on the cheap number is the
        // right order.
        val declaredSize = readContentLength(context, uri)
        val sizeError = declaredSize?.let { validateProfilePhotoSize(it) }
        if (sizeError != null) {
            photoError = sizeError
            return@rememberLauncherForActivityResult
        }

        // Then DECODE and RE-ENCODE rather than checking a MIME type and uploading the original.
        //
        // The picker is launched with "image/*", but that is a filter hint shown to the file
        // browser, not enforcement -- and the object was named `.jpg` regardless of what the bytes
        // actually were. Re-encoding makes the claim true by construction: a file that is not an
        // image cannot be decoded, so it cannot reach Storage, and what we upload really is the
        // JPEG the name and content type say it is. Same move as deleting a capability rather than
        // disabling it.
        //
        // It also matters for the SERVER rule: `storage.rules` now requires the content type to
        // match `image/.*`, and `putFile(uri)` only ever GUESSED that from the resolver. Setting it
        // explicitly is what stops a correct upload being rejected for unknowable reasons.
        val jpegBytes = readAsScaledJpeg(context, uri)
        if (jpegBytes == null) {
            photoError = PROFILE_PHOTO_NOT_AN_IMAGE_MESSAGE
            return@rememberLauncherForActivityResult
        }

        isUploadingPhoto = true
        photoError = null
        val photoRef = FirebaseProvider.storage.reference
            .child("users/$storageUserId/profile_${System.currentTimeMillis()}.jpg")
        photoRef.putBytes(
            jpegBytes,
            StorageMetadata.Builder().setContentType("image/jpeg").build()
        )
            .continueWithTask { task ->
                if (!task.isSuccessful) {
                    throw task.exception ?: IllegalStateException("Photo upload failed.")
                }
                photoRef.downloadUrl
            }
            .addOnSuccessListener { downloadUri ->
                val url = downloadUri.toString()
                photoError = null
                profilePhotoUrl = url
                val updatedUser = user.copy(photoUrl = url)
                FirestoreRepository.updateUserProfile(updatedUser) { success, ex ->
                    if (!success) {
                        photoError = ex?.localizedMessage ?: "Failed to update profile photo."
                    } else {
                        onProfileUpdated(updatedUser)
                    }
                    isUploadingPhoto = false
                }
                // Mirror the photo into the Firebase Auth profile. Firestore is the
                // source of truth and its write is already in flight above, so this is
                // a secondary copy: DashboardScreen and this screen read it only as a
                // fallback (`user.photoUrl.ifBlank { authPhotoUrl }`).
                //
                // The failure is logged, not surfaced, and that is deliberate (B51).
                // The save itself succeeded, the user cannot act on this, and turning a
                // successful save into an error banner would be actively misleading.
                // What a silent failure costs is a stale avatar whenever the Firestore
                // field is blank — worth diagnosing, not worth alarming anyone.
                authUser?.updateProfile(
                    UserProfileChangeRequest.Builder()
                        .setPhotoUri(Uri.parse(url))
                        .build()
                )?.addOnFailureListener { ex ->
                    Log.w(
                        PROFILE_LOG_TAG,
                        "auth photo mirror failed - Firestore write stands, Auth photoUrl is now stale",
                        ex
                    )
                }
            }
            .addOnFailureListener { ex ->
                isUploadingPhoto = false
                val rawMessage = ex.localizedMessage.orEmpty()
                photoError = if (rawMessage.contains("does not have permission", ignoreCase = true)) {
                    "Profile photo uploads are blocked by Firebase Storage rules right now."
                } else {
                    rawMessage.ifBlank { "Failed to upload profile photo." }
                }
            }
    }

    Column {
        // Profile is a detail screen reached from the Dashboard avatar, not a
        // tab, so it carries its own back arrow like every other detail screen.
        // It used to rely on the bottom nav bar as its only way out, which was
        // left over from when Menu was the fifth tab.
        PhilviewTopBar(title = "Profile & Settings", onBack = onBack)
        Column(
            modifier = Modifier
                .padding(24.dp)
                .verticalScroll(rememberScrollState())
        ) {
            PhilviewCard {
                Column(modifier = Modifier.padding(16.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .size(72.dp)
                                .border(2.dp, colorScheme.primary, RectangleShape)
                                .clip(RectangleShape)
                                .background(colorScheme.primary, RectangleShape)
                                .clickable(enabled = !isUploadingPhoto) {
                                    photoPicker.launch("image/*")
                                }
                                .clearAndSetSemantics {
                                    contentDescription = "Change profile photo"
                                },
                            contentAlignment = Alignment.Center
                        ) {
                            if (profilePhotoUrl.isNotBlank()) {
                                AsyncImage(
                                    model = profilePhotoUrl,
                                    contentDescription = "Profile Photo",
                                    modifier = Modifier
                                        .matchParentSize(),
                                    contentScale = ContentScale.Crop
                                )
                            } else {
                                Text(
                                    text = initials(user.firstName, user.lastName),
                                    color = colorScheme.onPrimary,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        Column {
                            Text(text = displayName, color = colorScheme.onSurface)
                            Text(text = user.email, color = colorScheme.onSurfaceVariant)
                            if (user.phone.isNotBlank()) {
                                Text(text = user.phone, color = colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    TextButton(
                        onClick = { photoPicker.launch("image/*") },
                        enabled = !isUploadingPhoto, shape = RectangleShape
                    ) {
                        Text(
                            text = if (profilePhotoUrl.isBlank()) "Add Profile Photo" else "Change Profile Photo",
                            color = colorScheme.primary
                        )
                    }
                    if (isUploadingPhoto) {
                        Text(
                            text = "Uploading photo...",
                            style = MaterialTheme.typography.labelSmall,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                    if (!photoError.isNullOrBlank()) {
                        Text(
                            text = photoError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(20.dp))
            MenuSection(
                title = "Account",
                items = listOfNotNull(
                    MenuItem("Edit Profile", Icons.Outlined.Edit) {
                        saveError = null
                        showEditDialog = true
                    },
                    MenuItem("Notifications", Icons.Outlined.Notifications) { onNavigate("notifications") },
                    if (hasPasswordSignIn) {
                        MenuItem("Change Password", Icons.Outlined.Lock) {
                            currentPassword = ""
                            newPassword = ""
                            confirmPassword = ""
                            passwordError = null
                            showPasswordDialog = true
                        }
                    } else {
                        null
                    }
                )
            )
            // My Inquiries / My Documents / My Interior Requests used to sit
            // here under "Support". They are the customer's own records rather
            // than support material, and burying them in settings is why they
            // were undiscoverable — they now live in the Activity tab. FAQ
            // stays, because it genuinely is support.
            MenuSection(
                title = "Support",
                items = listOfNotNull(
                    MenuItem("FAQ", Icons.Outlined.HelpOutline) { onNavigate("faq") },
                    onReplayTutorial?.let { replay ->
                        MenuItem("Replay tutorial", Icons.Outlined.Replay) { replay() }
                    },
                    MenuItem("Terms and Conditions", Icons.Outlined.Description) {
                        onNavigate(AppRoute.Legal.createRoute(LegalDocumentIds.TERMS))
                    },
                    MenuItem("Privacy Policy", Icons.Outlined.PrivacyTip) {
                        onNavigate(AppRoute.Legal.createRoute(LegalDocumentIds.PRIVACY))
                    }
                )
            )
            Text(text = "Appearance", style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
            Spacer(modifier = Modifier.height(8.dp))
            PhilviewCard {
                // Plan 2026-09-27 (M3): the ROW is the toggle, so TalkBack reads "Dark Mode, switch,
                // off" and the whole row is the target. The Switch used to carry the click alone,
                // with no name -- the emulator audit's one unnamed control ("Switch, off").
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .toggleable(
                            value = isDarkMode,
                            role = Role.Switch,
                            onValueChange = { onToggleDarkMode(it) }
                        )
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(imageVector = Icons.Outlined.DarkMode, contentDescription = null, tint = colorScheme.onSurfaceVariant)
                    Spacer(modifier = Modifier.width(12.dp))
                    Text(text = "Dark Mode", color = colorScheme.onSurface, modifier = Modifier.weight(1f))
                    // The row above owns the switch role and state; this is its square indicator.
                    Box(
                        modifier = Modifier.width(52.dp).height(32.dp)
                            .background(if (isDarkMode) colorScheme.primary else colorScheme.surfaceVariant)
                            .border(2.dp, if (isDarkMode) colorScheme.primary else colorScheme.outline)
                            .padding(4.dp),
                        contentAlignment = if (isDarkMode) Alignment.CenterEnd else Alignment.CenterStart
                    ) {
                        Box(Modifier.size(24.dp).background(
                            if (isDarkMode) colorScheme.onPrimary else colorScheme.onSurfaceVariant))
                    }
                }
            }
            Spacer(modifier = Modifier.height(16.dp))

            Spacer(modifier = Modifier.height(12.dp))
            // QA #17: fillMaxWidth so the block centres on the screen. Without it the Column wrapped
            // to its widest child and sat at the left edge, centred only relative to itself.
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                PhilviewLogo(
                    onBackground = colorScheme.background,
                    modifier = Modifier.height(40.dp)
                )
                Text(
                    text = "Philview Mobile App",
                    color = colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center
                )
                appVersionLabel(installedVersionName)?.let { versionLabel ->
                    Text(
                        text = versionLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = colorScheme.onSurfaceVariant,
                        textAlign = TextAlign.Center
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
            OutlineButton(
                text = "Logout",
                modifier = Modifier.fillMaxWidth(),
                onClick = { showLogoutDialog = true },
                leadingIcon = {
                    Icon(imageVector = Icons.Outlined.Logout, contentDescription = null, tint = colorScheme.error)
                    Spacer(modifier = Modifier.width(6.dp))
                },
                contentColor = colorScheme.error
            )
        }
    }

    if (showPasswordDialog) {
        AlertDialog(
            onDismissRequest = { if (!isChangingPassword) showPasswordDialog = false },
            title = { Text(text = "Change Password") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (!passwordError.isNullOrBlank()) {
                        Text(
                            text = passwordError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                    PasswordField(
                        value = currentPassword,
                        onValueChange = { currentPassword = it },
                        label = "Current Password",
                        modifier = Modifier.fillMaxWidth()
                    )
                    PasswordField(
                        value = newPassword,
                        onValueChange = { newPassword = it },
                        label = "New Password",
                        modifier = Modifier.fillMaxWidth()
                    )
                    PasswordField(
                        value = confirmPassword,
                        onValueChange = { confirmPassword = it },
                        label = "Confirm New Password",
                        modifier = Modifier.fillMaxWidth()
                    )
                    PasswordRequirements(password = newPassword)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        passwordError = null
                        val validationError = validatePasswordChange(newPassword, confirmPassword)
                        if (validationError != null) {
                            passwordError = validationError
                            return@TextButton
                        }
                        val firebaseUser = FirebaseProvider.auth.currentUser
                        val signInEmail = firebaseUser?.email
                        if (firebaseUser == null || signInEmail.isNullOrBlank()) {
                            passwordError = "Session expired. Please sign in again."
                            return@TextButton
                        }
                        if (currentPassword.isBlank()) {
                            passwordError = "Please enter your current password to confirm."
                            return@TextButton
                        }
                        isChangingPassword = true
                        val credential = EmailAuthProvider.getCredential(signInEmail, currentPassword)
                        firebaseUser.reauthenticate(credential)
                            .addOnSuccessListener {
                                firebaseUser.updatePassword(newPassword)
                                    .addOnSuccessListener {
                                        isChangingPassword = false
                                        currentPassword = ""
                                        newPassword = ""
                                        confirmPassword = ""
                                        showPasswordDialog = false
                                        Toast.makeText(
                                            context,
                                            "Password changed successfully.",
                                            Toast.LENGTH_SHORT
                                        ).show()
                                        noticeScope.launch {
                                            notifySelfOfAccountChange(
                                                noticeBaseUrl,
                                                user.id,
                                                "Your password was changed. If you did not do this, reset your password and contact us."
                                            )
                                        }
                                    }
                                    .addOnFailureListener { ex ->
                                        isChangingPassword = false
                                        passwordError = if (ex is FirebaseAuthWeakPasswordException) {
                                            "Password too weak. Use at least 8 characters with upper, lower, and a number."
                                        } else {
                                            ex.localizedMessage ?: "Unable to change password."
                                        }
                                    }
                            }
                            .addOnFailureListener { ex ->
                                isChangingPassword = false
                                passwordError = if (ex is FirebaseAuthInvalidCredentialsException) {
                                    "Incorrect current password. Please try again."
                                } else {
                                    ex.localizedMessage ?: "Unable to verify your current password."
                                }
                            }
                    },
                    enabled = !isChangingPassword, shape = RectangleShape
                ) {
                    Text(
                        text = if (isChangingPassword) "Changing..." else "Change Password",
                        color = colorScheme.primary
                    )
                }
            },
            dismissButton = {
                TextButton(
                    onClick = { showPasswordDialog = false },
                    enabled = !isChangingPassword, shape = RectangleShape
                ) {
                    Text(text = "Cancel", color = colorScheme.onSurfaceVariant)
                }
            }
        )
    }

    if (showEditDialog) {
        AlertDialog(
            // Q35's shape, third instance. Save is guarded (`enabled = !isSavingProfile`, label
            // flips to "Saving...") but both *dismiss* routes were open mid-write, so the back
            // gesture or a scrim tap closed the dialog while `updateUserProfile` was still in
            // flight. Two consequences, and the second is the one that bites: the customer believes
            // they cancelled an edit that in fact lands, and `saveError` is set from the callback
            // into a dialog that no longer exists -- so a *failed* save is shown to nobody.
            // The Change Password dialog directly above already got this right; this one didn't.
            onDismissRequest = { if (!isSavingProfile) showEditDialog = false },
            title = { Text(text = "Edit Profile") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (!saveError.isNullOrBlank()) {
                        Text(
                            text = saveError.orEmpty(),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        // QA #7: the account cap (util/AccountFieldLimits.kt), same as sign-up and web.
                        OutlinedTextField(
                            value = firstName,
                            onValueChange = { firstName = capAccountText(firstName, typePersonName(it)) },
                            label = { Text("First Name") },
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedTextField(
                            value = middleInitial,
                            onValueChange = { middleInitial = capMiddleInitial(it) },
                            label = { Text("M.I.") },
                            modifier = Modifier.weight(0.4f)
                        )
                    }
                    OutlinedTextField(
                        value = lastName,
                        onValueChange = { lastName = capAccountText(lastName, typePersonName(it)) },
                        label = { Text("Last Name") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = capAccountText(email, it) },
                        label = { Text("Email") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = phone,
                        // Team QA 2026-10-25: digits only, at most 11 (web phoneNumber.ts).
                        onValueChange = { phone = typePhoneNumber(it) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        label = { Text("Phone (Optional)") },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        saveError = null
                        val trimmedFirst = firstName.trim()
                        val trimmedLast = lastName.trim()
                        val trimmedEmail = email.trim()
                        val trimmedPhone = phone.trim()
                        val normalizedMiddle = middleInitial.trim().take(1).uppercase()
                        if (trimmedFirst.isBlank() || trimmedLast.isBlank()) {
                            saveError = "First and last name are required."
                            return@TextButton
                        }
                        if (trimmedEmail.isBlank()) {
                            saveError = "Email is required."
                            return@TextButton
                        }
                        val displayNameUpdate = listOf(
                            trimmedFirst,
                            normalizedMiddle.takeIf { it.isNotBlank() }?.let { "${it}." } ?: "",
                            trimmedLast
                        ).filter { it.isNotBlank() }.joinToString(" ")
                        // QA #7, as web's profile does: only a CHANGED name is held to the cap, so a
                        // longer name saved before the cap existed cannot block a phone-number edit.
                        if (displayNameUpdate != displayName && displayNameUpdate.length > ACCOUNT_TEXT_MAX_LENGTH) {
                            saveError = "Your full name must be $ACCOUNT_TEXT_MAX_LENGTH characters or fewer."
                            return@TextButton
                        }
                        if (trimmedPhone != user.phone) {
                            phoneNumberProblem(trimmedPhone)?.let {
                                saveError = it
                                return@TextButton
                            }
                        }
                        isSavingProfile = true
                        fun persistProfile(resolvedEmail: String, closeOnSuccess: Boolean) {
                            val updatedUser = user.copy(
                                firstName = trimmedFirst,
                                middleInitial = normalizedMiddle,
                                lastName = trimmedLast,
                                email = resolvedEmail,
                                phone = trimmedPhone,
                                photoUrl = profilePhotoUrl
                            )
                            FirestoreRepository.updateUserProfile(updatedUser) { success, ex ->
                                isSavingProfile = false
                                if (!success) {
                                    saveError = ex?.localizedMessage ?: "Failed to save profile."
                                    return@updateUserProfile
                                }
                                // Same mirror, same reasoning as the photo path above (B51).
                                // Note the ordering constraint that makes surfacing this
                                // impossible anyway: the dialog closes two lines below, so a
                                // `saveError` set from this async callback would land after
                                // the only UI that displays it is gone. `PhilviewApp` reads
                                // `firebaseUser.displayName` as a fallback name, so a silent
                                // failure here can outlive the session.
                                authUser?.updateProfile(
                                    UserProfileChangeRequest.Builder()
                                        .setDisplayName(displayNameUpdate)
                                        .apply {
                                            if (profilePhotoUrl.isNotBlank()) {
                                                setPhotoUri(Uri.parse(profilePhotoUrl))
                                            }
                                        }
                                        .build()
                                )?.addOnFailureListener { ex ->
                                    Log.w(
                                        PROFILE_LOG_TAG,
                                        "auth profile mirror failed - Firestore write stands, Auth displayName/photoUrl are now stale",
                                        ex
                                    )
                                }
                                onProfileUpdated(updatedUser)
                                noticeScope.launch {
                                    notifySelfOfAccountChange(
                                        noticeBaseUrl,
                                        user.id,
                                        "Your profile details were changed. If you did not do this, change your password and contact us."
                                    )
                                }
                                if (closeOnSuccess) {
                                    showEditDialog = false
                                }
                            }
                        }
                        if (authUser != null && trimmedEmail != user.email) {
                            authUser.updateEmail(trimmedEmail)
                                .addOnSuccessListener {
                                    persistProfile(trimmedEmail, closeOnSuccess = true)
                                }
                                .addOnFailureListener { ex ->
                                    saveError = ex.localizedMessage ?: "Unable to update login email."
                                    email = user.email
                                    persistProfile(user.email, closeOnSuccess = false)
                                }
                        } else {
                            persistProfile(user.email, closeOnSuccess = true)
                        }
                    },
                    enabled = !isSavingProfile, shape = RectangleShape
                ) {
                    Text(text = if (isSavingProfile) "Saving..." else "Save", color = colorScheme.primary)
                }
            },
            dismissButton = {
                // Matches the Change Password dialog's Cancel, which is already guarded.
                TextButton(enabled = !isSavingProfile, onClick = { showEditDialog = false }, shape = RectangleShape) {
                    Text(text = "Cancel")
                }
            }
        )
    }

    if (showLogoutDialog) {
        AlertDialog(
            onDismissRequest = { showLogoutDialog = false },
            title = { Text(text = "Logout") },
            text = { Text(text = "Are you sure you want to logout?") },
            confirmButton = {
                TextButton(
                    onClick = {
                        showLogoutDialog = false
                        onLogout()
                    }, shape = RectangleShape
                ) {
                    Text(text = "Logout", color = colorScheme.primary)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogoutDialog = false }, shape = RectangleShape) {
                    Text(text = "Cancel")
                }
            }
        )
    }
}

// `enabled` and its "Coming soon" badge were removed: no disabled item has
// existed since Q17 cleared the last dead affordances and C29 shipped the real
// password change, so the branch was unreachable. A disabled menu row is also
// exactly what Q17 was about -- if a future entry is not ready, leave it out
// rather than showing a customer something they cannot use.
private data class MenuItem(
    val label: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val action: () -> Unit
)

@Composable
private fun MenuSection(title: String, items: List<MenuItem>) {
    val colorScheme = MaterialTheme.colorScheme
    Text(text = title, style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
    Spacer(modifier = Modifier.height(8.dp))
    PhilviewCard {
        Column {
            items.forEachIndexed { index, item ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { item.action() }
                        .padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = item.icon,
                        contentDescription = null,
                        tint = colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.width(12.dp))
                    Text(
                        text = item.label,
                        color = colorScheme.onSurface,
                        modifier = Modifier.weight(1f)
                    )
                }
                if (index < items.size - 1) {
                    HorizontalDivider(color = colorScheme.outlineVariant)
                }
            }
        }
    }
    Spacer(modifier = Modifier.height(16.dp))
}

/**
 * The declared length of the picked content, or `null` when the provider will not say.
 *
 * A `null` is NOT treated as a failure by the caller: some providers genuinely report no size, and
 * refusing an upload because a content provider was uninformative would block real photos. The
 * decode that follows is bounded anyway, and `storage.rules` enforces the real cap server-side --
 * this is the cheap early gate, not the control.
 */
private fun readContentLength(context: Context, uri: Uri): Long? = runCatching {
    context.contentResolver.openFileDescriptor(uri, "r")?.use { descriptor ->
        descriptor.statSize.takeIf { it >= 0 }
    }
}.getOrNull()

/**
 * The installed package's `versionName` (QA #17), or `null` if it cannot be read -- the footer then
 * leaves the version line out rather than guessing. Read from `PackageManager` so no Gradle
 * `buildConfig` switch is needed; it is whatever `app/build.gradle.kts` stamped on this APK.
 */
private fun readInstalledVersionName(context: Context): String? = runCatching {
    val packageManager = context.packageManager
    val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
    } else {
        @Suppress("DEPRECATION")
        packageManager.getPackageInfo(context.packageName, 0)
    }
    info.versionName
}.getOrNull()

/**
 * Decodes [uri] as an image and re-encodes it as a bounded JPEG, or returns `null` if it is not an
 * image at all.
 *
 * Decoding happens in two passes on purpose. The first uses `inJustDecodeBounds` to read the
 * dimensions WITHOUT allocating the pixels, so `inSampleSize` can be chosen before a 50-megapixel
 * photo is ever held in memory; loading first and shrinking afterwards is the version that runs out
 * of heap on the phones this app targets.
 */
private fun readAsScaledJpeg(context: Context, uri: Uri): ByteArray? = runCatching {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

    val (targetWidth, targetHeight) = profilePhotoTargetSize(bounds.outWidth, bounds.outHeight)
    var sampleSize = 1
    while (bounds.outWidth / (sampleSize * 2) >= targetWidth && bounds.outHeight / (sampleSize * 2) >= targetHeight) {
        sampleSize *= 2
    }

    val decodeOptions = BitmapFactory.Options().apply { inSampleSize = sampleSize }
    val decoded = context.contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, decodeOptions)
    } ?: return null

    val scaled = if (decoded.width != targetWidth || decoded.height != targetHeight) {
        Bitmap.createScaledBitmap(decoded, targetWidth, targetHeight, true)
    } else {
        decoded
    }
    if (scaled !== decoded) decoded.recycle()
    // The JPEG below carries no EXIF, so a portrait selfie is turned upright first or it saves sideways.
    val orientation = context.contentResolver.openInputStream(uri)?.use { readExifOrientation(it) } ?: 1
    val upright = uprightBitmap(scaled, orientation)

    try {
        java.io.ByteArrayOutputStream().use { output ->
            if (!upright.compress(Bitmap.CompressFormat.JPEG, PROFILE_PHOTO_JPEG_QUALITY, output)) {
                return null
            }
            output.toByteArray()
        }
    } finally {
        upright.recycle()
    }
}.getOrNull()
