package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.R
import com.example.philview_mobile.util.requestVerificationEmail
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.theme.PhilviewBlue

/**
 * B92: the gate a new customer sees until they open the link in their verification email. Mirrors
 * the website's "Check your email" screen: I've verified / resend / sign out. Shown by
 * `PhilviewApp` whenever `EmailVerification.requires(...)` holds, on sign-up, sign-in and cold start.
 */
@Composable
fun VerifyEmailScreen(
    profile: UserProfile,
    onVerified: (UserProfile) -> Unit,
    onSignOut: () -> Unit
) {
    val auth = FirebaseProvider.auth
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val baseUrl = remember(context) { context.getString(R.string.philview_web_base_url).trim().trimEnd('/') }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = "Verify your email",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onBackground
            )
            Spacer(modifier = Modifier.height(12.dp))
            Text(
                text = "We sent a verification link to ${profile.email}. Open it, then come back here.",
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            message?.let {
                Spacer(modifier = Modifier.height(12.dp))
                Text(
                    text = it,
                    style = MaterialTheme.typography.bodySmall,
                    textAlign = TextAlign.Center,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Spacer(modifier = Modifier.height(24.dp))
            Button(
                onClick = {
                    val user = auth.currentUser ?: return@Button onSignOut()
                    busy = true
                    message = null
                    user.reload().addOnCompleteListener {
                        busy = false
                        if (auth.currentUser?.isEmailVerified == true) {
                            onVerified(profile)
                        } else {
                            message = "Not verified yet. Open the link in the email, then try again."
                        }
                    }
                },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                colors = ButtonDefaults.buttonColors(containerColor = PhilviewBlue), shape = RectangleShape
            ) {
                Text(if (busy) "Checking..." else "I've verified my email")
            }
            Spacer(modifier = Modifier.height(8.dp))
            TextButton(
                onClick = {
                    val user = auth.currentUser ?: return@TextButton onSignOut()
                    busy = true
                    // Team QA 2026-10-25: Philview's own email and page (util/VerificationEmail.kt).
                    scope.launch {
                        val sent = requestVerificationEmail(baseUrl, user)
                        busy = false
                        message = if (sent) {
                            "A new link is on its way to ${profile.email}."
                        } else {
                            "Could not send the email. Please try again in a few minutes."
                        }
                    }
                },
                enabled = !busy,
                modifier = Modifier.heightIn(min = 48.dp), shape = RectangleShape
            ) {
                Text("Didn't get the email? Resend")
            }
            TextButton(onClick = onSignOut, modifier = Modifier.heightIn(min = 48.dp), shape = RectangleShape) {
                Text("Use a different account (sign out)")
            }
        }
    }
}
