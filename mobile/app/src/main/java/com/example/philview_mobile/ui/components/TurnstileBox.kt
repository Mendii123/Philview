package com.example.philview_mobile.ui.components

import android.annotation.SuppressLint
import android.graphics.Color
import android.net.Uri
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.example.philview_mobile.util.TurnstileStatus

private const val CHALLENGE_HOST = "challenges.cloudflare.com"

/**
 * Cloudflare Turnstile on sign-in. It cannot run natively, so this shows the website's
 * `turnstile-mobile.html` in a WebView, which hands its token over through `PhilviewTurnstile`.
 * Tokens are single-use: key this composable on the attempt to get a fresh one.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun TurnstileBox(
    baseUrl: String,
    action: String,
    onToken: (String) -> Unit,
    onStatus: (TurnstileStatus) -> Unit,
    modifier: Modifier = Modifier,
) {
    val currentOnToken by rememberUpdatedState(onToken)
    val currentOnStatus by rememberUpdatedState(onStatus)
    val siteHost = remember(baseUrl) { Uri.parse(baseUrl).host }
    AndroidView(
        modifier = modifier
            .fillMaxWidth()
            .height(70.dp)
            .testTag("auth_turnstile")
            .semantics { contentDescription = "Security check" },
        factory = { context ->
            WebView(context).apply {
                setBackgroundColor(Color.TRANSPARENT)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                val cookies = CookieManager.getInstance()
                cookies.setAcceptCookie(true)
                cookies.setAcceptThirdPartyCookies(this, true)
                addJavascriptInterface(
                    object {
                        @JavascriptInterface
                        fun onToken(token: String) {
                            post { currentOnToken(token) }
                        }

                        @JavascriptInterface
                        fun onStatus(status: String) {
                            post { currentOnStatus(if (status == "failed") TurnstileStatus.FAILED else TurnstileStatus.READY) }
                        }
                    },
                    "PhilviewTurnstile",
                )
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                        request.url.host != siteHost && request.url.host != CHALLENGE_HOST

                    // Offline, this keeps Chromium's error page out of the sign-in card.
                    override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                        if (request.isForMainFrame) {
                            view.visibility = android.view.View.INVISIBLE
                            currentOnStatus(TurnstileStatus.FAILED)
                        }
                    }
                }
                loadUrl("$baseUrl/turnstile-mobile.html?action=$action")
            }
        },
        onRelease = { it.destroy() },
    )
}
