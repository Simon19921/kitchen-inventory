# Plan: the Android app, from private to the Play Store

Owner request (2026-12-21): "do a plan for the APK setup so it could be prepared before going
public." Facts checked on Google's official pages on 2026-12-21 (sources at the end). Rules change
often: re-check the sources before each stage.

## In short

| Stage | What | Who | Cost | When |
|---|---|---|---|---|
| 0 | Choose the app's permanent ID (package name) | Owner decides, Claude changes it | Free | **Before the first APK is installed** |
| 1 | Signing key, then register the app with Google (free "limited distribution" account): up to 50 phones install it normally | Owner (computer, 20 min), Claude prepares | Free | Before January 2027 |
| 2 | Make the app store-ready: delete my account, public privacy page, Play's build format, Android 16, store texts and screenshots | Claude | Free | Any time, no rush |
| 3 | Play Console account, closed test with 12+ testers for 14 days | Owner | 25 USD once | When you want the store |
| 4 | Public on Play (still invitation-only, or open to everyone) | Owner decides | — | After stage 3 |

Each stage is useful on its own and none forces the next. Stages 0 and 1 are the only ones with
a deadline.

## Why something must happen before January 2027

Google now checks who made an Android app before it installs on certified phones (almost every
Android phone sold), even outside the Play Store. Since September 30, 2026 it applies in Brazil,
Indonesia, Singapore and Thailand; Google says it goes worldwide in 2027 (news reports say
January). After that, an APK from an **unregistered** developer only installs after the phone's
"advanced flow": developer mode, a restart, a one-day wait, then a warning at each install. Every
update of an unregistered app needs that flow too. Each household member would have to go through
it once. Registering the app avoids all of it, and the free account is enough for a family.

---

## Stage 0. The permanent ID (decision for the owner)

**Done 2026-12-21** (owner's choice): the app's ID is `io.github.simon19921.kitcheninventory`.

Every Android app has a package name that can never change without uninstalling it. It was
`app.kitcheninventory.android`, a made-up name. Google gives a package name to the first developer
who registers it (or to the one whose key has most of its installs); another developer could
already use this one, and the Play Store refuses names already taken.

**Recommendation:** `io.github.simon19921.kitcheninventory`. It is based on the GitHub account you
own, the usual choice for an app without its own website, and very unlikely to be taken. **No APK
has been published yet, so changing it now costs nothing**; after the first install it means
uninstalling once.

Claude's part: change `applicationId` (the code's internal `namespace` can stay), check the build.

## Stage 1. Free registration (owner, on a computer, about 20 minutes)

1. **Make the signing key** (`android/README.md` → "Signing key"; already in your checklist,
   `docs/PHONE-TESTS.md`, "On a computer") and save its two GitHub secrets. The next build publishes the APK
   on the repo's Releases page. Keep `kitchen.jks` and its password in your password manager:
   Google's FAQ says "If you lose your signing key you won't be able to register your packages."
2. **Create a limited distribution account** in the Android Developer Console
   (developer.android.com/developer-verification → Android Developer Console). Free, no government
   ID. It needs a Google account with 2-Step Verification, a Google payments profile (for your
   legal name and address; nothing is charged) and a contact email.
3. **Register the package name**: enter it, then the key's **SHA-256 certificate fingerprint**
   (the release page shows it, under the APK: copy it from there). Google
   may ask to prove the key is yours with a small file it gives you, put in a signed APK: send me
   the file and the APK build does it.
4. **Add the phones**: each person accepts an invitation (a QR code or a link) on their phone.
   Up to 50 phones, enough for several families.

Result: the app installs and updates like any app on those phones, before and after the 2027
change. A limited account can be moved to a full one later (Google supports that direction only).

## Stage 2. Store-ready app (Claude, free, can start any time)

