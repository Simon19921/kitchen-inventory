# Plan: a public release (draft, 2026-12-21)

The owner asked, on 2026-12-21, what it would take to open the app to the public with hundreds of users. The questions were:
- How to scale the services and make money.
- Whether paid AI gives better results.
- Crash reports and a support or feedback option.
- Costs for Android and iPhone at different numbers of users.
- How to market the app.
- Which similar apps already exist, how many downloads they have, and which of their features are worth adding.
- What stops others from copying the code in the public GitHub repo.

This document gathers the answers into one plan. **Nothing here is decided.** It is information so the owner can decide. The app stays invitation-only until the owner says otherwise (`docs/PLANS-M10.md` §4).

Prices and rules change often. Every figure has a source and a date (end of this document). An **estimate** is marked as one. Where sources disagree, both are given.

---

## 1. Summary

| Question | Short answer |
|---|---|
| Can the app handle hundreds of households? | Yes, with paid plans. The code doesn't change much: the cost is mostly AI, then the database. |
| What would it cost? | About **US$0** for 10 households, about **$45–60 a month** for 100, **$80–160** for 500 and **$145–310** for 1,000. The lower number in each range is a freemium model, where only paying households use the AI freely. See §5. |
| Can it pay for itself? | Yes, if about **10 % of households** pay about C$4 a month. Break-even is around 500 households at 10 %, or about 5,000 at 5 %. These are estimates (§7). |
| Does paid AI give better results? | Text and recipes are already right in the evals (23/23 and 20/20). Photos would gain the most from a bigger model, which only the paid plan offers. Measure it with the eval before switching (§6). |
| Crash reports and support? | Built 2026-12-22: the error log with the kind of app, uncaught errors and Android crashes, and a **Help and feedback** page. iPhone crashes come with the iPhone app (§8). |
| Stores? | Android: free and private now (50 phones). Play Store: US$25 once, plus a closed test with 12 testers for 14 days. iPhone: US$99 a year, and Apple may refuse an app that is "only a website" (§4). |
| Marketing? | Free channels first: Québec communities, local press and short French videos. Then a small paid test (about $100) once we know what a paying household is worth (§9). |
| Similar apps? | Many exist, from about 100,000 to several million downloads (§10). None found combines Québec French, shelf photos, shared households, leftovers and Québec grocery prices. |
| Can someone copy the public code? | Legally no: the code is "all rights reserved" (`LICENSE`, added 2026-12-21). In practice it's possible, so the real protection is the brand, the users and what stays private. The licence is added; decide on a private repo and a trademark before launch (§11). |
| Biggest risks | Law 25 (privacy in Québec), Apple's "website wrapper" rule, AI costs from abuse, and the owner's time for support. |

**My recommendation:** don't open it yet. Do steps A and B of the roadmap (§12). They are useful even for a private app: account deletion, privacy page, crash reports, feedback, store registration. Then decide with real numbers from 20–50 invited households.

---

## 2. What changes when the app is public

