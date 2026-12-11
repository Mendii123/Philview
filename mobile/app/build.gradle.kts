import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.google.services)
}

// `-PphilviewUnityEmulator` (see settings.gradle.kts) builds against the x86_64-only Unity export, so
// its APK cannot open the furniture editor on a phone. Name and version it so it can never pass for a
// release: `philview-emulator-debug.apk`, versionName `…-emulator`, never `app-debug.apk`.
val isUnityEmulatorBuild = providers.gradleProperty("philviewUnityEmulator").isPresent
if (isUnityEmulatorBuild) {
    base.archivesName.set("philview-emulator")
}

// Release signing (v1.11.10, Bench 2026-10-21): a real keystore, because Play Protect flags APKs signed
// with the Android debug certificate. Its path and passwords live in the gitignored local.properties
// (philview.release.*); the keystore itself sits outside the repo. Without them a release build fails
// at signing instead of quietly falling back to the debug key.
val releaseSigning = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

android {
    namespace = "com.example.philview_mobile"
    ndkVersion = "23.1.7779620"
    compileSdk {
        version = release(36)
    }

    defaultConfig {
        applicationId = "com.example.philview_mobile"
        minSdk = 29
        targetSdk = 36
        // Nine releases shipped (v1.0.0 -> v1.7.0, nine tags) with these never bumped, so every build on every
        // device reported 1.0 and the real version existed only in the git tag. Harmless for the
        // sideloaded-debug flow, and a real problem the moment ANYTHING compares versions -- an
        // in-app update prompt, a crash report, a "which build is this?" question during defence,
        // or Play, which refuses an upload whose versionCode is not strictly greater than the last.
        //
        // `versionCode` is the integer Android compares and it must only ever increase;
        // `versionName` is the human string and should track the release tag.
        // **Bump both in the same commit that cuts a release tag**, or this drifts again.
        //
        // QA #20: 21 is the first build that calls https://philview.org and carries the update gate
        // (util/AppVersionGate.kt). Every build up to 20 called the dead hosted.app host, so this
        // must stay ABOVE 20 or the gate cannot tell the fixed build from the broken ones --
        // `AppVersionGateTest` fails if it does not.
        versionCode = 64
        versionName = "1.11.42"
        if (isUnityEmulatorBuild) versionNameSuffix = "-emulator"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        create("release") {
            releaseSigning.getProperty("philview.release.storeFile")?.let { storeFile = file(it) }
            storePassword = releaseSigning.getProperty("philview.release.storePassword")
            keyAlias = releaseSigning.getProperty("philview.release.keyAlias")
            keyPassword = releaseSigning.getProperty("philview.release.keyPassword")
        }
    }

    buildTypes {
        release {
            // R8 is OFF for now, deliberately, and this is a staged decision rather than an
            // oversight. No release build had ever been produced before 2026-09-15, so there is no
            // shipped baseline to compare against, and this app bundles Unity (IL2CPP) alongside
            // Firebase -- both reach classes by reflection and by JNI name, which is exactly what R8
            // strips when `proguard-rules.pro` is still the empty default template it is today.
            // Turning it on is worth doing; it needs real rules and a real device test, not a flag.
            isMinifyEnabled = false
            // Real release key since v1.11.10. Every APK up to v1.11.9 was debug-signed, so a phone
            // holding one must uninstall it once before this installs (Android refuses a different
            // signer), and the new SHA-1/SHA-256 must be registered for Google sign-in (Firebase) and
            // the Maps key restriction (Cloud Console) or both silently stop working on this build.
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )

            // **x86 and x86_64 are emulator-only ABIs and cost 34.4 MiB of the debug APK.**
            // Measured from the v1.9.1 debug APK: lib/arm64-v8a 68.3 MiB, lib/armeabi-v7a 53.1 MiB,
            // lib/x86 17.4 MiB, lib/x86_64 17.0 MiB. No retail Android phone has shipped on x86 for
            // years, so every installed copy carries a third of its native code for a CPU it does
            // not have.
            //
            // They are dropped from RELEASE only. Debug keeps all four on purpose -- the Android
            // emulator is x86_64, and stripping it there would break local testing for the sake of
            // an artifact nobody installs.
            //
            // MEASURED, not estimated: the same filter applied temporarily to the DEBUG build took
            // the APK from 192,143,727 to 177,215,548 bytes -- **-14.2 MiB, -7.8 %** -- and the probe
            // was reverted. (The compressed saving is smaller than the 34.4 MiB uncompressed because
            // the APK is zipped.) That measurement had to be taken on debug because **the release
            // build does not compile at all today** -- see the note below.
            //
            // **`armeabi-v7a` is now dropped too -- Bench's call, 2026-09-16.** That is another
            // 53.1 MiB uncompressed, roughly halving what was left, at the cost of every remaining
            // 32-bit device. Play requires a 64-bit build and permits a 32-bit one alongside it, so
            // this is allowed, not merely tolerated. An app bundle would still solve it better by
            // shipping one ABI per install.
            //
            // Release builds since 2026-10-20 (see the jolt-jni dependency below), so this now applies.
            ndk {
                abiFilters += listOf("arm64-v8a")
            }

            // The release build failed to compile from 2026-09-16 to 2026-10-20 (`Unresolved reference
            // 'Jolt'`): every jolt-jni-Android SpRelease AAR has no Java API. Fixed by taking the SpDebug
            // AAR for both build types (dependency below), not by a version bump: 3.6.0's release AAR
            // is shader files only, measured 2026-10-20.
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
    kotlinOptions {
        jvmTarget = "11"
    }
    buildFeatures {
        compose = true
    }
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.navigation.compose)
    implementation(libs.coil.compose)
    implementation(libs.arsceneview)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    implementation(libs.kotlinx.serialization.json)
    // Every jolt-jni-Android release AAR ships an EMPTY API (1.0.0: a 22-byte classes.jar; 3.6.0: shader
    // files only, no classes -- re-measured 2026-10-20), so `release` could never compile against it.
    // Both build types take the SpDebug AAR, which is exactly what every published (debug) APK shipped.
    implementation("com.github.stephengold:jolt-jni-Android:${libs.versions.joltJni.get()}:SpDebug@aar")
    implementation(project(":unityLibrary"))
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("com.google.android.gms:play-services-maps:18.2.0")
    implementation("com.google.maps.android:maps-compose:4.3.3")
    val cameraxVersion = "1.3.4"
    implementation("androidx.camera:camera-camera2:$cameraxVersion")
    implementation("androidx.camera:camera-lifecycle:$cameraxVersion")
    implementation("androidx.camera:camera-view:$cameraxVersion")
    // Photo search: turn a portrait photo upright before re-encoding (already resolved via CameraX).
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation(platform("com.google.firebase:firebase-bom:34.7.0"))
    implementation("com.google.firebase:firebase-analytics")
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-firestore")
    implementation("com.google.firebase:firebase-storage")
    implementation("com.google.firebase:firebase-functions")
    implementation("com.google.firebase:firebase-messaging")
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}
