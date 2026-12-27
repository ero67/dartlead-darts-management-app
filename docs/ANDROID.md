# Android app (Capacitor)

The Android app is the same React build wrapped in a native shell with
[Capacitor](https://capacitorjs.com). Nothing about the web app changes: Vercel
keeps deploying `dist/` on every push, and the Android project in `android/`
packages that same `dist/` for Google Play. Both talk to the same Supabase
project, so tournaments, scores and accounts are shared.

## Prerequisites (developer machine)

- Android Studio (Ladybug or newer) with the Android SDK, platform 36.
- JDK 21 (Capacitor 8 compiles against Java 21). Android Studio ships one.
- Node 20+ and the repo's `npm install`.

Nothing else is needed in WSL itself; open the `android/` folder from Android
Studio on Windows through the `\\wsl$` path, or clone the repo on the Windows
side.

## Everyday workflow

```bash
npm run android:sync     # production web build + copy into android/
npm run android:open     # open the project in Android Studio
```

Then run on a device or emulator from Android Studio. Repeat `android:sync`
after every web change you want to see in the app.

## After a fresh clone

Two kinds of binary build inputs are intentionally not in git (organisation
policy); both are regenerated:

```bash
npm run android:assets   # launcher icons + splash screens from src/assets/logo-icon.png
```

The script also writes `drawable-<density>/splash_icon.png`, the icon the
Android 12+ system splash draws (288dp canvas, artwork inside the 192dp
circle it masks to). Supplying it matters: with no
`windowSplashScreenAnimatedIcon` the platform falls back to the launcher
icon, whose largest layer is 192px, and upscales it to 288dp — a visibly
blurry logo. `values-v31/styles.xml` points the splash theme at it, and
`drawable/launch_screen.xml` reuses the same asset for the pre-31 launch
background.

`android/gradle/wrapper/gradle-wrapper.jar` is restored by Android Studio on
first sync (it downloads the Gradle version pinned in
`android/gradle/wrapper/gradle-wrapper.properties`). On a plain CLI machine run
`gradle wrapper` once inside `android/` with any locally installed Gradle.

## What differs from the web build

`Capacitor.isNativePlatform()` (from `@capacitor/core`) is the single switch.
Only these places branch on it:

- `src/contexts/OfflineContext.jsx` — no service-worker registration or update
  polling in the shell; the bundle ships with the app.
- `src/contexts/AuthContext.jsx` + `src/lib/nativeAuth.js` — Google login opens
  the system browser and returns through the deep link
  `com.dartlead.app://auth/callback` (intent filter in `AndroidManifest.xml`,
  scheme in `res/values/strings.xml`). That URL must be listed under
  Supabase → Authentication → URL Configuration → Redirect URLs. Email/password
  login is unchanged.

- `src/contexts/ThemeContext.jsx` — status-bar icon style follows the theme
  (`@capacitor/status-bar`). Android 15+ is edge-to-edge, so the bar's colour is
  the page background; `.app` pads by the injected `--safe-area-inset-*`.
- `src/hooks/useKeepScreenAwake.js` — match screen keeps the display on
  (`@capacitor-community/keep-awake`; Screen Wake Lock API in browsers).
- `src/utils/publicUrl.js` — share links and password-reset emails use
  `VITE_PUBLIC_APP_URL` (the website's address) instead of the shell's local
  origin. Put it in `.env.production.local` next to the Supabase variables.

- `src/lib/haptics.js` — keypad tap / bust / leg / match feedback on the match
  screen (`@capacitor/haptics`); intentionally silent in browsers. Strength is a
  per-device choice in Device Settings (off / light / medium / strong).
- Device Settings also shows the build identity: `package.json` version plus
  the short commit (`__APP_VERSION__` / `__BUILD_SHA__`, defined in
  `vite.config.js`). Bump `version` in `package.json` and `versionName` /
  `versionCode` in `android/app/build.gradle` together for a store release.

Planned next:

- Push notifications (needs FCM + a server-side sender).

## Identity

- Application id: `com.dartlead.app` — cannot change once published on Play.
- App name: `DartLead` (`android/app/src/main/res/values/strings.xml`).
- Config: `capacitor.config.json` at the repo root.

## Continuous builds (GitHub Actions)

`.github/workflows/android.yml` builds the app when a version tag is pushed
and publishes the APK and AAB to a GitHub Release for that tag. Pushes to
`main` do not build the app — the website ships on every push via Vercel, the
phone build is a deliberate release.

Worth announcing? First add a note on top of `src/data/releaseNotes.js` (Slovak
and English); users see it once in the "What's new" popup.

Release a new app version:

```bash
npm version minor        # or patch/major — bumps package.json, commits, tags vX.Y.Z
git push && git push --tags
```

- Release page per version: `https://github.com/ero67/dartlead-darts-management-app/releases`
- Stable link to the newest release (updated on every tag build):
  `https://github.com/ero67/dartlead-darts-management-app/releases/download/android-latest/DartLead.apk`
- Each run also keeps a `DartLead-<version>.apk` artifact for 30 days.
- "Run workflow" (workflow_dispatch) on any branch builds a test APK that is
  only stored as a workflow artifact, versioned `<pkg>-dev+<run>.<sha>`.

Version: `versionName` = the tag without `v` (must equal the `package.json`
version, the job fails otherwise), `versionCode` = `MAJOR*10000 + MINOR*100 +
PATCH`, so `v1.2.3` → `10203`. Minor and patch are limited to 99.

### One-time setup — repository secrets

GitHub → repository → Settings → Secrets and variables → Actions:

| Secret                      | What                                            |
|-----------------------------|-------------------------------------------------|
| `VITE_SUPABASE_ANON_KEY`    | anon key of the production project (required)   |
| `ANDROID_KEYSTORE_BASE64`   | signing keystore, base64 (recommended, see below) |
| `ANDROID_KEYSTORE_PASSWORD` | keystore password                               |
| `ANDROID_KEY_ALIAS`         | key alias (e.g. `dartlead`)                      |
| `ANDROID_KEY_PASSWORD`      | key password                                    |
| `PLAY_SERVICE_ACCOUNT_JSON` | Play upload service-account key (see Play Store release) |

Optional variables `VITE_SUPABASE_URL`, `VITE_PUBLIC_APP_URL` and
`VITE_ASSISTANT_URL` (the assistant API on Cloud Run) override the
defaults baked into the workflow.

### Signing key

Without the keystore secrets the workflow signs with a throw-away debug key,
so a newer build cannot be installed over an older one (uninstall first). With
a fixed key every build upgrades in place, and the same key becomes the Play
Store *upload key* later. Generate it once (PowerShell, using Android Studio's
bundled JDK), keep the `.jks` and both passwords in a password manager, never
commit it (`*.jks` is gitignored):

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v `
  -keystore dartlead-upload.jks -alias dartlead -keyalg RSA -keysize 2048 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes("dartlead-upload.jks")) | Set-Clipboard
```

The clipboard now holds the value for `ANDROID_KEYSTORE_BASE64`.

## Play Store release

Each CI run also publishes `DartLead.aab`, the bundle format Play requires,
signed with the same upload key. URLs the Play Console asks for:

- Privacy policy: `https://dartlead.app/privacy`
- Account deletion (data-safety form): `https://dartlead.app/delete-account`
  (in-app: My profile → Account → Delete my account; backed by the
  `delete_my_account()` RPC, which keeps tournaments/leagues/results and
  removes the login and its links)

The contact address on the privacy and deletion pages is `info@dartlead.app`
(default in `src/utils/publicUrl.js`; `VITE_SUPPORT_EMAIL` overrides it).

### Automatic Play upload

The last step of a tag build uploads `DartLead.aab` to the **production**
track with status `completed`: once Google's review approves it, it rolls out
to everyone without a click in Play Console. Manual "Run workflow" builds never
upload. The step runs after the GitHub Releases, so if it fails the AAB is
still on the release page for a manual upload.

One-time setup:

1. Google Cloud console (any project, e.g. the assistant's): enable the
   **Google Play Android Developer API**.
2. IAM & Admin → Service accounts → create one (e.g. `play-upload`, no
   roles needed) → Keys → Add key → JSON. A JSON file downloads.
3. Play Console → Users and permissions → Invite new users → the service
   account's e-mail → App permissions: DartLead → tick **Release to
   production, exclude devices, and use Play App Signing** and **Release apps
   to testing tracks** → Invite.
4. Paste the whole JSON file into the repository secret
   `PLAY_SERVICE_ACCOUNT_JSON`, then delete the local file.

Notes:

- "The caller does not have permission" right after setup usually means the
  new permission hasn't reached the API yet; it can take up to a day.
- Re-running the workflow for the same tag fails at this step: Play never
  accepts a versionCode twice. Release a fix with a new `npm version patch`.
- If Managed publishing is on in Play Console, the approved release still waits
  for your "Publish" click.

Updates ship via the store, so a web-only fix does not reach Android
users until a new version is published; everything server-side (RLS, RPCs,
league scoring) applies to both immediately.
