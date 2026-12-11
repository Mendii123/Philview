package com.example.philview_mobile.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.model.FaqCategory
import com.example.philview_mobile.model.FaqEntry
import com.example.philview_mobile.model.FaqItem
import com.example.philview_mobile.ui.components.ListErrorBanner
import com.example.philview_mobile.ui.components.PhilviewCard
import com.example.philview_mobile.ui.components.ListLoadingIndicator
import com.example.philview_mobile.ui.components.PhilviewTopBar
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.heightIn

@Composable
fun FaqScreen(onNavigate: (String) -> Unit, onBack: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf<String?>(null) }
    var faqEntries by remember { mutableStateOf<List<FaqEntry>>(emptyList()) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    // Q25: cleared in *both* callbacks. Clearing only on success would turn a failed
    // listener into a spinner that never stops.
    var isLoading by remember { mutableStateOf(true) }

    DisposableEffect(Unit) {
        val listener = FirestoreRepository.listenFaqEntries(
            onUpdate = { list ->
                faqEntries = list
                isLoading = false
            },
            onError = {
                errorMessage = "Unable to load FAQs right now. Please try again later."
                isLoading = false
            }
        )
        onDispose { listener.remove() }
    }

    val categories = faqEntries
        .groupBy { it.category }
        .map { (category, entries) ->
            FaqCategory(
                id = category.lowercase().replace(" ", "-"),
                name = category,
                questions = entries.map { FaqItem(question = it.question, answer = it.answer) }
            )
        }

    val filteredCategories = categories.map { category ->
        category.copy(
            questions = category.questions.filter { faq ->
                faq.question.contains(searchQuery, ignoreCase = true) ||
                    faq.answer.contains(searchQuery, ignoreCase = true)
            }
        )
    }.filter { category ->
        selectedCategory?.let { category.id == it } ?: category.questions.isNotEmpty()
    }

    Column {
        PhilviewTopBar(title = "FAQ", onBack = onBack)
        Column(
            modifier = Modifier
                .padding(PhilviewSpacing.lg)
                .verticalScroll(rememberScrollState())
        ) {
            // Q27: above the content, and it never replaces it.
            ListErrorBanner(message = errorMessage)
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                leadingIcon = {
                    Icon(imageVector = Icons.Outlined.Search, contentDescription = null)
                },
                label = { Text("Search questions") },
                modifier = Modifier.fillMaxWidth(),
                keyboardActions = KeyboardActions(onDone = {})
            )

            Spacer(modifier = Modifier.height(16.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                CategoryChip(
                    text = "All",
                    isSelected = selectedCategory == null,
                    onClick = { selectedCategory = null }
                )
                categories.forEach { category ->
                    CategoryChip(
                        text = category.name,
                        isSelected = selectedCategory == category.id,
                        onClick = { selectedCategory = category.id }
                    )
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
            if (isLoading) {
                ListLoadingIndicator()
            } else if (filteredCategories.isEmpty()) {
                // B39: `filteredCategories` is the post-search, post-category list, so a single
                // message here told a customer with a working FAQ list that none existed. Report
                // the state that is actually true.
                Text(
                    text = when {
                        categories.isEmpty() -> "No FAQs available yet."
                        searchQuery.isNotBlank() -> "No questions match \"$searchQuery\"."
                        else -> "No questions in this category yet."
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
            } else {
                filteredCategories.forEach { category ->
                    Text(
                        text = category.name,
                        style = MaterialTheme.typography.titleSmall,
                        color = colorScheme.onBackground
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    PhilviewCard(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(8.dp)) {
                            category.questions.forEach { faq ->
                                FaqItemCard(question = faq.question, answer = faq.answer)
                            }
                        }
                    }
                    Spacer(modifier = Modifier.height(16.dp))
                }
            }

            PhilviewCard(backgroundColor = colorScheme.primary.copy(alpha = 0.10f)) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Icon(
                        imageVector = Icons.Outlined.SupportAgent,
                        contentDescription = null,
                        tint = colorScheme.primary
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(text = "Still need help?", color = colorScheme.onSurface)
                    Text(
                        text = "Chat with Ask Philip for quick answers.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.height(12.dp))
                    PrimaryButton(
                        text = "Chat with Ask Philip",
                        modifier = Modifier.fillMaxWidth(),
                        onClick = { onNavigate("chatbot") }
                    )
                }
            }

        }
    }
}

@Composable
private fun CategoryChip(text: String, isSelected: Boolean, onClick: () -> Unit) {
    val colorScheme = MaterialTheme.colorScheme
    PhilviewCard(
        backgroundColor = if (isSelected) {
            colorScheme.primary
        } else {
            colorScheme.primary.copy(alpha = 0.10f)
        },
        modifier = Modifier.clickable { onClick() }
    ) {
        Text(
            text = text,
            modifier = Modifier
                .padding(horizontal = 12.dp, vertical = 8.dp)
                .then(Modifier),
            color = if (isSelected) colorScheme.onPrimary else colorScheme.primary
        )
    }
}

@Composable
private fun FaqItemCard(question: String, answer: String) {
    val colorScheme = MaterialTheme.colorScheme
    var expanded by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .animateContentSize()
            // Plan 2026-09-27 (M2): the tap target is the whole padded row, at least 48 dp, and it
            // says what it does -- the padding used to sit OUTSIDE the clickable, leaving a 40 dp
            // strip, and TalkBack heard a question with no hint that it opens.
            .clickable(
                role = Role.Button,
                onClickLabel = if (expanded) "Hide answer" else "Show answer"
            ) { expanded = !expanded }
            .heightIn(min = 48.dp)
            .padding(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = question,
                color = colorScheme.onSurface,
                // Without a weight the question absorbs the whole row and leaves the
                // expander no space to draw in, so it vanishes on any question that wraps.
                modifier = Modifier.weight(1f)
            )
            Text(
                text = if (expanded) "-" else "+",
                color = colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .padding(start = 8.dp)
                    .width(16.dp)
            )
        }
        if (expanded) {
            Spacer(modifier = Modifier.height(6.dp))
            Text(text = answer, style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
        }
    }
}
