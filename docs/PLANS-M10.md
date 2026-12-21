# M10 plans: the bigger features after the MVP

Written 2026-12-18 at the owner's request. M10 doesn't have one fixed goal: it's a list of separate features. Each one below has its own plan, in the same form as the milestones: what it means, what it adds to the app, the steps, a "Done when" test, the cost, the risks and what only the owner can do.

The order and how feasible each one is: see [the end](#order-and-feasibility).

Rules that still apply to all of them: everything free unless the owner decides otherwise; each website's rules respected; no photos stored; no prices in the shared database; every screen in English and French; every outside service behind an interface.

---

## 1. iPhone support

### What it means
The app already installs and works on an iPhone. The second member of the owner's household uses it: Safari → Share → Add to Home Screen. The app was built for this from the start:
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
- Everything works the same on the second member's iPhone, including morning expiry alerts.
- A one-tap "Send to Kitchen Inventory" from Safari's share sheet, through the Shortcut.
- Confidence for later: if the app is ever opened to others, half of them will be on iPhones.

### Steps
1. **Checklist on the iPhone** (owner and the second member, about 20 minutes, guided list in `docs/PROGRESS.md`). Install, sign in with the code, scan a fridge photo (camera and library), typed change, Recipes, "Found one?" with a pasted link, shopping list live with the Android phone, offline, Price Check, export.
2. **Alerts on iPhone:** turn them on, then **Send a test now**. Then wait for a morning alert.
3. **Fix what fails.** Likely small CSS or input fixes, tested here in Playwright's iPhone mode (WebKit, the engine Safari uses). The real phone stays the final test.
4. **Optional: the Shortcut.** A shared iCloud link to a Shortcut that takes the page's link and opens `…/recipes/link?url=…` in the installed app. Steps in the app's help, in English and French.
5. **If alerts are unreliable on iPhone** (Spec plan B): a morning email digest of what expires soon, using the existing Brevo account (free, 300 a day). Store apps (Capacitor and TestFlight, 99 USD a year) only if the owner wants the App Store; see the store notes in `docs/BACKLOG.md`.

**Done when:** on the iPhone, the checklist passes, a morning alert arrives, and a photo scan works from both the camera and the library.

**Cost:** free. **Effort:** small (a day), most of it the owner's phone time. **Risk:** Apple's web push is the one part we can't control; the email digest is the fallback.

**Needs the owner:** the iPhone (iOS 16.4 or later) and about 20 minutes with it, twice (check, then re-check after the fixes).

---

## 2. One person in several households

> **Built and live 2026-12-18** (branch `m10-households`). See `docs/PROGRESS.md`. One change from this plan: alerts stay one notification per morning, naming each item's household.

### What it means
Today a person belongs to exactly one household; the database enforces it. With this feature, one person can be in several, for example:
- their own household and their parents' (to help with the parents' shopping list, or check what's in their fridge);
- a cottage or a second home with its own fridge;
- a family member helping someone else's household set up.

Each household stays completely separate: its own inventory, list, recipes, stores, AI limits and members. The person switches between them.

### What it adds
- **Switch household** at the top of Home, and in More → Household: the list of your households, with a check mark on the one shown.
- **Join another household** with an invite, without leaving yours.
- **Create another household**, for a cottage, for example.
- Morning alerts for the items expiring in each household, with the household's name when you have more than one.
- Leaving or deleting one household doesn't touch the others.

### Design
- **Database:** remove the "one household per user" rule and allow at most 5 households per person. The security rules don't change: they already check membership for each household, so being in two households gives access to exactly those two.
- **Which household is shown is chosen on each phone**, and every request says which household it's for. Two phones of the same person can show different households without mixing anything (the AI limit, the recipe ideas and the export always go to the household on screen). The server checks that the person is a member of that household every time.
- **Functions that today find "your household":** joining, leaving, deleting, the AI limits, recipe ideas, links, photos, typed changes. Each takes the household explicitly. Until the app sends it, a person with only one household keeps working as before, so the update is safe while phones reload.
- **Joining a second household:** the same invite link and code as today. Creating another household doesn't need the one-time "Share the app" code once the person already belongs to a household (they were already invited once); still at most 5.
- **The app:** a household list loaded at sign-in, the current household remembered on the phone, and everything (inventory, list, recipes, live updates, caches) reloaded on switch. Each household's data is already cached under its own key.
- **Alerts:** one morning notification per household with items expiring, named when there are several.

**Done when:** a person in two households switches between them, and each shows only its own inventory, list and recipes. A change in one doesn't appear in the other. The database tests show a member of A only (not B) still can't read B. Leaving A keeps B.

**Cost:** free. **Effort:** medium: database, five functions, app screens, tests. **Risk:** touching who sees what, so every function and rule gets a database test (member of A only, member of both, member of neither).

**Needs the owner:** nothing to build it (owner OK 2026-12-18: "assuming you can do it on your own, do so"). Merging it needs the owner's OK, then a phone check.

---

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
| **The GitHub repo** | Private, holds the owner's fridge photos | Stays private (the photos and the store address near home) |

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

## 5. Automatic backups (new, recommended)

### Why it matters
Supabase's free plan keeps **no backups** (`docs/SERVICES.md`). If something went wrong (a bad deletion, a mistake in a migration, the project paused and lost), everything would be gone except what someone exported by hand.

### What it adds
- A copy of the whole database every week, kept for 90 days, encrypted with a passphrase only the owner knows.
- A written restore procedure, tested once on the local stack.
- Nothing changes in the app itself.

### Steps
1. A weekly GitHub Actions job (about 1 minute a week, about 4 of the 2,000 monthly minutes):
   - dumps the database with `supabase db dump`, using the same password as the deploy;
   - encrypts the copy with the owner's passphrase (`age`, a standard tool);
   - keeps it as a private artifact for 90 days.
2. A restore script, tested on the local stack with a real backup.
3. A note in the README: where backups are, how to restore.

**Done when:** a backup from the live project restores into the local stack with every household's data.

**Cost:** free. **Effort:** small (half a day). **Needs the owner:** one new GitHub secret, `BACKUP_PASSPHRASE`, made up and kept somewhere safe (a password manager). Without it a backup can't be opened.

---

## 6. Barcode scanning (new, useful)

### What it adds
For pantry items with a barcode (cans, boxes, sauces, cereal), point the camera at the barcode: the app fills in the name, brand, category and size. It's faster and more exact than a photo of a shelf, and uses **no AI request**.

### How
- The phone's camera reads the barcode in the app. Chrome on Android has a built-in reader; Safari on iPhone needs a small free library (`zxing-wasm` or similar), loaded only on that screen.
- **Open Food Facts** looks up the product. It's a free, open food database whose API is meant for apps like this (open licence, attribution required, an honest app name in each request). Québec products are well covered; store brands less so.
- Unknown barcode: the app asks for the name once. Optionally, the household's own barcodes are remembered (no prices).

**Done when:** scanning 10 pantry items adds 8 or more with the right name, without typing.

**Cost:** free. **Effort:** small to medium. **Needs the owner:** allowing the Open Food Facts host in the cloud environment's network settings (a one-time approval), and an OK to build.

---

## 6b. Member rights (owner request 2026-12-18)

### What it means
Today a household has one owner and members who can do everything except remove people or delete the household. The owner wants levels: someone with the same rights as the owner without being the owner, and people who can ask for recipes without changing the settings or the inventory. The owner (or a manager) can also rename members.

### The levels
| | Owner | Manager | Member | Recipes and list |
|---|---|---|---|---|
| See the inventory, the list, recipes | ✓ | ✓ | ✓ | ✓ |
| Ask for recipes, save, star, "Don't suggest again" | ✓ | ✓ | ✓ | ✓ |
| Use the shopping list (add, tick, remove) | ✓ | ✓ | ✓ | ✓ |
| Change the inventory: add, edit, remove, scan photos, typed changes, "I made it" | ✓ | ✓ | ✓ | — |
| Household settings: name, diet, food-name language, recipe sites, stores | ✓ | ✓ | — | — |
| Invite people, share the app, change levels, rename and remove members | ✓ | ✓ (never the owner) | — | — |
| Delete the household, hand over ownership | ✓ | — | — | — |

- **Fixed levels, not one switch per right:** four choices with one line each are easy to understand on a phone; switches per right can come later if a real need shows up.
- **Nobody loses anything on the day it ships:** today's members become **managers** (they can already change settings and invite). New people join as **members**; the owner or a manager changes it after.
- **Handing over ownership:** the owner picks another member, who becomes owner; the old owner becomes manager. There is always exactly one owner.
- **Renaming:** a name chosen for this household only (the person may be in other households under their own name). Owners and managers can rename anyone; the name falls back to the person's own name when cleared.
- **Each person's own settings** (their language, alerts, color, leaving) never depend on the level.

### How it shows
- More → Household: each member shows their name and level. An owner or manager taps a member to open a small panel: the name field, the four levels as a choice with one line each, Remove. The owner also sees "Make owner".
- "What can each level do?" opens the table above.
- What a level can't do is hidden or greyed with one line saying why ("Only the owner or a manager can change this"). For example, a "Recipes and list" person sees no Add or Scan button and the inventory without edit buttons.

### Rules in the database (the app only hides buttons; the server decides)
- `household_members.role` becomes owner, manager, member or recipes, and `household_members.display_name` is the name for this household.
- Helper functions `can_edit_inventory(household)` and `can_manage_household(household)` replace "is a member" in the write rules: inventory (add, change), household settings, recipe sites, stores, invitation codes.
- The photo and typed-change limits are taken only for people who can change the inventory (`use_ai_quota`), so a "Recipes and list" person can't use the AI to change the inventory.
- New functions `set_member_role` and `set_member_name` check the caller's level; a manager can never change or remove the owner; only the owner can hand over ownership.

**Done when:** each level can do exactly what the table says, checked by database tests (allowed and refused for each level) and app tests for what each level sees.

**Cost:** free. **Effort:** medium.

---

## 6c. Settings in sections (owner request 2026-12-18: "one big page... finding something is getting harder")

**Today.** More is one long page (about 18 phone screens) with every card open: household, preferences, recipes, stores, alerts, sharing, privacy, account.

**Plan.** More becomes a short menu: one row per section, each with an icon, its name and what is set now, so most questions are answered without opening anything. A row opens the section on its own page, with a back arrow to the menu. Rows are grouped like Android's own settings:

| Group | Row (page) | What the row shows | Inside |
| --- | --- | --- | --- |
| Shared with your household | **Household** (`/more/household`) | "Our home · 2 members" | Members and their **Manage** panel, invite, rename, leave; your other households; Share the app (owner and managers) |
| | **Food and recipes** (`/more/food`) | "Food names: English · vegetarian" | Language of food names, dietary preference, recipe sites, hidden recipes |
| | **Stores** (`/more/stores`) | "3 stores" | The household's stores |
| Just for you | **Language, color and units** (`/more/look`) | "English · Blue · Metric" | App language, color, units |
| | **Expiry alerts** (`/more/alerts`) | "On for this phone" / "Off on this phone" | Alerts on this phone, time, days before |
| You and your data | **Privacy and your data** (`/more/privacy`) | | What is kept, export, delete |
| | **Account** (`/more/account`) | the email, or "Guest, no email" | Email, sign out |

- The offline notice shows on the menu and on every section.
- Links into settings go straight to their section: the household name on Home → Household; "See the invitation" → Household; Price Check without stores → Stores.
- The back arrow always returns to the menu, even when a section was opened from a link.
- Nothing about each card changes: same cards, same wording, same rules by level. Members who can't change a section still see it (read-only, with the existing note).
- Design review (frontend-design skill): plain row names ("Language, color and units", not "Preferences"); one card per group with divided rows; group headings only where they tell who a setting is for; no repeated title inside a section page; summaries keep the app's existing " · " separator for consistency.
- Why pages rather than folding sections (accordions): one thing on screen at a time, the phone's back gesture works, a link can open a section, and each page stays short. Search isn't needed with 7 rows.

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

## 7. Smaller ideas (owner, 2026-12-18: "implement them all"; the first six are built)

| Idea | What it gives | Effort |
|---|---|---|
| **Running low → shopping list** | Marking milk, eggs or butter as used up (or "running low") offers to add it to the list; a "regulars" list re-adds weekly basics | Built 2026-12-18 (m10-next) |
| **Tick off bought items after a groceries photo** | After a groceries scan, items on the list with the same name are ticked off (already in the backlog) | Built 2026-12-18 (m10-next) |
| **Cooking mode** | Big text, screen kept awake while cooking (Wake Lock, supported by both phones); since 2026-12-19 every step on one page, ticks and step timers | Built 2026-12-18 (m10-next), redone 2026-12-19 (night-work) |
| **Scale a recipe** | 2, 4, 6 servings: amounts adjust, and so does "what is missing" | Built 2026-12-18 (m10-next) |
| **What we threw away** | A "thrown out" button next to "used up"; a monthly line on Home ("3 items thrown out this month, 21 used") to see progress on the app's goal, waste less | Built 2026-12-18 (m10-next) |
| **Week plan** | Pick suppers for the week from ideas and favorites; their missing items go on the list at once. **Plan with the AI** fills chosen days and meals from the inventory, with leftovers for workday lunches | Built 2026-12-19 (ui-polish; generator live since 2026-12-19) |
| **Morning email digest** | The expiry alert by email, for anyone without notifications (also the iPhone fallback) | Not built: owner, 2026-12-19, "just notifications is enough" |
| **Receipt photos** | On hold (owner, 2026-12-17): see `docs/BACKLOG.md` | Medium |

---

## Order and feasibility

| # | Feature | Feasible now? | Effort | Cost | Value for this household | Waiting on |
|---|---|---|---|---|---|---|
| 1 | **One person in several households** | Yes | Medium | Free | Medium (family, cottage) | Live since 2026-12-18 |
| 2 | **Automatic backups** | Yes | Small | Free | High: protects everything | Live since 2026-12-18 |
| 3 | **iPhone check and fixes** | Yes | Small | Free | High: the second user is on iPhone | The iPhone, 20 minutes |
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

## Open questions for the owner (2026-12-18, after the whole-app review)

Answered by the owner on 2026-12-18; what was done is noted after each.

1. **Shopping list language.** Owner: yes. **Built** (branch `m10-next`): recipe ingredient names follow the household's language when it differs from the person's, so Add missing puts lines in the inventory's language.
2. **Changing the household's language.** Owner: yes. **Built** (`m10-next`): the change offers to translate the saved names (inventory, list, regulars) in one AI request, each new name checked before renaming.
3. **Removed items deleted for good after 7 days** (owner: "a week max"; the mark is for live updates on the other phones and for Undo). **Live.**
4. **Backups** (plan 5). Owner asked what it is for. Answer: Supabase's free plan keeps no copy of the database. The backup would be a weekly encrypted copy of the whole database (inventory, lists, recipes, households) kept 90 days in GitHub. It protects against a mistaken deletion (a household deleted by accident), a bad update, or losing the Supabase project (a free project paused and never restored). Only your passphrase opens it. **Done:** the owner added `BACKUP_PASSPHRASE`; the weekly encrypted backup is live since 2026-12-18 (restore tested on the local stack, see DECISIONS "Weekly backup").
5. **Smaller ideas** (plan 7). Owner: "implement them all". **Built** (`m10-next`): servings, cooking mode, running low, why an item leaves with a monthly count, regulars, the list ticked after a groceries photo.
6. **Barcodes** (plan 6). Owner asked what it is. Answer: scan the barcode on a package with the phone's camera, and the product's name, brand and size come from Open Food Facts, a free shared food database, with no AI request. Useful for packaged food the photo can't read well. **Done:** built and live since 2026-12-18 (Open Food Facts, no AI request).
7. **iPhone** (plan 1). Owner: "Hein?" Answer in plain words: the app is made for Android first. To make sure it also works on an iPhone, someone with an iPhone needs about 20 minutes to install it from Safari and follow a short list of steps (sign in, photo, alerts, recipes), then tell me what looked wrong. *Without it: iPhone fixes wait.*
8. **Phone checks.** Owner: "I'll validate this later, give me concrete detailed steps". **Done:** [`docs/PHONE-TESTS.md`](PHONE-TESTS.md).

## Open question for the owner (2026-12-19, night)

9. **A recipe from a YouTube video** (plan 6d). Gemini can watch a public YouTube cooking video and write its recipe card, free today. But Google marks it as a preview whose "pricing and rate limits are likely to change", and one video uses much more AI than a recipe page (the docs say about 100 tokens a second: about 60,000 for 10 minutes). Build it now (one of the 40 recipe requests per video, with a note that it may stop if Google changes the free plan), or wait until it leaves preview?
   **Owner, 2026-12-19: wait until the YouTube feature leaves preview.** Not built; re-check Google's video docs (the "Preview" note and the free-tier limits) before M10's next free-tier review, and build it then if it is out of preview and still free.
