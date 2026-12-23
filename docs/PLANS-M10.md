# M10 plans: the bigger features after the MVP

Written 2026-12-18 at the owner's request. M10 doesn't have one fixed goal: it's a list of separate features. Each one below has its own plan, in the same form as the milestones: what it means, what it adds to the app, the steps, a "Done when" test, the cost, the risks and what only the owner can do.

The order and how feasible each one is: see [the end](#order-and-feasibility).

Rules that still apply to all of them: everything free unless the owner decides otherwise; each website's rules respected; no photos stored; no prices in the shared database; every screen in English and French; every outside service behind an interface.

---

## 1. iPhone support

### What it means
The app already installs and works on an iPhone. An iPhone user installs it with Safari → Share → Add to Home Screen. The app was built for this from the start:
- the install guide has Safari steps;
- the sign-in code works in the installed app, because an iPhone Home Screen app doesn't share Safari's sign-in;
- the screen leaves room for the notch and the home bar;
- recipe links are pasted, because iPhones don't offer "Share → Kitchen Inventory" to web apps.

"iPhone support" in the plan means **checking every feature on a real iPhone and fixing what behaves differently**, because Apple's Safari isn't Chrome. The parts most likely to differ:

| Feature | On Android (tested) | On iPhone (to check) |
|---|---|---|
| Expiry alerts | Web Push from Chrome | Works only in the Home Screen app, iOS 16.4 or later, after the user allows it from a tap. Delivery can be slower; it stops if the app is removed from the Home Screen |
| Camera | Opens the camera | Opens the camera or the library; photos may be HEIC (Safari reads them, so the app's resizing should work: to confirm) |
| Sharing a recipe page | Share → Kitchen Inventory | Not offered by Apple to web apps. Today: copy the link, paste it. Possible improvement: an Apple **Shortcut** ("Send to Kitchen Inventory") in the share sheet that opens the app on the page (free, no App Store) |
| Offline | Works | Works in the Home Screen app; Safari may clear a site's data after weeks without use in Safari itself, but not in a Home Screen app |
| Keyboard and scrolling | Fine | The keyboard can cover fields at the bottom; pull-to-refresh in Recipes may compete with Safari's bounce |
| Updates | Automatic | Automatic (the app checks at each start); sometimes needs the app closed and reopened |

### What it adds
- Everything works the same on that iPhone, including morning expiry alerts.
- A one-tap "Send to Kitchen Inventory" from Safari's share sheet, through the Shortcut.
- Confidence for later: if the app is ever opened to others, half of them will be on iPhones.

### Steps
1. **Checklist on the iPhone** (the iPhone user, about 20 minutes, guided list in `docs/PROGRESS.md`). Install, sign in with the code, scan a fridge photo (camera and library), typed change, Recipes, "Found one?" with a pasted link, shopping list live with the Android phone, offline, Price Check, export.
2. **Alerts on iPhone:** turn them on, then **Send a test now**. Then wait for a morning alert.
3. **Fix what fails.** Likely small CSS or input fixes, tested here in Playwright's iPhone mode (WebKit, the engine Safari uses). The real phone stays the final test.
4. **Optional: the Shortcut.** A shared iCloud link to a Shortcut that takes the page's link and opens `…/recipes/link?url=…` in the installed app. Steps in the app's help, in English and French.
5. **If alerts are unreliable on iPhone** (Spec plan B): a morning email digest of what expires soon, using the existing Brevo account (free, 300 a day). Store apps (Capacitor and TestFlight, 99 USD a year) only if the owner wants the App Store; see the store notes in `docs/BACKLOG.md`.

**Done when:** on the iPhone, the checklist passes, a morning alert arrives, and a photo scan works from both the camera and the library.

**Cost:** free. **Effort:** small (a day), most of it the owner's phone time. **Risk:** Apple's web push is the one part we can't control; the email digest is the fallback.

**Needs the owner:** the iPhone (iOS 16.4 or later) and about 20 minutes with it, twice (check, then re-check after the fixes).

---

## 2. One person in several households

Built and live. The plan is in [`archive/PLANS-M10-built.md`](archive/PLANS-M10-built.md).

## 3. AI on the PC

### What it means
Today the photos, typed changes and recipe ideas go to Google's Gemini. This feature would run a **free AI model on the owner's own computer** (for example with Ollama, a free program) and let the app use it instead of Google, or when Google's free limits run out. The Spec lists it as a "later option" that keeps the app free if Google changes its free plan.

### What it adds
- **Privacy:** photos and the inventory never leave the house.
- **No daily limit from Google:** only the PC's speed.
- **A backup** if Google ends or shrinks its free plan.

### What it implies
- **The PC must be on and connected** whenever someone scans a photo or asks for recipes. When it's off, the app would fall back to Google automatically, or say "the kitchen PC is off".
- **The app must reach the PC from outside the house.** This means a free Cloudflare Tunnel (the owner already has Cloudflare): a small program on the PC, locked to the app's server with a secret, never open to the internet.
- **Slower and less accurate.** A model that reads fridge photos and runs on a home PC is much smaller than Gemini:
  - one photo would take 10 to 60 seconds without a good graphics card, instead of about 5;
  - from experience, it recognizes fewer items.
  - The AI eval measures this on the 19 golden photos before deciding anything.
- **Hardware:** 16 GB of memory at least. A recent graphics card (NVIDIA with 8 GB or more) makes it practical.

### Steps
1. Measure first: install Ollama and a vision model (Gemma 3 or Qwen2.5-VL) on the PC, and run the AI eval against it (one command). Compare with Gemini on the same photos, sentences and recipe cases.
2. If good enough: an `OllamaProvider` behind the existing AI interface, a Cloudflare Tunnel with an access secret, and a setting "Use the kitchen PC when it's on".
3. Automatic fallback to Google when the PC doesn't answer within a few seconds.

**Done when:** with the PC on, a photo scan and a recipe request work without Google (checked in the server log). With the PC off, they still work through Google.

**Cost:** free, except the PC's electricity. **Effort:** medium, plus the owner's PC setup (about an hour, guided). **Risk:** quality and speed. Step 1 decides whether it's worth it.

**Needs the owner:** the PC's specs (memory, graphics card), installing Ollama and the tunnel program (guided), and deciding after the measurement.

**My view:** not needed now. Google's free plan covers this household with room to spare. Worth doing if Google's free plan shrinks, or if privacy matters more than speed.

---

## 4. Opening the app to everyone

> **Updated 2026-12-21:** the full public-release plan (costs by number of households, paid AI, making money, stores, marketing, similar apps, laws) is in [`docs/PLAN-PUBLIC.md`](PLAN-PUBLIC.md). This section stays as the short version.

### What it means
Today the app is **invitation only**: only people the owner (or a member) invites can create or join a household. "Opening it" means anyone with the link could sign up and create a household. This turns a family app into a **public product**, with obligations and costs that don't exist today.

### What it implies
| Area | Today (private) | Open to everyone |
|---|---|---|
| **AI** | One free Google key shared by a few households | Hundreds of households would use up the free daily quota by noon. Also, Google's free plan lets Google use the content, and isn't offered in Europe or the UK. Needs: each household brings its own free key (`docs/BACKLOG.md`, option B), or the paid plan (a fraction of a cent per request, paid by the owner or charged) |
| **Abuse** | Invited people only | Bots creating accounts to use the AI: needs a free CAPTCHA (Cloudflare Turnstile, supported by Supabase), sign-up limits, and watching usage |
| **Law (Québec Law 25, Canada's PIPEDA)** | A family app | A **privacy policy**, a person in charge of privacy, consent, saying that photos go to Google in the US, an assessment before sending data outside Québec, deleting an account on request (the app has "delete the household's data"; it would need "delete my account" too) |
| **Terms and support** | None needed | Terms of use, a support email, answers to users |
| **Email** | Brevo, 300 a day | Enough for about 100 sign-ups a day; more costs money |
| **Database** | Free plan, 500 MB, no backups | Fine for hundreds of households; backups become essential (plan 5) |
| **Recipe sites and stores** | Private use | Same rules, now public: no reading of sites that forbid it (already the case) |
| **The GitHub repo** | Public since 2026-12-19, code only; the fridge photos are in the private repo | The same |

### What it adds
- Anyone can install the app from the link and start their own household, without an invitation.
- Optional later: the app stores (see `docs/BACKLOG.md`: Google 25 USD once, Apple 99 USD a year).

### Steps (only if the owner decides to open it)
1. **Each household brings its own free AI key** (Settings → AI key, stored encrypted, a guide with screenshots), or the owner's paid plan with a budget cap.
2. "Delete my account", a CAPTCHA on sign-up, limits per new account.
3. Privacy policy and terms (English and French) and a support email, with a short Law 25 checklist. A lawyer's review is recommended before charging anyone.
4. Monitoring: a weekly usage summary to the owner.
5. A sign-up switch (invitation only ↔ open), so it can be closed again at any time.

**Done when:** a stranger can sign up from the link, use the app with their own limits, and delete their account. The owner's household is unaffected.

**Cost:** free with "bring your own key"; otherwise the AI cost per household (well under 1 USD a month each). **Effort:** large, mostly policy and safety rather than features. **Risk:** legal and abuse, not technical.

**Needs the owner:** the decision itself, the AI choice, and the policies (I can draft them).

**My view:** not now. It's a different project (a product), and nothing in the app needs it. A middle step costs nothing: invite more families, each as its own household.

---

## 5, 6, 6b, 6c. Backups, barcodes, member rights, settings in sections

Built and live. The plan is in [`archive/PLANS-M10-built.md`](archive/PLANS-M10-built.md).

## 6d. Recipes from websites: more ideas (owner request 2026-12-19, for later)

Built on 2026-12-19: paste a recipe's text, share selected text from Chrome, a photo of a recipe, Paste the copied link, and saved links opening without AI. Other ideas, best first:

| Idea | What it gives | Effort | Cost | Notes |
|---|---|---|---|---|
| **Edit a saved recipe** | Fix an amount or a step the AI read wrong (more likely from a photo), add a note ("less salt") | Medium | Free | Built 2026-12-19, live |
| **Metric or as written** | A switch on a card: cups and ounces (Allrecipes, Budget Bytes) shown in mL and g | Small–medium | Free | Built 2026-12-19, live: volumes to mL, weights to g, °F to °C; volume is never turned into weight |
| **Two or three photos for one recipe** | A recipe on two pages, or the front and back of a card, in one request | Small | Free (one photo request each) | Built 2026-12-19, live |
| **A recipe from a video** | Paste a YouTube cooking video's link: Gemini can watch public YouTube videos | Medium | Free today, in preview | Checked 2026-12-19 (Gemini docs, video understanding and pricing pages): YouTube links are "in preview and available at no charge. Pricing and rate limits are likely to change"; free tier "can't upload more than 8 hours of YouTube video per day", public videos only; "All Gemini models can process video data" and video input is free on the Flash-Lite free tier. A video costs about 100 tokens a second (about 60,000 for a 10-minute video), much more than a page; clipping and a lower frame rate can cut it. Not built: owner, 2026-12-19, "wait until the YouTube feature leaves preview" |
| **"Send to Kitchen" for computers** | A bookmark that reads the recipe data the page publishes for search engines (schema.org) in your own browser and opens the app with it: exact amounts, no AI needed to read | Medium | Free | Works well on a computer; on Android, bookmarks run only by typing their name in the address bar. Owner's call: it reads the page in the person's browser, not from our server |
| **Android app wrapper** | "Use this recipe" on any page opened inside the app | Medium–large | Free by APK, or 25 USD on Google Play | Built 2026-12-19 as a free APK (owner: "Do this for free"): `android/`, see its README. No Google Play listing |
| **Ask about the recipe** | "Can I replace the cream?" on a card, answered with what you have | Small | One recipe request | Built 2026-12-19 (its own small function, not the recipe chat: the answer is a few lines, not recipes) |

## 7. Smaller ideas

Built and live. The plan is in [`archive/PLANS-M10-built.md`](archive/PLANS-M10-built.md).

## Order and feasibility

| # | Feature | Feasible now? | Effort | Cost | Value for this household | Waiting on |
|---|---|---|---|---|---|---|
| 1 | **One person in several households** | Yes | Medium | Free | Medium (family, cottage) | Live since 2026-12-18 |
| 2 | **Automatic backups** | Yes | Small | Free | High: protects everything | Live since 2026-12-18 |
| 3 | **iPhone check and fixes** | Yes | Small | Free | High: one user is on iPhone | The iPhone, 20 minutes |
| 4 | **Smaller ideas** (running low, tick off after groceries, cooking mode, scaling, waste count) | Yes | Small each | Free | High, used every day | The owner's picks |
| 5 | **Barcode scanning** | Yes | Small–medium | Free | Medium–high for pantry items | Live since 2026-12-18 |
| 6 | **AI on the PC** | Measure first | Medium | Free | Low today (Google's free plan is enough) | The PC's specs, an hour of setup |
| 7 | **Opening to everyone** | Possible, not advised now | Large | Free to some cost | None for the household | A product decision |
| — | Android app wrapper (its own browser inside the app) | Possible | Medium | Free by APK, 25 USD once on Google Play | Low–medium: the app could read the page open in its browser and offer "Use this recipe" | A product decision |
| — | App stores | When opening up | Medium | 25 USD once + 99 USD a year | Low while the web app works | A product decision |

**Android wrapper (owner question, 2026-12-19: "If it were a native Android app, it would work?").** A web app can't read the address of the page open in Chrome (each site is kept apart from the others), and neither can an Android app that opens Chrome inside it (a Custom Tab, or the Trusted Web Activity that wraps a web app): those pages still belong to Chrome. An app with its **own** browser view (a WebView, for example with Capacitor) can: it could show "Use this recipe" over any recipe page. The costs: a second build to maintain beside the web app, installing outside the Play Store (allow "unknown apps") or a 25 USD Play developer account, updates that no longer arrive by themselves, and some sites behave differently in a WebView. Today, Share → Kitchen and "Paste the copied link" do the same for free. **Built 2026-12-19 (owner: "Do this for free"):** a WebView app with no libraries (`android/`), installed from a GitHub release. Other sites open in its own browser, whose **Use this recipe** reads the page on the phone (the selected text, the schema.org Recipe the page publishes, or its text) and opens Add a recipe with it. It loads the live site, so web updates still arrive by themselves; only a change to the shell needs a new APK. Web push alerts and Export data don't work in a WebView (update 2026-12-19: the app now saves the file itself and shows its own alerts, planned on the phone).

**Suggested order:**
1. **Several households:** live since 2026-12-18.
2. **Backups:** live since 2026-12-18.
3. **iPhone check:** whenever the iPhone is at hand.
4. **Smaller ideas:** two or three of the owner's choice.
5. **Barcodes:** live since 2026-12-18.
6. **AI on the PC:** only if Google's free plan changes.
7. **Opening to everyone:** a separate decision, later.

---

## Open question for the owner (2026-12-19, night)

9. **A recipe from a YouTube video** (plan 6d). Gemini can watch a public YouTube cooking video and write its recipe card, free today. But Google marks it as a preview whose "pricing and rate limits are likely to change", and one video uses much more AI than a recipe page (the docs say about 100 tokens a second: about 60,000 for 10 minutes). Build it now (one of the 40 recipe requests per video, with a note that it may stop if Google changes the free plan), or wait until it leaves preview?
   **Owner, 2026-12-19: wait until the YouTube feature leaves preview.** Not built; re-check Google's video docs (the "Preview" note and the free-tier limits) before M10's next free-tier review, and build it then if it is out of preview and still free.