| Area | Today (invitation only) | Public |
|---|---|---|
| Who signs up | People invited with a code | Anyone with the link or the store page |
| AI | One free Google key shared by a few households; Google may use the content | The paid plan (Google doesn't use the content), with a daily limit per household and a monthly budget cap |
| Abuse | Invited people only | Bots, AI abuse: needs a CAPTCHA (Cloudflare Turnstile, free), sign-up limits, alerts on unusual use |
| Database | Supabase Free (500 MB, paused after a week with no activity) | Supabase Pro (US$25 a month): daily backups, never paused |
| Email | Brevo free, 300 a day | Same until about 100 sign-ups a day, then Brevo Starter (about US$9 a month) |
| Law | A family app | Québec Law 25, the consumer protection act (subscriptions), the French language charter, CASL for emails (§11) |
| Support | The owner's family | A feedback form, a help page, a support email, answers within a few days |
| Account | "Delete the household's data" | Plus **"Delete my account"** in the app and on a web page (both stores require it) |

---

## 3. Phases (one switch at each step, reversible)

| Phase | Who | Distribution | Cost | When |
|---|---|---|---|---|
| **0. Private** (today) | Owner and invited families | Web app plus a private APK | $0 | Now |
| **1. Private, larger** | 20–50 invited households (friends, colleagues) | Same; the APK through Google's free limited-distribution registration (50 phones) | $0 | When steps A and B are done |
| **2. Closed store test** | Up to 100 households | Play Store closed test (12+ testers, 14 days); iPhone through TestFlight | US$25 (Google) + US$99 a year (Apple, only if iPhone) | When phase 1 shows people keep using it |
| **3. Public, free** | Anyone | Stores and web; sign-up switch open | Paid AI and Supabase Pro (§5) | After phase 2 |
| **4. Public, freemium** | Anyone | Same, with Premium | Paid by subscriptions | When costs exceed what the owner wants to pay |

Phases 3 and 4 can be merged: launching directly with freemium avoids taking away something people had for free.

---

## 4. The stores

### Android (detailed in `docs/PLAN-ANDROID-RELEASE.md`)
- **Now (free):** the private APK. From 2027, Android checks that apps come from a registered developer. The free **limited-distribution account** allows up to 50 devices with no fee and no ID. Owner task before January 2027, in `docs/PHONE-TESTS.md`, "On a computer".
- **Play Store:** a US$25 developer account, once.
  - A new personal account must run a **closed test with at least 12 testers for 14 days** before going public.
  - The store needs:
    - "Delete my account" in the app and on a web link.
    - A public privacy page.
    - The Data safety form.
    - An AAB file and target API 36.
    - Screenshots and a listing in English and French.
    - Reviewer access, meaning a test account or invitation code.
- **Google's fee on subscriptions:** 15 % in Canada (third-party sources, until 2027-09-30). A new 10 % + 5 % structure applies in the US, UK and EEA since 2026-06-30.

### iPhone (detailed in `docs/PLANS-M10.md` §1 and `docs/BACKLOG.md`)
- US$99 a year. Building needs a Mac or a macOS build service. GitHub's standard macOS runners are free for public repositories (GitHub docs).
- **TestFlight** keeps it private: 100 internal testers, or up to 10,000 external testers after a light review. Builds expire after 90 days.
- **Risk 1, guideline 4.2:** Apple refuses apps that are "a repackaged website" without native value.
  - The app has native-worthy parts: camera scanning, notifications, Share → app and "Use this recipe".
  - These must be real native features in the iPhone build, not only the web page.
  - Plan for one or two review rounds.
- **Risk 2, guideline 5.1.1(v):** apps that create accounts must offer account deletion in the app.
- **Apple's fee:** 15 % through the Small Business Program, for under US$1M a year. Sources differ on whether subscriptions get 15 % in the first year.
- **Push on iPhone:** web push works only for an app installed to the home screen (iOS 16.4+). A native app works everywhere.

### Paying outside the stores
- On the **web** (PWA), payment through Stripe costs 2.9 % + C$0.30 per charge, with no store fee.
- In the store apps, digital subscriptions normally go through the store's billing. The rules on linking to outside payment vary by country and change often. Check them at that time.

---

## 5. Costs by number of households (estimate, USD per month)

Assumptions:
- A household has 2 people.
- An active household uses about 60 AI requests a month: scans, recipes, "Tell the app".
- The AI is Gemini 3.1 Flash-Lite on the paid plan, at US$0.25 per million input tokens and US$1.50 per million output tokens.
- That works out to about **US$0.10–0.40 per active household per month**. Photos cost the most.
- **Freemium** means 10 % of households pay and use the AI freely. Free households get a small monthly AI allowance.

| Households | Supabase | AI (all free use) | AI (freemium) | Email | Hosting, domain, stores | **Total, all AI** | **Total, freemium** |
|---|---|---|---|---|---|---|---|
| 10 | $0 (Free) | $0 (free tier) | $0 | $0 | $0 | **$0** | **$0** |
| 100 | $25 (Pro) | ~$25 | ~$10 | $0 | ~$10 | **~$60** | **~$45** |
| 500 | $25 + compute ~$10 | ~$110 | ~$35 | $0–9 | ~$10 | **~$160** | **~$80** |
| 1,000 | $25 + compute ~$60 | ~$210 | ~$50 | ~$9 | ~$10 | **~$310** | **~$145** |
| 5,000 | $25 + compute ~$110 + egress | ~$1,100 | ~$290 | ~$25 | ~$15 | **~$1,370** | **~$545** |
| 10,000 | $25 + larger compute + egress | ~$2,200 | ~$550 | ~$50 | ~$20 | **~$2,660** | **~$1,010** |

**Hosting, domain and stores** covers:
- Cloudflare: $0.
- A domain: about C$20 a year.
- Play: US$25 once.
- Apple: US$99 a year, about $8 a month.

Notes:
- **Supabase Pro** costs $25 a month and includes 8 GB of database, 100,000 monthly users, 250 GB of transfer and a $10 compute credit.
  - Compute add-ons: Micro $10, Small $15, Medium $60, Large $110 a month.
  - Live updates: 500 connections at once on Pro by default. The limit can be raised; the Free plan has 200.
  - Each phone with the app open holds one connection. About 1,000 households fit on Small or Medium compute.
- **Cloudflare** serves the app for free, with no limit on visits for static files.
- **The biggest lever is the AI.** Batch mode costs half as much and suits non-urgent jobs such as nightly recipe ideas. Repeated instructions can be cached at about 10 % of the price. Daily limits per household already exist.
- **Web search for recipes ("from Ricardo"):** on the paid plan, 5,000 searches a month are free, then US$14 per 1,000. Keep the browser-search fallback for free households.
- **Not included:** the owner's time, a lawyer's review (one-time, maybe C$500–2,000, an estimate), and the iPhone build tool if GitHub's free macOS runners don't fit.

---

## 6. AI: what paid plans change

| | Free plan (today) | Paid plan |
|---|---|---|
| Daily limits | Small (Flash models about 20 a day per model) | Large (pay per use) |
| Bigger models | 3.1 Pro and the newest top models: **0 a day** | Available |
| Your data | Google may use it to improve its products | **Not used** to improve Google's products |
| Europe, UK, Switzerland | Free plan not allowed for apps serving people there | Allowed |
| Web search (grounding) | 0 free for this project | 5,000 a month free, then US$14 per 1,000 |

Where a bigger model would help, based on the app's own evals:
- **Text** ("Tell the app"): 23/23 already. No need.
- **Recipes:** 20/20 already. No need. A bigger model might write better recipes, but the eval can't measure taste.
- **Photos:** about 85 % of the items found are named right, and about 74 % of what is on the shelf is found. **This is where a bigger model would help most**, for example 3.8 Flash or 3.1 Pro (US$2 in / US$12 out per million tokens, about 8 times Flash-Lite).
  - Bigger Flash models timed out in early evals. **Measure before switching**: run the eval (`ai-eval` skill) on the paid key with the golden photos, and compare accuracy, time and cost per photo.
- **Option:** use the bigger model only for Premium households' photos, and keep Flash-Lite for everyone else.

The app keeps every AI behind `AIProvider`, so changing models or providers is a setting (`GEMINI_*_MODELS`), not a rewrite. Gemini 3.1 Flash-Lite retires on 2027-05-07 (`docs/BACKLOG.md`); the replacement must be chosen with the eval in any case.

---

## 7. Making money

### Principles
- No ads.
- No selling data.
- No prices in the shared database. That is a CLAUDE.md rule, and it stays.
- The household is the customer: one subscription covers all its members.

### Freemium (recommended)
| Free | Premium (household) |
|---|---|
| Inventory, shopping list, sharing with the household, alerts, barcode, manual entry, saved recipes, cooking mode, export | Everything in Free |
| A monthly AI allowance, for example 30 requests: scans, recipe ideas, "Tell the app" | Much higher daily AI limits (still a fair-use cap) |
| | The better photo model (if the eval shows it helps) |
| | Week plan, recipe questions, flyer and receipt scans, price check estimates |

- **Price:** C$3.99 a month or C$29.99 a year. Similar apps charge US$4.99–9.99 a month, US$30–80 a year, or US$28–45 once for life (§10).
- A **lifetime** or **family lifetime** option, like KitchenPal and NoWaste, would bring in early money but adds a cost that never ends: the AI. If offered, it should be for a limited time only.
- **Bring your own key:** a household can paste its own free Google key and use the AI at no cost to the owner. This suits tech-savvy users, but it is not friendly for most people.
- **Donations:** a "Support the app" link (Ko-fi, GitHub Sponsors). It brings little, but costs nothing.

### Revenue (estimate)
Net per paying household is about **US$2.45 a month** after store or Stripe fees and taxes collected.

| Households | Paying at 5 % | Revenue at 5 % | Paying at 10 % | Revenue at 10 % | Freemium cost (§5) |
|---|---|---|---|---|---|
| 100 | 5 | ~$12 | 10 | ~$25 | ~$45 |
| 500 | 25 | ~$61 | 50 | ~$123 | ~$80 |
| 1,000 | 50 | ~$123 | 100 | ~$245 | ~$145 |
| 5,000 | 250 | ~$613 | 500 | ~$1,225 | ~$545 |
| 10,000 | 500 | ~$1,225 | 1,000 | ~$2,450 | ~$1,010 |

- **Break-even** is around 500 households at 10 %, or around 5,000 at 5 %.
- **What sources say about conversion:**
  - A freemium app's median is about 2 % of downloads paying (RevenueCat 2026, through secondary sources).
  - Utilities and household tools do better when the free part is useful and the paid part saves visible time.
  - Counting households instead of downloads helps: one payer covers two people.

### Taxes
- Under C$30,000 of sales over four quarters, a small supplier does not have to register for GST/QST. That is roughly 10,000 households at 10 %.
- Stores collect and remit sales tax for app sales in Canada. Web sales through Stripe do not; check with an accountant before charging on the web.
- Income is taxable either way. Keep records from the first dollar.

---

## 8. Crash reports, support and feedback

### What exists (live)
- **Error log:** each crash or failed request is saved without personal data: the screen, the error type, code lines and the app version. Never the message, the food or the user.
  - Limit: 200 lines an hour. Kept for 30 days.
  - The owner reads it with the private repo's "Error log" workflow.
- **The crash screen** offers Reload and Home instead of a blank page.

### Built 2026-12-22 (`help-and-crashes`)
- The log notes the **kind of app**: Android app, installed app, or browser, with the phone's system.
- It also catches **errors outside a screen**: background tasks and uncaught promise errors.
- **Android crashes:** the Android app saves the crash type and code lines, and sends them the next time it opens.
- **More → Help and feedback:**
  - Common questions.
  - A **Send feedback** form: a problem, an idea, or something else.
  - Optional technical details (app version, kind of phone).
  - "Reply to me by email" as an opt-in: the email is kept only when ticked.
  - Limits: 5 a day per person. Feedback is deleted after 180 days.
  - The owner reads it in the Supabase dashboard (Table Editor, schema `support`).

### For a public release
- **iPhone crashes:** the native iPhone app would use the same idea: save and send on next start. Apple also gives crash reports for free in App Store Connect and TestFlight. Google Play Console does the same for Android (Android vitals).
- **A dedicated tool (optional):** Sentry's free plan covers a small app. It gives grouping, alerts and phone details, but sends data to a US company, which needs Law 25 review (§11). The app's own log is enough until about a few hundred households.
- **Support:**
  - A support email on the store page and the privacy page.
  - An auto-reply that points to the help page.
  - A goal of answering within 3 working days.
  - A public "known problems" note in the help page.
- **In-app answers:** when a fixed problem was reported with "Reply to me", the owner can write back by email. A later step could add a reply that shows in the app.

---

## 9. Marketing (in order: free first, paid last)

1. **Make people stay before bringing more.**
   - Count active households each week, without tracking people: a weekly count in the database, not an analytics script.
   - Keep the owner's phone checks and feedback loop.
   - A household that keeps using the app after 4 weeks is the real measure.
2. **Word of mouth, built in.**
   - "Share the app" already exists.
   - Add a reward: for example, 1 free Premium month for the inviter and the invited household.
3. **Communities, following each one's rules:**
   - Reddit (r/Quebec, r/montreal, r/PersonalFinanceCanada, r/EatCheapAndHealthy, r/MealPrepSunday, r/ZeroWaste). Many ban self-promotion; post as the maker, answer questions, and don't post the same message everywhere.
   - Facebook grocery-savings groups in Québec.
   - RedFlagDeals (its "freebies" or apps sections).
   - Product Hunt (one launch day) and Show HN (Hacker News; it likes the technical story).
4. **Local press with a story:**
   - The angle is food waste plus grocery prices in Québec, and a person who built it for their family.
   - Use the owner's own number ("we threw away X % less").
   - Targets: Radio-Canada, La Presse, Le Devoir, Protégez-vous, local papers, food and money podcasts.
5. **Short videos in French** (TikTok, Instagram Reels, YouTube Shorts):
   - A fridge photo that turns into a list.
   - A recipe from what's left.
   - The price check between Maxi and Super C.
   - Cheap to make with a phone.
6. **Store search words:**
   - French: "inventaire frigo", "anti-gaspillage", "liste d'épicerie partagée", "recettes avec ce que j'ai".
   - English: "fridge inventory", "pantry tracker", "what to cook".
   - Most competitors are English-only, which is an opening in Québec.
7. **Partners:** municipal anti-waste programs (UK councils promote Kitche, for example), food banks, Québec anti-waste groups (for example Sauve ta bouffe), grocery-savings bloggers.
8. **Paid ads, only after the free channels and only as a test:**
   - About **US$100** on Meta (Facebook and Instagram) or Google App campaigns, aimed at Québec, in French.
   - Published costs per install vary widely:
     - Tier-1 countries such as Canada: about US$2–6 on iPhone and US$1–2 on Android.
     - A weak source gives US$1.30–6 on Android and US$3.80–15 on iPhone for Meta in Canada.
     - Google App campaigns and TikTok are often 10–30 % cheaper than Meta.
   - **Worth it only if** a paying household brings more than it costs. At about US$20 per paying household over 8 months and 10 % paying, an install is worth about US$2. Ads can pay off on Android, and rarely on iPhone.
   - Apple Search Ads is worth a small test once on iPhone: it targets people searching for "frigo" or "pantry".

### Rules for marketing
- **French first in Québec:** the app is bilingual, and ads and posts must be in French at least as visibly as English (Charter of the French language, strengthened by Bill 96).
- **Emails (CASL):**
  - No promotional email without consent.
  - Name the sender and include an unsubscribe link.
  - Sign-up emails and service emails (invitations, sign-in codes) are fine.
  - A newsletter needs an opt-in box that is not pre-ticked.
- **Paid or free help from influencers** must be disclosed ("#ad", "partenariat"), under the Competition Bureau's rules.
- **No fake reviews,** and no store reviews from family without saying so.

---

## 10. Similar apps and ideas worth taking (research 2026-12-21)

### How to read the download numbers
- Google Play shows a public range ("100K+", "1M+"). Apple shows nothing.
- The numbers below come from third-party trackers (AppBrain, AppGoblin, Adapty) or the companies themselves. They are approximate and often dated.
- Many 2026 apps have no figures at all. The store pages could not be opened from this session, so the owner can check current Play ranges on a phone.

### The main ones

| App (platforms) | Downloads or users | What it does | Price |
|---|---|---|---|
| **Samsung Food**, formerly Whisk (Android, iPhone, web) | 6M+ users (Samsung, Sept. 2024) | Save recipes from any site, meal planner, shopping list, a "Food List" (pantry). Paid Food+: AI weekly plans, adds food from a phone photo, step-by-step cooking. Works with Samsung's smart fridges. | Free; Food+ paid (price not found) |
| **SuperCook** (Android, iPhone, web) | ~4M Android downloads (AppBrain) | Recipes from what you have: 11M recipes from 18,000 sites. Pantry built from a list of 2,000 ingredients, **voice entry**, a **"missing one ingredient"** filter. | Free |
| **Mealime** (Android, iPhone) | 2.5M Android downloads (AppBrain, July 2026) | Meal plans and a grocery list. **Shut down on 2026-10-21** with no export (third-party sources; owner said to be Albertsons). | — |
| **Frigo Magic** (Android, iPhone; France) | 2M+ downloads (FAO observatory, 2024) | In French. Recipes from fridge, freezer and cupboard, suggests swaps for missing or soon-expiring food, menus for several days, favorites, ordering from French grocers. | Free with in-app purchases |
| **AnyList** (Android, iPhone, web) | ~2M Android downloads (AppBrain, undated) | Shared grocery lists, recipes, meal planning. | Free; "Complete" paid |
| **Cooklist** (Android, iPhone) | ~500K+ Android installs (AppBrain Jan. 2025; AppGoblin ~528K, ~21K monthly users) | Pantry filled from **US store loyalty cards**, receipts and barcodes. Recipes from the pantry (1M), import from a link, only missing items to the list, shared list, spending summaries (Pro). | Free; Pro US$5.99–8.99/month or US$49.99–64.99/year |
| **KitchenPal** (Android, iPhone) | ~100K+ Android (4.2–4.4 stars, ~5,000 ratings) | Storage sections, amounts and expiry, recipes by ingredient with **diet filters** (keto, low FODMAP, cuisine, time), suggestions from "recently finished, running low, often bought". | Premium monthly/yearly; **lifetime** and **family lifetime** |
| **NoWaste** (iPhone, Android) | ~6,000 downloads a month (Adapty estimate) | Fridge, freezer and pantry lists, barcode, receipt and photo scan, sync between devices, an AI assistant. | Pro about US$6–10/year, or US$28–45 once |
| **Pantry Check** (iPhone, Android since Sept. 2026) | Not found | Barcode first, free family sync, expiry reminders, 200 free items. No recipes. | Free; paid storage tiers |
| **Kitche** (UK; iPhone, Android) | Not found ("the UK's number one home food waste app", founder) | Receipt photo to a list, voice and barcode, **waste tracker and money calculator, reports**, rewards for cooking what you have, **home-screen widgets**. Promoted by UK councils. | Free |
| **Paprika** (all, including Windows and Mac) | Not found | Recipe manager: import from sites, meal planning, pantry, list sorted by aisle, **cooking mode that reads steps aloud**. | One-time purchase per platform (newer free and premium tiers; sources differ) |
| **Too Good To Go** (all) | ~130M users (secondary source); 9.7M monthly in the EU (Feb. 2026) | Not a competitor: buys stores' unsold food at half price. A possible partner or a link. | Free |
| **Grocy, Mealie** (self-hosted, open source) | — | Grocy: stock, expiry, barcode, list, chores. Mealie: recipes, meal plan, households. For technical people. | Free |

### The new wave (2025–2026): AI photo apps
Many new iPhone apps do "photo of the fridge → list → recipes":
- FridgeSmart: US$4.99/month or US$39.99/year, sharing with 4 family members, alerts at 6 pm the day before.
- CookScope: US$9.99/month or US$79.99/year.
- Fridgi: receipts, shelves, barcodes; alerts 7 and 3 days before and on the day.
- Chef Fresh: manual entry free, AI scanning as a short trial.
- Frestly: US$6.99/month or US$49.99/year.
- Fridge AI, SnapChef, Scrappy AI and others.

Most have too few ratings to show a score. The idea is no longer rare, so being first is not the advantage. **The advantage must be quality and fit**: Québec French, Québec grocery chains, a household that shares everything, and privacy.

Another new wave turns **a TikTok, Instagram Reel or YouTube Short into a recipe**: Pestle, Wecipe, Plum, Spoon, BetterChef.

### What this app already does that most don't
- Québec French throughout, and the household's language for food names.
- A **shelf photo** with a certainty score, a second model that checks the list, and a review before saving.
- Groceries, receipt, barcode and typed sentences ("Tell the app").
- A real **shared household** with live updates, member levels, and several households per person.
- **Leftovers:** cooked dishes, an evening "anything eaten?" reminder, lunches from leftovers.
- Recipes from what you have, including what's in the freezer, a week plan, questions about a recipe, cooking mode with timers, recipe from a link, and the Android "Use this recipe".
- **Price Check** with Québec chains (estimates from GroceryPulse), flyer scan, and the price history kept on the phone.
- Privacy: photos never stored, no ads, export of all data, delete the household.

### Features worth adding (ranked by value for the effort)

| # | Idea (seen in) | Why | Effort | Notes |
|---|---|---|---|---|
| 1 | **Money and food saved this month** (Kitche) | The app already counts used-up and thrown-out food each month, and the phone has prices. "You saved about $X" is the best reason to keep using it, and the best marketing line. | Small–medium | The figure stays on the phone; no prices in the database |
| 2 | **"Missing only one" recipes** (SuperCook) | One tap shows recipes you can make with a single purchase. | Small | Built 2026-12-21. A filter on existing cards |
| 3 | **Voice entry** (SuperCook, Kitche) | "Tell the app" by voice in the kitchen, hands busy. The phone's keyboard mic already works. A mic button makes it obvious. | Small | Android Chrome's speech recognition may send audio to Google; say so, or rely on the keyboard mic |
| 4 | **Read the steps aloud in cooking mode** (Paprika) | Hands-free cooking; the phone's own voice, free, offline. | Small | Built 2026-12-21. Uses the phone's built-in speech |
| 5 | **Avoid these ingredients** (KitchenPal diet filters; a must for a public app) | **Not planned: the owner decided on 2026-12-22 that allergies are not needed.** Kept as an idea for a public launch only. Dislikes are built (**Foods we don't like**, 2026-12-22, asked of the AI only); this row is about allergies. A household list of foods to avoid, **checked in code** on every recipe and not only asked of the AI, plus a clear warning that the app isn't a medical tool. | Medium | Needs an owner decision (Spec change) |
| 6 | **Home-screen widget "Use soon"** (Kitche) | The expiring food visible without opening the app. | Medium | Android app only (native); iPhone later |
| 7 | **Recipe from a video** (Pestle, Wecipe, Spoon) | Many people find recipes on TikTok, Reels and YouTube. | Medium | Owner decision 2026-12-19: wait until Gemini's YouTube reading leaves preview. TikTok and Instagram don't allow reading their pages; only the caption pasted by the user could be used |
| 8 | **Weekly "what to use" email or notification** (several) | Brings people back. | Small | Opt-in only (CASL) |
| 9 | **Cuisine and diet filters on recipes** (KitchenPal) | Today there are meal, time and difficulty filters, plus the household diet. | Small | Built 2026-12-21. |
| 10 | **Nutrition estimate per serving** (Samsung Food, Recipez) | Some people want it. | Medium | Spec keeps nutrition out; an AI estimate would need a "rough estimate" warning |
| 11 | **Fun rewards** (Kitche) | A streak of weeks with nothing thrown out. | Small | Optional; can feel childish |

**Not worth it now:**
- **Loyalty-card import** (Cooklist): no Canadian chain offers access.
- **Ordering groceries online** (Frigo Magic): no Québec chain offers an API. Copying the list and opening the store's site is possible.
- **Smart-fridge cameras** (Samsung).
- **A huge recipe database** (SuperCook): the AI and the household's sites cover it.

**Lesson from Mealime's closure:** users lost their recipes with no export. This app already has **Export data**; say so on the store page and the help page ("your data is yours").

---

## 11. Law, privacy and rules (not legal advice; a lawyer's review is recommended before charging)

### Québec Law 25 (privacy)
- Name a **person in charge of privacy** (the owner by default) and publish their title and contact on the website.
- A **privacy policy** in clear words, in French and English. The app's privacy notice is a start; it must become a public page.
- **A privacy impact assessment** before sending personal information outside Québec. Photos go to Google in the US, and the database is in Canada (outside Québec). It should be proportionate: a short written assessment is enough for a small app.
- **Consent:** free and informed, and separate for each purpose (for example, a feedback email is opt-in).
- **A register of confidentiality incidents.** Report a serious incident to the Commission d'accès à l'information and to the people affected.
- **Deletion on request:** "Delete my account" in the app (both stores require it too).
- Keep data only as long as needed. The app already deletes on schedules: removed items 7 days, errors 30 days, feedback 180 days.

### Québec consumer protection (Bill 10, in force 2026-09-12)
- An online subscription needs an **easy cancel button online**, renewal notices, and the full price shown.
- Store subscriptions are cancelled in the store. Web subscriptions (Stripe) need the button in the app.

### Charter of the French language (Bill 96)
- Software sold in Québec must exist in French when a French version exists; the app is bilingual.
- French in ads, the store listing and packaging at least as visible as any other language.

### CASL (Canada's anti-spam law)
- Consent for promotional emails, the sender's name and an unsubscribe link (§9).

### Other services' terms
- **Gemini:**
  - The paid plan is needed for public users: the free plan allows Google to use the content, and is not allowed for people in the EU, UK or Switzerland.
  - Show "AI can make mistakes" where the AI writes.
- **Open Food Facts:** the barcode data is free under the ODbL licence. Attribution is already in the app.
- **GroceryPulse:** the estimates are used under the terms agreed by email for this project. **Ask them again before a public or paid release.**
- **FoodKeeper and Health Canada** shelf-life data: public; keep the credit.
- **Recipe sites:** the app never copies pages; it links to them, and reads a page only through Google when a user shares it. Keep that.

### Protecting the app from copies (owner question 2026-12-21)
The code is in a public GitHub repo (owner decision 2026-12-19, for free Actions minutes). What stops someone from copying it?

**What the law already gives (and its limits):**
- **The repo had no licence file**, and with no licence the code is "all rights reserved": copyright is automatic in Canada, with no registration. Since 2026-12-21 a `LICENSE` file says so plainly (owner decision).
- GitHub's terms let anyone **view and fork** a public repo on GitHub. They do **not** give anyone the right to copy, run, change or sell the code elsewhere.
- **Copyright covers the code, not the idea.** Anyone may legally build their own fridge-inventory app with the same features; §10 shows many already do. Copying the files themselves is what's forbidden.
- **The law doesn't enforce itself.** Against a copy you can:
  - Send a takedown notice to GitHub (DMCA form).
  - Use the Play Store's and App Store's intellectual-property complaint forms, which remove copied store apps.
  - Use a hosting provider's abuse form.
  - Against a company, go through a lawyer.
- Someone in a country that ignores these notices can't be stopped in practice.

**What makes a copy weak even if it happens:**
- **No keys or secrets are in the repo.** A copier needs their own Supabase, Google AI, Cloudflare and email accounts, and pays their own costs.
- **The private parts stay private:** the golden photos, the backups, the GroceryPulse arrangement (made for this project, not transferable) and the users' data.
- **The name and logo:** a registered trademark stops others from using the name in stores and ads. The current name "Kitchen Inventory" is too generic to register; a distinctive name is needed first. Registration goes through the Canadian Intellectual Property Office (CIPO); check the current fee and do a search before choosing.
- **What can't be copied:** the users, the reviews, the reputation, a Québec community, the owner's support, and how fast the app improves. For small apps, these matter more than the code.

**Options, from cheapest to strongest:**

| Option | Effect | Cost |
|---|---|---|
| Add a `LICENSE` file saying "All rights reserved" plus a short notice in the README | Says clearly what the law already says; removes any doubt that copying is allowed | Free (Claude can do it once the owner agrees) |
| A "source-available" licence instead, such as PolyForm Noncommercial | People may read and learn from the code, but **not use it commercially** | Free; a choice to make once |
| AGPL (open source) | Anyone may use it, but a company running a copy must publish all its changes. That scares most companies away, but allows non-profit copies | Free; hard to undo once people rely on it |
| **Make the repo private again before launch** | New code is no longer visible | Actions minutes: the private repo's free minutes ran out in December. Options are a paid GitHub plan with more minutes, fewer CI runs, or the owner's computer running the builds. **The history up to that day stays wherever someone already cloned it.** |
| Register the name as a trademark | Protects the brand in stores and ads, which matters most against copycats | A CIPO fee per class, plus a new distinctive name |

**My recommendation:**
1. **Now:** add an "All rights reserved" `LICENSE` (free, no downside). *Done 2026-12-21.*
2. **Before a public launch:** choose a distinctive name and check the trademark, and decide whether to make the repo private. If it stays public, make sure the valuable parts stay outside it, as they are today (photos, data, partnerships).

---

## 12. Roadmap: what to do, in order

### A. Useful even if the app stays private (Claude can do it, no cost)
1. ~~Merge **`help-and-crashes`** (crash reports and Help and feedback).~~ Done 2026-12-22.
2. **"Delete my account"** in the app, plus a public web page explaining how. Both stores need it.
3. A **public privacy page and terms** (English and French) on the app's site, with the person in charge of privacy. Claude drafts; the owner reviews.
4. **Store-ready Android work** (`docs/PLAN-ANDROID-RELEASE.md` stage 2): the AAB file, target API 36, the listing drafts and the Data safety answers.
5. **A weekly active-household count** for the owner, with no tracking of people.
6. Features from §10: money saved, "missing only one", voice button, read steps aloud.
7. An "All rights reserved" `LICENSE` file (§11, protecting the app). *Done 2026-12-21.*

### B. Owner tasks, free
1. The Android signing key, then the free limited-distribution registration before January 2027 (`docs/PHONE-TESTS.md`, "On a computer").
2. Invite 20–50 households. Watch the feedback and the error log for a month.
3. Decide: freemium or free, the prices, and whether iPhone is needed (§13).

### C. Before going public (costs start)
1. Supabase Pro (US$25 a month) and the paid Gemini plan with a **budget alert**.
2. A **sign-up switch** (invitation ↔ open) and a **CAPTCHA** (Cloudflare Turnstile, free) on sign-up.
3. AI limits per household for free and Premium. Claude builds the Premium flag and the limits.
4. Play Console (US$25), the closed test with 12 testers for 14 days, then production.
5. The Law 25 checklist done and a lawyer's review if charging.
6. Ask GroceryPulse about public use.
7. A distinctive name (trademark search), the domain, and the choice: repo public or private (§11).

### D. After launch
1. Premium: store billing on Android (and iPhone), and Stripe on the web with the cancel button.
2. iPhone app (`docs/PLANS-M10.md` §1), TestFlight first.
3. The marketing order of §9; the ad test last.

---

## 13. Decisions for the owner (none needed now)
1. **Go public at all?** Or stay private with more invited households.
2. **Free, freemium, or bring-your-own-key?** And the Premium price.
3. **iPhone:** native app (US$99 a year plus a Mac or build service), or only the web app on iPhone?
4. ~~**Allergies and foods to avoid**~~ Decided 2026-12-22: allergies are not needed. Foods the household doesn't like are built since (a matter of taste).
5. **Crash tool:** the app's own log only, or add Sentry later?
6. **A domain name** (about C$20 a year) instead of the `workers.dev` address. Recommended before the stores, because changing it later breaks installed web apps.
7. **At launch:** keep the repo public or make it private (§11). The licence is "All rights reserved" since 2026-12-21 (owner decision); a source-available or AGPL licence stays possible later.

---

## Sources (read 2026-12-17 to 2026-12-21)
**Services and costs**
- Supabase pricing and billing docs: supabase.com/pricing, supabase.com/docs/guides/platform/compute-and-disk, supabase.com/docs/guides/realtime/limits
- Gemini API pricing, batch mode, caching and terms: ai.google.dev/gemini-api/docs/pricing, ai.google.dev/gemini-api/terms
- Brevo pricing: brevo.com/pricing
- Stripe Canada: stripe.com/en-ca/pricing
- GitHub-hosted runners (standard runners free for public repositories): docs.github.com/actions/reference/github-hosted-runners-reference

**Stores**
- Google Play: support.google.com/googleplay/android-developer answers 112622 (fees), 13327111 (account deletion), 14151465 (12 testers for 14 days); developer.android.com/developer-verification; developer.android.com/google/play/requirements/target-sdk
- Play fees in Canada: adapty.io, itl-inc.ca (third-party; Google's own page was not reachable from this session)
- Apple App Review Guidelines (4.2, 5.1.1(v)): developer.apple.com/app-store/review/guidelines/; account deletion: developer.apple.com/support/offering-account-deletion-in-your-app/; Small Business Program: developer.apple.com/app-store/small-business-program/

**Laws**
- Law 25: cfib-fcei.ca (Law 25 guide), cai.gouv.qc.ca
- Charter of the French language (Bill 96): mccarthy.ca (2026 language update)
- Bill 10, consumer protection: osler.com, educaloi.qc.ca
- CASL: fightspam.gc.ca, crtc.gc.ca/eng/com500/faq500.htm
- Small suppliers (GST/QST): revenuquebec.ca
- No licence means all rights reserved; forking on GitHub: choosealicense.com/no-permission, GitHub Terms of Service (section D.5); DMCA takedowns: docs.github.com/site-policy/content-removal-policies; trademarks: ised-isde.canada.ca (CIPO)

**Marketing**
- CPI benchmarks 2026 (third-party): appsflyer.com (gaming benchmarks Q3 2026), thesocialoutline.com, ideaequity.ai, monaqo.in
- Conversion benchmarks: revenuecat.com/state-of-subscription-apps (through secondary blogs)

**Similar apps**
- Samsung Food: news.samsung.com (IFA 2024: six million users), techcrunch.com (launch 2023)
- SuperCook: apps.apple.com/app/id1477747816; AppBrain developer page (downloads)
- Mealime: AppBrain (2.5M, July 2026); closure: eatthismuch.com/switch-from-mealime, nutriscan.app (third-party)
- Frigo Magic: apps.apple.com/app/id977681072; agritechobservatory.review.fao.org/es/frigo-magic (2M+, 2024)
- AnyList: AppBrain developer page
- Cooklist: apps.apple.com/app/id1352600944; appgoblin.info/apps/com.cooklist.android; AppBrain
- KitchenPal: apps.apple.com/app/id1084982489; Product Hunt; AppFollow
- NoWaste: apps.apple.com/app/id926211004; adapty.io/paywall-library/nowaste
- Pantry Check: apps.apple.com/app/id966702368; fango.fi comparison
- Kitche: springwise.com, rst.software case study, UK council pages
- Paprika: paprikaapp.com
- Too Good To Go: toogoodtogo.com DSA disclosure (Feb. 2026), packagingspeaksgreen.com
- AI photo apps: App Store pages for FridgeSmart, CookScope (id6759489206), Fridgi (id6766045022), Chef Fresh (id6758439703), Frestly (id6759857288)
- Video-to-recipe: techcrunch.com (Pestle), App Store pages for Wecipe, Plum, Spoon, BetterChef
- Comparisons (mostly written by competitors, used only for features): fango.fi, wellstockd.com, pantryfy.ai, nowastefood.app

**The app's own numbers**
- AI eval results: `docs/PROGRESS.md` and `docs/SERVICES.md`. Error log and backups: `docs/ARCHITECTURE.md`.
