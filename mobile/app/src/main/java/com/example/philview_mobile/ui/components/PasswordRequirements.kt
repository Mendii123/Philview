package com.example.philview_mobile.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.example.philview_mobile.ui.theme.PhilviewStatus
import com.example.philview_mobile.util.PASSWORD_RULES

/**
 * The live password checklist under a new-password field, mirroring web's `PasswordRequirements`.
 * Shown from the start, before anything is typed (team QA 2026-10-27), so the rules are read
 * before a submit fails rather than after. A met rule turns the success colour and ticks; the
 * line stays, because "met" is the information, not the disappearance of a line.
 */
@Composable
fun PasswordRequirements(password: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .padding(top = 6.dp)
            .testTag("password_requirements"),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        PASSWORD_RULES.forEach { rule ->
            val met = rule.test(password)
            val tint = if (met) PhilviewStatus.colors.success else MaterialTheme.colorScheme.onSurfaceVariant
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = if (met) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                    // Not colour alone: TalkBack hears whether each rule is met.
                    contentDescription = if (met) "Met" else "Not met",
                    tint = tint,
                    modifier = Modifier.size(14.dp)
                )
                Spacer(modifier = Modifier.width(6.dp))
                Text(
                    text = rule.label,
                    style = MaterialTheme.typography.bodySmall,
                    color = tint
                )
            }
        }
    }
}
