# CareerOS — Offline-First & Active Progress Monitoring Architecture

This document describes the mandatory offline-first storage, Workbox caching, synchronization/conflict resolution, hourly check-in reminders, evidence verification, daily reviews, and reliability testing implemented in CareerOS.

## 1. Offline-First Storage (Dexie.js + Workbox)
- **IndexedDB (`src/lib/offlineDb.ts`)**: Uses `dexie` database `careeros_offline_v1` scoped per authenticated `userId` with 5 object stores:
  - `cachedSnapshots`: Full JSON snapshots of core modules (`dailyReview`, `evidence`, `intelligence`, etc.) for offline viewing after initial sync.
  - `syncQueue`: Persistent queue of offline `POST`, `PATCH`, and `DELETE` mutations with unique `clientMutationId`, `baseUpdatedAt`, status (`pending`, `syncing`, `failed`, `conflict`), retry counter, and error reason.
  - `pendingFiles`: Locally persisted binary attachments (`dataBase64`, MIME type, size) waiting to sync to `/api/v1/files`.
  - `conflicts`: Side-by-side local payload vs server record snapshots detected via HTTP `409` / timestamp comparison.
  - `localKV`: Reminder preferences, snooze timestamps, last handled check-in window, and last sync time.
- **Workbox Service Worker (`vite.config.ts`)**: Configured via `vite-plugin-pwa` with `registerType: 'autoUpdate'`. Caches app shell assets, fonts (`CacheFirst`), and static assets (`StaleWhileRevalidate`). Authenticated `/api/*` endpoints are explicitly excluded from the SW cache so private user records are never exposed across accounts or cached ambiguously.
- **Visible Sync State**: Persistent top-bar control shows **Online**, **Offline**, **Syncing…**, **Synced**, or **Sync Failed / Conflict** and opens the **Sync Center** modal for manual retry, inspection, and conflict resolution.
- **Zero Silent Loss**: Offline drafts never auto-discard. Legacy `localStorage` activity drafts are automatically migrated into Dexie on boot/sync.

## 2. Idempotency & Conflict Resolution
- **Server table `sync_mutations`**: Enforces unique `userId:clientMutationId` keys across all entity types (`activity`, `learning`, `learning_session`, `project`, `goal`, `achievement`, `skill`, `communication`, `contact`, `opportunity`, `knowledge`, `resume`, `evidence`, `check_in`, `daily_review`, `file`). Replaying a queued mutation returns `duplicate` safely without creating duplicate rows.
- **Optimistic Concurrency Control**: `PATCH` mutations carrying `baseUpdatedAt` are compared against the server row's `updatedAt` (with a 1-second serialization tolerance). If newer changes exist on the server, the server returns `409` (or `{ status: 'conflict', serverRecord }` in `/api/v1/sync/batch`).
- **Resolution UI**: Users resolve conflicts explicitly in **Sync Center** using **Keep Mine** (re-applies local changes against the fresh server timestamp) or **Keep Server** (discards local edit).

## 3. Hourly Progress Reminders (`src/context/ReminderContext.tsx`, `src/lib/notifications.ts`)
- **Defaults**: 60-minute interval, active hours **08:00–22:00**, quiet hours **22:00–08:00**, daily review reminder **21:00**.
- **Controls**: Pause/resume, configurable interval (30/45/60/90/120 min), configurable active/quiet hours, snooze (15 min), and skip.
- **Deduplication**: Each interval window (`YYYY-MM-DD:HH:MM`) is tracked both locally (`lastHandledWindow`) and in `hourly_check_ins` on the server so completed or skipped windows never re-notify.
- **Platform Handling**:
  - **Web / PWA**: Uses the browser `Notification` API (preferring Service Worker `showNotification` when available) and gracefully falls back to an in-app check-in strip when permission is `denied` or `unsupported`.
  - **Android (Capacitor)**: Detects `window.Capacitor.Plugins.LocalNotifications` dynamically to schedule the next 12 valid interval alerts plus repeating daily review notification (`allowWhileIdle: true`), canceling stale schedules on every update.
  - **Battery Optimization Guidance**: Profile settings surface clear instructions to set Android Battery Usage to **Unrestricted** so OEM Doze policies do not delay hourly alarms.

## 4. Evidence Collection & Verification (`src/pages/EvidencePage.tsx`)
- Supports **GitHub Link**, **Commit**, **Screenshot**, **Certificate**, **PDF**, **Project URL**, **Assessment**, and **Reflection**.
- Links evidence to `achievement`, `project`, `skill`, `activity`, `goal`, `learning`, or `general`.
- Tracks statuses: **Not Attached**, **Pending Verification**, **Verified**, and **Needs Review**.
- Ordinary private learning logs support **Self-Reported** mode without mandatory external proof; important achievements surface in **Daily Review** and **Progress Intelligence** when proof is missing or needs review.
- Preserves full status-change history and timestamps in `history_json`.

## 5. Daily Review & Progress Intelligence
- **Daily Review (`src/pages/DailyReviewPage.tsx`)**: Computes live snapshots from actual DB tables (`activities`, `learning_sessions`, `communication_sessions`, `hourly_check_ins`, `goal_milestones`, `project_milestones`, `achievements`, `evidence_items`). Never auto-marks incomplete tasks complete. Users can edit both prompt fields and Markdown report before finalizing into the historical archive.
- **Progress Intelligence (`src/components/ProgressIntelligencePanel.tsx`)**: Offers **Hourly**, **Daily**, **Weekly**, and **Monthly** summaries separating actual logged duration from estimated duration, flagging missed check-ins, open activities, overdue milestones, and missing evidence with actionable recommendations strictly derived from real data.

## 6. Reliability Verification Checklist
- [x] Schema pushed to Cloud SQL and verified (`daily_reviews`, `hourly_check_ins`, `reminder_preferences`, `sync_mutations`, plus enhanced columns on `activities`, `achievements`, `evidence_items`).
- [x] Workbox SW generated cleanly during production `vite build` with `/api/*` excluded from cache.
- [x] TypeScript compilation (`tsc --noEmit`) and production build pass with zero errors.
- [ ] **Device Manual QA (Android APK / Real Device)**:
  1. Disconnect Wi-Fi, create an activity, evidence record, and upload a PNG/PDF attachment; confirm queued items survive force-close & restart.
  2. Reconnect network; verify auto-sync completes with zero duplicates (re-running Sync Now yields `duplicate` / no extra rows).
  3. Edit the same activity on two devices while offline; reconnect second device and verify **Conflict** dialog appears with **Keep Mine / Keep Server**.
  4. Test browser/OS notification permission denial (confirm in-app strip works without crashing), snooze 15m, quiet hours suppression, and pause/resume.
  5. On Android APK, verify **Unrestricted** battery setting allows scheduled Capacitor Local Notifications through Doze mode and survives reboot.
