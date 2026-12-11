package com.example.philview_mobile.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Chair
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.QuestionAnswer
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.components.NoticeTone
import com.example.philview_mobile.ui.components.PhilviewNotice
import com.example.philview_mobile.ui.components.PrimaryButton
import com.example.philview_mobile.ui.theme.PhilviewRule
import com.example.philview_mobile.ui.theme.PhilviewSpacing
import com.example.philview_mobile.ui.theme.figure
import com.example.philview_mobile.util.CUSTOMER_TUTORIAL_CARDS
import com.example.philview_mobile.R
import com.example.philview_mobile.ui.components.LoopingClip
import com.example.philview_mobile.util.TutorialClip
import com.example.philview_mobile.util.tutorialFootage
import androidx.compose.foundation.layout.aspectRatio
import com.example.philview_mobile.util.TutorialCard
import com.example.philview_mobile.util.TutorialCardIds
import kotlinx.coroutines.launch

/**
 * QA #1: the customer's first-open tutorial, a short swipe-through (HorizontalPager + dots, the
 * `PropertyDetailScreen` gallery pattern). `PhilviewApp` draws it OVER the app -- not instead of it --
 * so finishing lands the customer exactly where they were, which matters for the replay from
 * Profile & Settings. Its card copy, and who sees it, live in `util/CustomerTutorial.kt`.
 *
 * [onFinish] is called for Skip, Done, and Back on the first card alike: each one means "I have
 * seen enough", and the caller records the per-device flag for all three.
 */
@Composable
fun CustomerTutorialScreen(onFinish: () -> Unit) {
    val cards = CUSTOMER_TUTORIAL_CARDS
    val pagerState = rememberPagerState(pageCount = { cards.size })
    val scope = rememberCoroutineScope()
    val colorScheme = MaterialTheme.colorScheme
    val isLastPage = pagerState.currentPage == cards.lastIndex

    // Drawn above the app, so Back must stop here rather than navigate the screen underneath:
    // a step back through the cards, and out (as Skip) from the first one.
    BackHandler(enabled = true) {
        if (pagerState.currentPage > 0) {
            scope.launch { pagerState.animateScrollToPage(pagerState.currentPage - 1) }
        } else {
            onFinish()
        }
    }

    // A Material3 Surface consumes touches, so nothing beneath can be tapped through it.
    Surface(modifier = Modifier.fillMaxSize(), color = colorScheme.background) {
        Column(modifier = Modifier.fillMaxSize().systemBarsPadding()) {
            HorizontalPager(
                state = pagerState,
                modifier = Modifier.fillMaxWidth().weight(1f)
            ) { page ->
                TutorialCardPage(card = cards[page], position = page + 1, total = cards.size)
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = PhilviewSpacing.sm)
                    .clearAndSetSemantics { },
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)
            ) {
                repeat(cards.size) { index ->
                    val isActive = index == pagerState.currentPage
                    Box(
                        modifier = Modifier
                            .size(if (isActive) 8.dp else 6.dp)
                            .clip(RectangleShape)
                            .background(if (isActive) colorScheme.primary else colorScheme.outlineVariant)
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = PhilviewSpacing.lg, vertical = PhilviewSpacing.md),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (!isLastPage) {
                    TextButton(onClick = onFinish, modifier = Modifier.heightIn(min = 48.dp), shape = RectangleShape) {
                        Text(text = "Skip", style = MaterialTheme.typography.labelLarge)
                    }
                }
                Spacer(modifier = Modifier.weight(1f))
                PrimaryButton(
                    text = if (isLastPage) "Done" else "Next",
                    onClick = {
                        if (isLastPage) {
                            onFinish()
                        } else {
                            scope.launch { pagerState.animateScrollToPage(pagerState.currentPage + 1) }
                        }
                    }
                )
            }
        }
    }
}

@Composable
private fun TutorialCardPage(card: TutorialCard, position: Int, total: Int) {
    val colorScheme = MaterialTheme.colorScheme
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = PhilviewSpacing.xl, vertical = PhilviewSpacing.xxl),
        verticalArrangement = Arrangement.spacedBy(PhilviewSpacing.md)
    ) {
        // Real footage where it exists (util/TutorialFootage.kt): the AR card shows the placement
        // clip and the furniture-editor clip side by side, framed by the same hairline.
        val footage = tutorialFootage(card.id)
        if (footage.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(PhilviewSpacing.sm)) {
                footage.forEach { clip ->
                    LoopingClip(
                        clip = when (clip) {
                            TutorialClip.AR_PLACE -> R.raw.ar_place
                            TutorialClip.UNITY_FURNISH -> R.raw.unity_furnish
                        },
                        poster = when (clip) {
                            TutorialClip.AR_PLACE -> R.drawable.showcase_ar_place
                            TutorialClip.UNITY_FURNISH -> R.drawable.showcase_unity_furnish
                        },
                        contentDescription = when (clip) {
                            TutorialClip.AR_PLACE -> "A house model placed at true scale in a real room"
                            TutorialClip.UNITY_FURNISH -> "Arranging furniture on a floor in the furniture editor"
                        },
                        modifier = Modifier
                            .weight(1f)
                            .aspectRatio(3f / 4f)
                            .border(BorderStroke(PhilviewRule.width, colorScheme.outlineVariant))
                    )
                }
            }
        } else
        // A stroked glyph in a square hairline tile -- web's EmptyState mark -- never a filled badge.
        Box(
            modifier = Modifier
                .size(56.dp)
                .border(BorderStroke(PhilviewRule.width, colorScheme.outlineVariant)),
            contentAlignment = Alignment.Center
        ) {
            Icon(
                imageVector = tutorialIcon(card.id),
                contentDescription = null,
                tint = colorScheme.primary,
                modifier = Modifier.size(28.dp)
            )
        }
        // Gold as an annotation mark, never a fill. Read aloud, so a screen reader knows where it is.
        Text(
            text = "$position of $total",
            style = MaterialTheme.typography.labelMedium.figure(),
            color = colorScheme.secondary
        )
        Text(
            text = card.title,
            style = MaterialTheme.typography.headlineSmall,
            color = colorScheme.onBackground,
            modifier = Modifier.semantics { heading() }
        )
        Text(
            text = card.body,
            style = MaterialTheme.typography.bodyLarge,
            color = colorScheme.onSurfaceVariant
        )
        card.scopeNote?.let { note ->
            PhilviewNotice(text = note, tone = NoticeTone.Info)
        }
    }
}

private fun tutorialIcon(cardId: String): ImageVector = when (cardId) {
    TutorialCardIds.BROWSE -> Icons.Outlined.Map
    TutorialCardIds.BOOK -> Icons.Outlined.EventAvailable
    TutorialCardIds.BALANCE -> Icons.Outlined.AccountBalanceWallet
    TutorialCardIds.AR -> Icons.Outlined.Chair
    else -> Icons.Outlined.QuestionAnswer
}
