# Kitchen Inventory for Android

A small Android app around the live web app (https://kitchen-inventory.simon-charbonneau.workers.dev/).
It shows the same app, so every web update reaches it without reinstalling. It adds one thing
the web app can't do: **Use this recipe** on any page opened from the app.

Free: it is installed from a download (no Google Play listing, which costs 25 USD once). The
steps toward Google's 2027 developer registration and the Play Store: `docs/PLAN-ANDROID-RELEASE.md`.

## What it does

- Opens the web app full screen. Sign in with your email code as usual (the app keeps its own
  sign-in, separate from Chrome's).
- Any other site (a recipe link, Recipes → search in the browser, a Google result) opens in the
  app's own browser, with **Close**, **Browser** (open the page in your browser) and
  **Use this recipe** at the bottom.
- **Use this recipe** reads the page on the phone and opens Recipes → Add a recipe with it. It
  takes, in order: the text you selected (at least 150 characters), the recipe the page
  describes for search engines (most recipe sites: title, servings, times, ingredients and steps),
  or the page's text. The AI reads that text (one recipe request), and the card's source is the
  page. A page you saved already opens without the AI. The page itself is not sent to the app's
  server: only that text and the page's address.
- Touch and hold the app's icon: **Shopping list**, **Take photos**, **Type a change** (the same as the
  installed web app; kept the same by a test).
- Share → Kitchen Inventory from Chrome or any app sends a link or a recipe's text, like the
  installed web app.
- Photo buttons: Take a photo opens the camera; the others open the phone's photo picker.
  Photos taken in the app stay in its private cache and are deleted when the app is closed or
  starts again. The barcode scanner works (camera asked the first time).
- Share the shopping list opens the phone's share sheet.
- **Export data** (More → Privacy) opens the phone's **Save to** screen (Downloads, Drive…); the
  app says when the file is saved.
- **Cooking mode** keeps the screen on (the app does it: the WebView has no Wake Lock), and a
  finished step timer beeps and vibrates.
- **No connection**: once opened online, the app opens offline with its last saved screens (like
  the installed web app). The very first opening without a connection says so, with **Try again**.
- **Paste the copied link** (Add a recipe) reads a link copied in Chrome or any app. Only the
  app's own page can ask for it (not the Google frame inside it), and only when it is tapped.

- **Expiry alerts** (More → Expiry alerts → Turn on alerts): Android's WebView can't receive web
  push, so the app shows the alerts itself. Each time it is open, the page plans the morning
  alerts of the next two weeks from the inventory and hands them to the app, which shows each one
  at the chosen time (Android may move it by a few minutes to save battery), even when the app is
  closed and after the phone restarts. Food names and dates stay in the app's private storage.
- **Crash capture**: when the app's own Java code crashes (or the WebView's render process dies,
  which would otherwise close the app silently), one short line is saved on the phone: the
  root cause's class name, up to 3 code locations (`File.java:line`) and the app version. Never
  the error's message (it can hold personal data). Only the latest one is kept, in the app's
  private storage (no backup). The web page reads it at the next start through the app's bridge
  (`lastCrash`, `clearCrash`), sends it to the server's error log and clears it. Android still
  shows and records the crash as usual. If the page's render process dies, the app starts the
  screen again (once; a second death within 30 seconds closes the screen instead).

## What it doesn't do

- **Alerts follow what the app last saw**: food added or used on another phone counts once this
  app is opened again (for a person in several households, the other households' food is read
  when the app opens online, and each alert says where the food is). The app installed from Chrome
  (web push) doesn't have this limit; turning alerts on in both gives two alerts.

## Install on the phone (owner)

1. On the phone, open https://github.com/Simon19921/kitchen-inventory/releases/tag/android
   (public, no sign-in needed) → `kitchen-inventory.apk`.
2. Open the downloaded file. Android asks to allow installing apps from Chrome (or Files): allow
   it for that app, then Install. Play Protect may say it doesn't know the app: choose
   "Install anyway" (it is unknown because it isn't on Google Play).
3. Open **Kitchen Inventory** and sign in.

To update: download the new APK from the same release and install it over the old one (the data
stays: it is in your household's account).

## How it is built

- `app/src/main/java/…`: `MainActivity` (the web app, and its bridge for the page), `BrowserActivity` (other pages and Use this
  recipe), `PhotoProvider` (camera photos, cache only), `Links` (the app's address and screens),
  `Screens` (status bar and keyboard space, other apps), `App` and `Crashes` (the crash capture).
- `app/src/main/assets/recipe-reader.js`: what Use this recipe reads in the page. Its tests run
  with the web app's (`apps/web/src/androidReader.test.ts`).
- No libraries: the Android platform only. Java 17, Android Gradle Plugin 8.7, Android 8.0 and
  newer (minSdk 26), target Android 15.
- GitHub Actions builds it (`.github/workflows/android.yml`) when `android/` changes: an artifact
  on every branch, and on main the **Android app** release with the APK.

### Signing key

An app can only be updated by an APK signed with the same key. The key is in two GitHub secrets,
`ANDROID_KEYSTORE_BASE64` (the PKCS12 key store, alias `kitchen`) and `ANDROID_KEYSTORE_PASSWORD`
(the same password for the store and the key). It is not in the repository. Without the secrets,
the workflow makes a test build with a throwaway key, and nothing is published.

To make the key (once), on a computer with Java (free: https://adoptium.net, Temurin 21 LTS).
Windows PowerShell:

```powershell
cd $HOME\Desktop
keytool -genkeypair -keystore kitchen.jks -storetype PKCS12 -alias kitchen -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Kitchen Inventory"
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Desktop\kitchen.jks")) | Set-Clipboard
```

(Mac: the same `keytool` line in Terminal, then `base64 -i kitchen.jks | pbcopy`.) Then GitHub →
Settings → Secrets and variables → Actions → **New repository secret**: `ANDROID_KEYSTORE_BASE64`
(paste) and `ANDROID_KEYSTORE_PASSWORD` (the password typed for keytool). Keep `kitchen.jks` and
its password in a password manager, then delete the file from the computer: GitHub never shows a
secret again, and only this key can sign updates.

If the key is lost: make a new one, then uninstall the app once and install the new APK.

### Build on a computer

Needs the Android SDK (Android Studio) and Gradle 8.11:

```bash
cd android
gradle assembleRelease    # debug-signed unless ANDROID_KEYSTORE is set
```
