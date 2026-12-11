# Philview Mobile Security Review

Date: 2026-02-09  
Scope: `Philview-Mobile(scaffold)` Android app (Kotlin / Jetpack Compose / Firebase)

Note: The `security-best-practices` skill references in this workspace cover Python/JS/Go. There is no Android/Kotlin-specific reference in the skill bundle, so this review uses general Android security best practices and focuses on concrete issues observable in this repo.

## Executive Summary

I reviewed the Android app for common high-impact security issues (backup exposure, cleartext traffic, unsafe network fetching, and “remote action” safety around the chatbot). I found several issues that could lead to sensitive data exposure or unintended side effects if misconfigured or if a remote endpoint is compromised.

Critical/high issues were fixed in-code with low-risk, defense-in-depth changes:

- Disabled app backups (`android:allowBackup="false"`) to reduce the risk of sensitive data being exfiltrated via backup/restore.
- Explicitly disallowed cleartext traffic (`android:usesCleartextTraffic="false"`).
- Restricted AR model downloads to trusted HTTPS hosts and disabled automatic redirects.
- Added “HTTPS required” checks for the chat and vision endpoints.
- Forced user confirmation for side-effectful chatbot actions regardless of what the server sends.

## Critical Findings

### MOB-001: Backups Enabled For The App (Fixed)

Impact: If sensitive app data is ever stored on-device (auth/session data, cached PII), enabling backups can allow that data to be extracted/restored in ways you don’t intend.

Evidence / Fix:

- `app/src/main/AndroidManifest.xml:17` now sets `android:allowBackup="false"`.

### MOB-002: AR Model Downloader Allowed Arbitrary URLs + Followed Redirects (Fixed)

Impact: A malicious/compromised model URL could redirect to an attacker-controlled endpoint (or non-HTTPS), increasing the risk of MITM or downloading unexpected content.

Evidence / Fix:

- `app/src/main/java/com/example/philview_mobile/ui/screens/ArViewerScreen.kt:1098` now validates model URLs via `parseTrustedModelUrl(...)` and disables automatic redirects.
- `app/src/main/java/com/example/philview_mobile/ui/screens/ArViewerScreen.kt:1158` restricts model downloads to HTTPS and an allowlist of trusted hosts (`firebasestorage.googleapis.com`, `storage.googleapis.com`).

## High Findings

### MOB-003: Chat Endpoint Not Enforced As HTTPS (Fixed)

Impact: If the configured base URL is accidentally changed to HTTP, the app could send the Firebase `idToken` and chat payload in cleartext.

Evidence / Fix:

- `app/src/main/java/com/example/philview_mobile/ui/screens/ChatbotScreen.kt:340` blocks non-HTTPS `philview_web_base_url` at runtime.

### MOB-004: Vision Endpoint Not Enforced As HTTPS (Fixed)

Impact: If the configured vision endpoint is accidentally changed to HTTP, user-selected images could be uploaded in cleartext.

Evidence / Fix:

- `app/src/main/java/com/example/philview_mobile/ui/screens/ImageSearchScreen.kt:576` blocks non-HTTPS `philview_vision_api_url` at runtime.

### MOB-005: Chatbot “Remote Actions” Could Bypass Confirmation (Fixed)

Impact: If the server/agent endpoint is compromised, it could force side effects (e.g., logout, appointment submission) without explicit user confirmation by setting `requiresConfirmation=false`.

Evidence / Fix:

- `app/src/main/java/com/example/philview_mobile/ui/screens/ChatbotScreen.kt:538` introduces a forced confirmation allowlist (includes `submit_appointment`, `cancel_appointment`, `dismiss_appointment`) and always confirms `logout`.

## Medium Findings / Recommendations (Not Implemented)

### MOB-006: Consider Release Hardening (R8/Minify, Debuggable, Obfuscation)

Recommendation:

- Ensure release builds enable R8 minification/obfuscation and resource shrinking. This does not “secure” secrets (don’t ship secrets in the client) but increases the cost of reverse engineering.
- Verify `android:debuggable` is not set in release (it should be false by default).

### MOB-007: Consider Certificate Pinning For High-Value Endpoints (Optional)

Recommendation:

- For endpoints that handle tokens/identity (`/api/mobile-agent`) consider certificate pinning (OkHttp `CertificatePinner`) if your threat model includes hostile networks. This is optional and can cause outages if managed poorly; treat as a deliberate product/security decision.

### MOB-008: Firebase Rules Are Part Of The Security Boundary

Recommendation:

- Ensure Firestore and Storage security rules prevent unauthorized reads/writes of properties, AR models, appointments, embeddings, etc.
- The client should be assumed fully attacker-controlled; enforce authorization server-side (Firestore/Storage rules and any Cloud Functions / API endpoints).

## Summary Of Code Changes Made In This Review

- Disabled backups + cleartext traffic:
  - `app/src/main/AndroidManifest.xml`
- Hardened AR model downloads:
  - `app/src/main/java/com/example/philview_mobile/ui/screens/ArViewerScreen.kt`
- Enforced HTTPS for chat + vision endpoints:
  - `app/src/main/java/com/example/philview_mobile/ui/screens/ChatbotScreen.kt`
  - `app/src/main/java/com/example/philview_mobile/ui/screens/ImageSearchScreen.kt`
- Forced confirmation for side-effectful chatbot actions:
  - `app/src/main/java/com/example/philview_mobile/ui/screens/ChatbotScreen.kt`

