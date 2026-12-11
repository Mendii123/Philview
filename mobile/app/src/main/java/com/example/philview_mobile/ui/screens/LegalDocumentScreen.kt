package com.example.philview_mobile.ui.screens

import androidx.compose.ui.graphics.RectangleShape

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.LegalDocument
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.LEGAL_DRAFT_NOTICE
import com.example.philview_mobile.util.LegalDocumentIds
import com.example.philview_mobile.util.legalFallbackTitle
import com.example.philview_mobile.util.emailLinkParts
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.graphics.Color
import com.example.philview_mobile.ui.components.PhilviewNotice
import com.example.philview_mobile.ui.components.NoticeTone
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue

/**
 * Terms and Conditions / Privacy Policy. Reached two ways: the Profile menu (a NavHost route,
 * signed in) and the sign-up notice (a full-screen Dialog over AuthScreen, signed out — AuthScreen
 * is outside the NavHost, PhilviewApp.kt).
 */
@Composable
fun LegalDocumentScreen(documentId: String, onBack: () -> Unit) {
    var document by remember(documentId) { mutableStateOf<LegalDocument?>(null) }
    var errorMessage by remember(documentId) { mutableStateOf<String?>(null) }
    // Q25: cleared in both callbacks, or a failed listener becomes a spinner that never stops.
    var isLoading by remember(documentId) { mutableStateOf(true) }

    DisposableEffect(documentId) {
        val listener = FirestoreRepository.listenLegalDocument(
            documentId = documentId,
            onUpdate = { loaded ->
                document = loaded
                // B39: report what is actually true — a missing document is not a failed load.
                errorMessage = if (loaded == null) "This document isn't available right now." else null
                isLoading = false
            },
            onError = {
                errorMessage = "Unable to load this document right now. Please try again later."
                isLoading = false
            }
        )
        onDispose { listener.remove() }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
    ) {
        PhilviewTopBar(title = document?.title ?: legalFallbackTitle(documentId), onBack = onBack)
        Column(
            modifier = Modifier
                .padding(PhilviewSpacing.lg)
                .verticalScroll(rememberScrollState())
        ) {
            // Q27: above the content, never replacing it.
            ListErrorBanner(message = errorMessage)
            if (isLoading) {
                ListLoadingIndicator()
            } else {
                document?.let { LegalDocumentBody(it) }
            }
        }
    }
}

/** Team QA 2026-10-26: an email address in the text opens the reader's own mail app (web `withEmailLinks`). */
private fun withEmailLinks(text: String, linkColor: Color): AnnotatedString = buildAnnotatedString {
    emailLinkParts(text).forEach { (part, isEmail) ->
        if (isEmail) {
            withLink(LinkAnnotation.Url("mailto:$part", TextLinkStyles(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline)))) {
                append(part)
            }
        } else {
            append(part)
        }
    }
}

@Composable
private fun LegalDocumentBody(document: LegalDocument) {
    val colorScheme = MaterialTheme.colorScheme
    Text(
        text = "Version ${document.version} · Last updated ${document.lastUpdated}",
        style = MaterialTheme.typography.bodySmall,
        color = colorScheme.onSurfaceVariant
    )
    if (document.isDraft) {
        Spacer(modifier = Modifier.height(12.dp))
        // Plan 2026-09-27 (M3): a notice with a warning bar, not a `tertiaryContainer` wash --
        // web draws the same draft notice the same way.
        PhilviewNotice(
            text = LEGAL_DRAFT_NOTICE,
            tone = NoticeTone.Warning,
            modifier = Modifier.testTag("legal_draft_notice")
        )
    }
    document.sections.forEach { section ->
        Spacer(modifier = Modifier.height(20.dp))
        Text(text = section.heading, style = MaterialTheme.typography.titleSmall, color = colorScheme.onBackground)
        section.paragraphs.forEach { paragraph ->
            Spacer(modifier = Modifier.height(8.dp))
            Text(text = withEmailLinks(paragraph, colorScheme.primary), style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurface)
        }
        section.items.forEach { item ->
            Spacer(modifier = Modifier.height(6.dp))
            Row {
                Text(text = "•", modifier = Modifier.padding(end = 8.dp), color = colorScheme.onSurface)
                Text(text = withEmailLinks(item, colorScheme.primary), style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurface)
            }
        }
    }
    Spacer(modifier = Modifier.height(24.dp))
}

/**
 * Clickwrap notice under the account-creating buttons, shown in sign-in and sign-up modes because
 * Google sign-in creates an account from either. Mirrors web's LegalAgreementNotice. No acceptance
 * record is stored (spec 2026-09-11, decision 2).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LegalAgreementNotice(onOpenDocument: (String) -> Unit, modifier: Modifier = Modifier) {
    val colorScheme = MaterialTheme.colorScheme
    Column(modifier = modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = "By continuing, you agree to our",
            style = MaterialTheme.typography.bodySmall,
            color = colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center
        )
        // FlowRow, not Row: at large font scales the links must wrap rather than clip (Q26).
        FlowRow(horizontalArrangement = Arrangement.Center) {
            TextButton(
                onClick = { onOpenDocument(LegalDocumentIds.TERMS) },
                modifier = Modifier.testTag("legal_terms_link"), shape = RectangleShape
            ) {
                Text(text = "Terms and Conditions", style = MaterialTheme.typography.bodySmall)
            }
            Text(
                text = "and",
                modifier = Modifier.align(Alignment.CenterVertically),
                style = MaterialTheme.typography.bodySmall,
                color = colorScheme.onSurfaceVariant
            )
            TextButton(
                onClick = { onOpenDocument(LegalDocumentIds.PRIVACY) },
                modifier = Modifier.testTag("legal_privacy_link"), shape = RectangleShape
            ) {
                Text(text = "Privacy Policy", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
