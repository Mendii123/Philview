package com.example.philview_mobile.data

import android.content.Context
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.functions.FirebaseFunctions
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.storage.FirebaseStorage

object FirebaseProvider {
    private const val STORAGE_BUCKET_URL = "gs://philview-f38b8.firebasestorage.app"

    val auth: FirebaseAuth = FirebaseAuth.getInstance()
    val firestore: FirebaseFirestore = FirebaseFirestore.getInstance()
    val storage: FirebaseStorage = FirebaseStorage.getInstance(STORAGE_BUCKET_URL)
    val functions: FirebaseFunctions = FirebaseFunctions.getInstance()
    val messaging: FirebaseMessaging = FirebaseMessaging.getInstance()

    fun analytics(context: Context): FirebaseAnalytics = FirebaseAnalytics.getInstance(context)
}