Things the Play Store (and Apple's App Store) require that the app doesn't have yet:

1. **Delete my account** in the app (More → Account) and on a web page without sign-in. Both
   stores require it for apps where people create an account. The app has "Leave household" and
   "Delete the household's data", but no way to delete the person's own account and email.
   Useful today too (Québec Law 25).
2. **A public privacy page** (English and French) at a fixed address, readable without signing in:
   Play asks for its link. It reuses More → Privacy's text.
3. **Play's file format**: Play takes an Android App Bundle (`.aab`), not an APK. The workflow
   builds both from the same code and key; the APK stays for direct installs.
4. **Target Android 16** (API level 36): required for new apps and updates on Play since
   August 31, 2026. Today the app targets Android 15. Claude updates it and checks the screens
   (the app already leaves room for the status and navigation bars, which Android 15 and 16 draw
   over the app).
5. **Store listing drafts** in English and French: short and full description, the 512 px icon,
   the 1024 × 500 banner, and phone screenshots (taken by the accessibility test, which already
   visits every screen). Category: Food & Drink. No ads, no purchases.
6. **Data safety answers** (a Play form), drafted from the privacy page: email and name (account),
   the household's food, recipes and lists (app features), photos sent to the AI and never kept,
   notification address; nothing sold or shared for ads; data encrypted in transit; deletion on
   request.
7. **Access for Google's reviewers**: the app is invitation-only, so the review needs a way in.
   The "Continue with my invitation" sign-in works without email: Claude would add a reviewer
   household with a code that lasts 30 days (today's codes last 7), created just before each
   submission, with instructions to paste in Play's "App access" form.

## Stage 3. Play Console and the closed test (owner, 25 USD once)

1. **Create a Play developer account**, personal, 25 USD once, with identity verification
   (government photo ID). An organization account skips the test below but needs a D-U-N-S number
   and a website, not worth it for one person.
2. **Create the app** with the stage 0 package name, fill in the store listing, Data safety,
   content rating questionnaire and target audience (Claude's drafts).
3. **App signing**: choose to **use your own key** (export it with Google's tool, steps provided
   then). The Play version and the GitHub APK then update each other, and nobody has to reinstall.
4. **Internal test first** (up to 100 people by email, no review delay): a quick check that the
   Play version installs over the APK.
5. **Closed test**: required for new personal accounts. At least **12 testers opted in for 14
   days in a row** (a tester who leaves and comes back restarts their 14 days). Testers join by
   email or a Google Group; nobody else can see or install the app. Family and friends you'd
   invite anyway count. Internal testing doesn't count toward the 12.
6. **Apply for production** after the 14 days: Google asks a few questions about the test.

While the app is in internal or closed testing, it is private: only the people on your lists can
find or install it.

## Stage 4. Public release (owner's decision)

Two different things:

- **On the store, still invitation-only.** Anyone can install the app, but only people with an
  invitation can use it. This is free and changes nothing on the server. The store page should
  say so ("by invitation"), or people leave bad reviews.
- **Open to everyone.** A different project with costs and duties (AI limits, abuse, privacy
  law, support): `docs/PLANS-M10.md` section 4. Not needed for the store.

Start with a staged rollout (for example 20 % of new installs) and watch the error log.

## What I'd do now

- Stage 0 as soon as you choose the ID (a minute of work, and free only until the first install).
- Stage 1 when you have 20 minutes on a computer, before January.
- Stage 2 items 1 and 2 (delete my account, public privacy page) are worth building anyway; the
  rest waits until you want the store.

## iPhone, for comparison

The free path stays the Home Screen app (Safari → Share → Add to Home Screen), no store. The App
Store needs the Apple Developer Program (99 USD a year), a Mac or a cloud build service, and
TestFlight for a private phase (up to 100 people on your Apple team, or up to 10,000 by email or
link after a first review; each build stops working after 90 days). Apple also often rejects apps
that are mostly a website. Details: `docs/PLANS-M10.md` section 1.

## Sources

- Android developer verification (timeline, account types, registration, advanced flow, FAQ):
  https://developer.android.com/developer-verification and its guides (limited distribution,
  full distribution, Android Developer Console, Google Play Console, FAQ).
- Closed test for new personal accounts (12 testers, 14 days):
  https://support.google.com/googleplay/android-developer/answer/14151465
- Target API level (Android 16 since August 31, 2026):
  https://developer.android.com/google/play/requirements/target-sdk
- TestFlight: https://developer.apple.com/help/app-store-connect/test-a-beta-version/overview-of-testflight/
