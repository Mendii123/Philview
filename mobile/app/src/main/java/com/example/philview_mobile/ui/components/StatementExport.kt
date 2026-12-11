package com.example.philview_mobile.ui.components

import androidx.compose.ui.graphics.RectangleShape

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FileDownload
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.example.philview_mobile.R
import com.example.philview_mobile.data.FirebaseProvider
import com.example.philview_mobile.util.COMPANY_EMAIL
import com.example.philview_mobile.util.COMPANY_NAME
import com.example.philview_mobile.util.COMPANY_OFFICES
import com.example.philview_mobile.util.Statement
import com.example.philview_mobile.util.exportStamp
import com.example.philview_mobile.util.statementHtml
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.auth.EmailAuthProvider
import com.google.firebase.auth.GoogleAuthProvider
import kotlinx.coroutines.launch
import com.google.android.gms.tasks.Task
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import java.time.Instant

/**
 * "Export PDF" for the account statement (web `ExportStatementButton.tsx`, respondent feedback
 * 2026-10-27 item 19): confirm it's you first (password, or Google for a Google-only account, as
 * web's `ReauthDialog`), then Android's print dialog, whose "Save as PDF" makes the file. The page
 * is watermarked with who exported it and when.
 */
@Composable
fun ExportStatementButton(buildStatement: () -> Statement, exportedBy: String) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var asking by remember { mutableStateOf(false) }
    var password by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val user = FirebaseProvider.auth.currentUser
    val usesPassword = user?.providerData?.any { it.providerId == EmailAuthProvider.PROVIDER_ID } == true

    IconButton(onClick = { password = ""; error = null; asking = true }) {
        Icon(Icons.Outlined.FileDownload, contentDescription = "Export statement as PDF", tint = LocalContentColor.current)
    }
    if (!asking) return

    fun confirmed() {
        asking = false
        printStatement(context, buildStatement(), exportStamp(exportedBy, Instant.now()))
    }

    AlertDialog(
        onDismissRequest = { if (!busy) asking = false },
        title = { Text("Confirm it's you") },
        text = {
            Column {
                Text(
                    "Statements carry account figures, so confirm it's you before exporting. The PDF is marked with your name and the time.",
                    style = MaterialTheme.typography.bodyMedium
                )
                if (usesPassword) {
                    PasswordField(
                        value = password,
                        onValueChange = { password = it },
                        label = "Password",
                        isError = error != null,
                        supportingText = error?.let { { Text(it) } },
                        modifier = Modifier.fillMaxWidth()
                    )
                } else if (error != null) {
                    Text(error!!, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = !busy && (!usesPassword || password.isNotEmpty()) && user != null,
                onClick = {
                    val current = user ?: return@TextButton
                    busy = true
                    error = null
                    scope.launch {
                        val ok = runCatching {
                            if (usesPassword) {
                                current.reauthenticate(EmailAuthProvider.getCredential(current.email.orEmpty(), password)).awaitDone()
                            } else {
                                val idToken = googleIdToken(context) ?: error("Google did not confirm the account.")
                                current.reauthenticate(GoogleAuthProvider.getCredential(idToken, null)).awaitDone()
                            }
                        }
                        busy = false
                        ok.onSuccess { confirmed() }
                            .onFailure { error = if (usesPassword) "That password is not right." else "Could not confirm with Google. Please try again." }
                    }
                }, shape = RectangleShape
            ) { Text(if (usesPassword) "Confirm" else "Confirm with Google") }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = { asking = false }, shape = RectangleShape) { Text("Cancel") } }
    )
}

private suspend fun Task<Void>.awaitDone(): Unit = suspendCancellableCoroutine { continuation ->
    addOnCompleteListener { task ->
        if (!continuation.isActive) return@addOnCompleteListener
        if (task.isSuccessful) continuation.resume(Unit) else continuation.resumeWithException(task.exception ?: IllegalStateException("Re-authentication failed"))
    }
}

private suspend fun googleIdToken(context: Context): String? {
    val option = GetGoogleIdOption.Builder()
        .setFilterByAuthorizedAccounts(true)
        .setServerClientId(context.getString(R.string.default_web_client_id))
        .setAutoSelectEnabled(false)
        .build()
    val result = CredentialManager.create(context).getCredential(context, GetCredentialRequest.Builder().addCredentialOption(option).build())
    val credential = result.credential
    if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) return null
    return GoogleIdTokenCredential.createFrom(credential.data).idToken.ifBlank { null }
}

// The WebView must outlive the print job's layout pass, so the last one is held here.
private var printingView: WebView? = null

private fun printStatement(context: Context, statement: Statement, stamp: String) {
    val lines = COMPANY_OFFICES.firstOrNull()?.let { listOf("${it.label}: ${it.addressLines.joinToString(", ")}") }.orEmpty() + "Email: $COMPANY_EMAIL"
    val html = statementHtml(statement, stamp, COMPANY_NAME, lines)
    val webView = WebView(context)
    printingView = webView
    webView.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            val printManager = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
            val name = "PHILVIEW statement"
            printManager.print(name, view.createPrintDocumentAdapter(name), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
        }
    }
    webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
}
