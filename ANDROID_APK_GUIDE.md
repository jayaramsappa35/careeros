# CareerOS Android APK Guide

CareerOS ships as a single codebase that runs both as a web/PWA app and as a **bundled offline-first Android APK** (`app.careeros.mobile`) built automatically with Capacitor and GitHub Actions.

Because AI Studio's web environment cannot run the Android SDK or Gradle compiler directly, GitHub Actions produces the downloadable `.apk` file every time you push updates.

---

## 1. One-Time Firebase Console Setup (Fixes Mobile & Redirect Sign-In)

Open **Firebase Console** for project **`corded-name-jxctm`**:

1. **Enable Email/Password Sign-In**
   - Go to **Authentication → Sign-in method**.
   - Click **Email/Password**, toggle **Enable**, and click **Save**.
   - *(This gives you a guaranteed popup-free sign-in method across web and Android.)*

2. **Verify Authorized Domains (Required for Google Redirect Sign-In)**
   - Go to **Authentication → Settings → Authorized domains**.
   - Confirm all three hosts are listed:
     - `localhost` *(used internally by Capacitor Android WebView at `https://localhost`)*
     - `ais-pre-lprymtbxrv7vz62hv5xx5e-453092856874.asia-southeast1.run.app`
     - `ais-dev-lprymtbxrv7vz62hv5xx5e-453092856874.asia-southeast1.run.app`

---

## 2. One-Time GitHub Repository Configuration

1. Sync/push this project to your GitHub repository.
2. Open your repo on GitHub → **Settings → Secrets and variables → Actions → Variables**.
3. Add a **Repository variable** named `VITE_API_BASE_URL`:
   ```text
   https://ais-pre-lprymtbxrv7vz62hv5xx5e-453092856874.asia-southeast1.run.app
   ```
   *(No trailing slash. This tells the offline-bundled Android APK where to send cloud sync and auth API calls.)*

### Recommended: Consistent Signing Key (Preserves Offline Data Across Updates)

GitHub runners are ephemeral, so without a saved keystore each run creates a fresh debug signing key. If you install an APK signed with a different key, Android asks you to uninstall the old app first—which clears local IndexedDB offline records.

To install future APK updates **right over the previous app** without losing local cached data, add these **Repository secrets** (Settings → Secrets and variables → Actions → Secrets):

- `ANDROID_KEYSTORE_BASE64` — base64-encoded `.jks` keystore file
- `ANDROID_KEYSTORE_PASSWORD` — keystore password
- `ANDROID_KEY_ALIAS` — key alias
- `ANDROID_KEY_PASSWORD` — key password

You can generate a personal keystore locally once:
```bash
keytool -genkeypair -v -keystore careeros-release.jks -alias careeros \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 careeros-release.jks
```
Store the `.jks` file and passwords safely—never commit them to git.

---

## 3. Building & Live Updating the APK (No Reinstall Required)

- **Live OTA updates (automatic, no reinstall)**: Every push to `main` triggers **Publish Live OTA Update** (`.github/workflows/live-update.yml`), which builds the web bundle, hashes it with SHA-256, and publishes `careeros-web-bundle.zip` + `live-update.json` to the rolling **`ota-latest`** GitHub Release in ~30 seconds.
- **How your phone updates**: Once you install an APK built with `CareerOSLiveUpdatePlugin`, opening or resuming the app automatically downloads the newest GitHub bundle, verifies its SHA-256 checksum, stores it locally for 100% offline use, and prompts you to reload (zero reinstall needed). You can also trigger checks manually under **Settings → GitHub Sync → Live APK Updates**.
- **Safety rollback**: If a downloaded bundle ever fails to boot twice in a row, the APK automatically rolls back to its built-in bundle.
- **Full APK rebuilds**: Changes to native Android code, permissions, `capacitor.config.ts`, `package.json`, or `build-apk.yml` (plus manual runs and `v*` tags) trigger **Build CareerOS Android APK** (`.github/workflows/build-apk.yml`).
- **Private repo note**: If your GitHub repo is private, unauthenticated `ota-latest` release URLs return 404. Either make the repo public or host `live-update.json` + `careeros-web-bundle.zip` on a public HTTPS URL and set `VITE_OTA_MANIFEST_URL` (or paste it in **Settings → GitHub Sync**).
- **Download**: Open the finished **Build CareerOS Android APK** workflow run and download `careeros-android-debug-apk` or `careeros-android-release-apk`, unzip on Android, and install.

---

## 4. Android Notification Reliability Tips

CareerOS schedules hourly accountability check-ins (8:00 AM–10:00 PM in your configured timezone, default `Asia/Kolkata`), snoozed reminders, and the 9:30 PM Daily Accountability Report using **Capacitor Local Notifications**.

Android manufacturers aggressively throttle background alarms to save battery. For the best reliability:

1. Open **Android Settings → Apps → CareerOS → Notifications** and allow notifications.
2. Open **Android Settings → Apps → CareerOS → Battery** and select **Unrestricted**.
3. If your phone offers **Alarms & reminders** permission, enable it for CareerOS.

*Note: Even with these settings, Android Doze mode and OEM power rules can still delay background notifications; delivery cannot be guaranteed by any app.*

---

## 5. How Offline Mode Works Inside the APK

- The entire CareerOS interface and assets are bundled directly inside the APK, so it opens immediately with zero internet connection.
- Service worker registration is automatically skipped inside the native Android container so newly installed APK updates never serve stale cached web assets.
- All records, edits, check-ins, and file attachments (`<= 5 MB`) save locally in IndexedDB and sync automatically to your PostgreSQL server once online.
- Signing out flushes pending changes when online and clears that user's local device cache automatically.
