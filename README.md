# Philview

A multi-platform, AR- and AI-assisted real estate system built for **Philstar Marketing & Development Inc.
(PMDI)** and its **Malolos Heights Estate** development, as an undergraduate computer science thesis.

## Try it

- **Web app:** https://philview-web--philview-f38b8.asia-southeast1.hosted.app
  (permanent Firebase address; https://philview.org also works until the domain expires)
- **Android app (APK), v1.11.42:** download from [GitHub Releases](https://github.com/Mendii123/Philview/releases/latest/download/philview-v1.11.42.apk)
  or the [direct mirror](https://pub-853dab01cf734735a2280b5c184df21b.r2.dev/philview-v1.11.42.apk) (the same file the app's update screen uses). Needs Android 10 or newer; open the file on the
  phone and allow installing from this source when asked.

## Repository layout

| Folder | What it is |
|---|---|
| [`web/`](web/) | Next.js 16 + React 19 + TypeScript app: the public marketing site, the customer portal, and the five staff dashboards (Owner, Director, Broker, Accountant, Marketing). Also owns the Firestore and Storage security rules and every API route, including the Philip AI assistant. |
| [`mobile/`](mobile/) | Android app (Kotlin, Jetpack Compose) for customers: property browsing, AR viewing, interior/furniture customization (Unity), appointments, inquiries, balances and Philip. |
| [`.github/workflows/`](.github/workflows/) | CI for both apps: `web-ci.yml` (lint, type check, unit tests, build, E2E) and `android-ci.yml` (compile and unit tests). |

Both apps share **one Firebase backend** (Auth, Firestore, Storage) and one Philip AI route, so a change to a
Firestore field, a collection, an API contract or a notification flow affects both platforms.

## Getting started

- **Web:** see [`web/README.md`](web/README.md) and [`web/docs/DEVELOPER_GUIDE.md`](web/docs/DEVELOPER_GUIDE.md).
  Copy `web/.env.local.example` to `web/.env.local` and fill in the values, then `npm ci && npm run dev` inside `web/`.
- **Android:** see [`mobile/docs/DEVELOPER_GUIDE.md`](mobile/docs/DEVELOPER_GUIDE.md) and
  [`mobile/UNITY_FURNITURE_EDITOR_SETUP.md`](mobile/UNITY_FURNITURE_EDITOR_SETUP.md). Open `mobile/` in Android Studio.

## Scope

The thesis scope is in [`web/PHILVIEW_System_Scope.md`](web/PHILVIEW_System_Scope.md). Out of scope by design:
online payments, autonomous AI approvals, and structural/exterior AR modification. Listing prices and
specifications in the demo data are illustrative and labelled as such in the app.
