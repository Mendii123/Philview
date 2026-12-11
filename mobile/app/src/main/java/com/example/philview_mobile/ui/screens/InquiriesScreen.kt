package com.example.philview_mobile.ui.screens

import com.example.philview_mobile.util.lifecycleLine
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.Inquiry
import com.example.philview_mobile.model.UserProfile
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.ReplyThreadSection
import com.example.philview_mobile.util.ThreadKind
import com.example.philview_mobile.ui.components.StatusBadge
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.util.formatInquiryDepartment
import com.example.philview_mobile.util.inquiryStatusColor

@Composable
fun InquiriesScreen(user: UserProfile, onBack: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    var inquiries by remember { mutableStateOf<List<Inquiry>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Q25: cleared in *both* callbacks. Clearing only on success would turn a failed
    // listener into a spinner that never stops.
    var isLoading by remember { mutableStateOf(true) }

    DisposableEffect(user.id) {
        val listener = FirestoreRepository.listenInquiriesByUserId(
            userId = user.id,
            onUpdate = { list ->
                inquiries = list // newest created first, from the repository
                isLoading = false
            },
            onError = { error ->
                errorMessage = error.localizedMessage
                isLoading = false
            }
        )
        onDispose { listener.remove() }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        PhilviewTopBar(title = "My Inquiries", onBack = onBack)
        // No "New inquiry" form (Bench, 2026-10-24): an inquiry is a question Philip could not answer
        // and forwarded (scope section 4.3), so this screen only lists what he has sent on.
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(PhilviewSpacing.lg)
        ) {
            // Q27: above the list, and it never replaces it.
            ListErrorBanner(message = errorMessage)
            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = PhilviewSpacing.lg),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                if (isLoading) {
                    item { ListLoadingIndicator() }
                } else if (inquiries.isEmpty()) {
                    item {
                        Text(
                            text = "No inquiries yet. When Philip can't answer a question, he passes " +
                                "it to our team and it appears here with their reply.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    items(inquiries, key = { it.id }) { inquiry ->
                        InquiryCard(inquiry, user)
                    }
                }
            }
        }
    }
}

@Composable
private fun InquiryCard(inquiry: Inquiry, user: UserProfile) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = inquiry.propertyName,
                    color = colorScheme.onSurface,
                    style = MaterialTheme.typography.bodyLarge,
                    // Same shape as the FAQ expander bug (Q18): without a weight a long
                    // property name absorbs the row and squeezes the badge out.
                    modifier = Modifier.weight(1f)
                )
                StatusBadge(
                    text = inquiry.status,
                    hue = inquiryStatusColor(inquiry.status)
                )
            }
            val departmentLabel = formatInquiryDepartment(inquiry.department)
            if (departmentLabel != null) {
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = departmentLabel,
                    style = MaterialTheme.typography.labelMedium,
                    color = colorScheme.primary
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Text(text = inquiry.message, color = colorScheme.onSurfaceVariant)
            lifecycleLine("Requested" to inquiry.createdAt, "Responded" to inquiry.respondedAt, "Resolved" to inquiry.resolvedAt)?.let { dates ->
                Spacer(modifier = Modifier.height(4.dp))
                Text(text = dates, style = MaterialTheme.typography.labelSmall, color = colorScheme.onSurfaceVariant)
            }
            Spacer(modifier = Modifier.height(12.dp))
            // Team QA 2026-10-25: the replies, back and forth, one turn at a time (web ReplyThread).
            ReplyThreadSection(
                kind = ThreadKind.INQUIRIES,
                recordId = inquiry.id,
                customerUid = user.id,
                customerName = listOf(user.firstName, user.lastName).filter { it.isNotBlank() }.joinToString(" "),
                department = inquiry.department,
                subject = inquiry.propertyName.ifBlank { "their inquiry" },
                legacyResponse = inquiry.response
            )
        }
    }
}
