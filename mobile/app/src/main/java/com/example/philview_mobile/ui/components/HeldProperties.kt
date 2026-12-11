package com.example.philview_mobile.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.example.philview_mobile.data.FirestoreRepository
import com.example.philview_mobile.util.heldPropertyIds
import com.example.philview_mobile.util.isHoldingTransaction
import com.google.firebase.auth.FirebaseAuth

/**
 * The houses the signed-in customer holds, live (one buyer per house, `util/ListingAccess.kt`).
 * Null until both of the customer's own schedules and transactions have answered once, so a
 * screen can wait instead of flashing another customer's details first.
 */
@Composable
fun rememberHeldPropertyIds(): Set<String>? {
    val uid = FirebaseAuth.getInstance().currentUser?.uid
    var schedules by remember(uid) { mutableStateOf<List<String>?>(if (uid == null) emptyList() else null) }
    var transactions by remember(uid) { mutableStateOf<List<Pair<String, String>>?>(if (uid == null) emptyList() else null) }
    DisposableEffect(uid) {
        if (uid == null) return@DisposableEffect onDispose { }
        val scheduleReg = FirestoreRepository.listenPaymentSchedulesForUser(
            userId = uid,
            onUpdate = { list -> schedules = list.map { it.propertyId } },
            onError = { schedules = emptyList() }
        )
        val txReg = FirestoreRepository.listenTransactionsForUser(
            userId = uid,
            // A released row (an unlinked house) no longer holds it: `isHoldingTransaction`.
            onUpdate = { list -> transactions = list.filter { isHoldingTransaction(it.propertyId, it.type, it.released) }.map { it.propertyId to it.type } },
            onError = { transactions = emptyList() }
        )
        onDispose {
            scheduleReg.remove()
            txReg.remove()
        }
    }
    val s = schedules ?: return null
    val t = transactions ?: return null
    return heldPropertyIds(s, t)
}
