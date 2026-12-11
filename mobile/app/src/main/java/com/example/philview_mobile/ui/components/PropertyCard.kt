package com.example.philview_mobile.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material3.Icon
import com.example.philview_mobile.ui.components.SquareIconButton as IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.example.philview_mobile.model.Property
import com.example.philview_mobile.util.hasAnyArModel
import com.example.philview_mobile.util.formatCurrency
import com.example.philview_mobile.util.formatPropertyPrice
import com.example.philview_mobile.util.propertyStatusColor
import com.example.philview_mobile.util.TAKEN_LISTING_NOTICE
import com.example.philview_mobile.ui.theme.figure

@Composable
fun PropertyCard(
    property: Property,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    primaryLabel: String = "Property AR",
    secondaryLabel: String = "Book Visit",
    onPrimaryAction: (() -> Unit)? = null,
    onSecondaryAction: (() -> Unit)? = null,
    showActions: Boolean = true,
    /**
     * Wishlist state (C33). Both are null wherever saving is not offered -- passing
     * only one of them draws a control that cannot report what it did, so the save
     * icon renders only when [onToggleSave] is present.
     */
    isSaved: Boolean = false,
    onToggleSave: (() -> Unit)? = null,
    /** Another customer's house (one buyer per house): photo, name and status only. */
    restricted: Boolean = false
) {
    val colorScheme = MaterialTheme.colorScheme
    val hasArModel = property.hasAnyArModel()
    val isAvailable = property.status.equals("Available", ignoreCase = true)
    val resolvedPrimaryLabel = if (hasArModel) primaryLabel else "AR Unavailable"
    val resolvedSecondaryLabel = if (isAvailable) secondaryLabel else "Unavailable"
    PhilviewCard(
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null && !restricted) Modifier.clickable { onClick() } else Modifier)
    ) {
        AsyncImage(
            model = property.imageUrl,
            contentDescription = property.name,
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
        )
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = property.name,
                    style = MaterialTheme.typography.titleSmall,
                    color = colorScheme.onSurface,
                    // weight(1f) so the trailing badge and save icon keep their space.
                    // Without it the title is measured against the full width first and
                    // the trailing elements silently get zero (Q18/Q20/Q21).
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 8.dp)
                )
                // A taken house can still be UN-saved, never newly saved.
                if (onToggleSave != null && (!restricted || isSaved)) {
                    // Plan 2026-09-27 (M2): the IconButton's own 48 dp touch target. It was shrunk to 32 dp, a 44 dp
                        // target on the emulator audit -- the one control on the card a thumb aims at.
                    IconButton(onClick = onToggleSave) {
                        // The ICON changes with the state, not only its tint. A control
                        // that merely recolours reads as inert, which is what provokes the
                        // repeat-tapping B41 documents.
                        Icon(
                            imageVector = if (isSaved) Icons.Filled.Favorite else Icons.Outlined.FavoriteBorder,
                            contentDescription = if (isSaved) {
                                "Remove ${property.name} from your saved properties"
                            } else {
                                "Save ${property.name} to your saved properties"
                            },
                            tint = if (isSaved) colorScheme.primary else colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(modifier = Modifier.width(4.dp))
                }
                StatusBadge(
                    text = property.status.replaceFirstChar { it.uppercaseChar() },
                    hue = propertyStatusColor(property.status)
                )
            }
            Spacer(modifier = Modifier.height(4.dp))
            if (restricted) {
                Text(
                    text = TAKEN_LISTING_NOTICE,
                    style = MaterialTheme.typography.bodyMedium,
                    color = colorScheme.onSurfaceVariant
                )
                return@Column
            }
            Text(
                text = property.location,
                style = MaterialTheme.typography.bodyMedium,
                color = colorScheme.onSurfaceVariant
            )
            Spacer(modifier = Modifier.height(12.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text(text = "Price", style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
                    Text(
                        text = formatPropertyPrice(property),
                        style = MaterialTheme.typography.bodyLarge.figure(),
                        color = colorScheme.primary
                    )
                }
                Column {
                    Text(text = "Type", style = MaterialTheme.typography.bodyMedium, color = colorScheme.onSurfaceVariant)
                    Text(text = property.type, color = colorScheme.onSurface)
                }
            }

            if (showActions) {
                Spacer(modifier = Modifier.height(12.dp))
                Row {
                    PrimaryButton(
                        text = resolvedPrimaryLabel,
                        modifier = Modifier.weight(1f),
                        onClick = { onPrimaryAction?.invoke() },
                        enabled = hasArModel
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    OutlineButton(
                        text = resolvedSecondaryLabel,
                        modifier = Modifier.weight(1f),
                        onClick = { onSecondaryAction?.invoke() },
                        enabled = isAvailable,
                        contentColor = colorScheme.primary
                    )
                }
                if (!hasArModel) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "AR model unavailable for this property.",
                        style = MaterialTheme.typography.bodySmall,
                        color = colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}
