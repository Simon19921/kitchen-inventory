# Technology stack review (2026-12-18)

Owner request (2026-12-18): "analyze the technological stack of the application": gaps, better
alternatives, and combinations that would help. Written after M0–M10 and the owner's latest requests,
from the code as it is on `m10-next`, the measured eval results and the services' official
documentation (`docs/SERVICES.md`).

## Short answer

The stack is a good fit and nothing needs replacing. It costs $0 a month, every part is a widely used,
well-documented tool, and each outside service sits behind an interface, so any one can be swapped
without touching the screens. The real gaps are not in the choice of tools but in **safety nets around
the free services**:

| # | Gap | Suggested fix | Cost | Effort |
|---|---|---|---|---|
| 1 | No copy of the database anywhere (Supabase Free keeps none) | Weekly encrypted backup in GitHub (plan 5, waits for your passphrase) | $0 | Small |
| 2 | One AI vendor: when Gemini's free tier is busy or changes, photos and recipes stop | A second free AI behind the same interface: **Cloudflare Workers AI** (the same company as the hosting) | $0 | Medium |
| 3 | No way to know when something breaks for a user (only the crash screen they see) | A tiny error log in the app's own database, read by you in Supabase, with no personal data | $0 | Small |
| 4 | Changes can't be made offline (the app becomes read-only) | Keep as is for now; if it matters in the basement freezer, a small "send when back online" queue for the common edits | $0 | Medium–large |
| 5 | GitHub Actions minutes (2,000 a month on a private repo) are the one limit that came close | Already reduced (docs-only pushes skip CI, outdated runs are cancelled); making the repo public would remove the limit, your choice (**done 2026-12-19**: the repo is public) | $0 | — |

Details for every part follow, then the combinations.

---

## 1. The app on the phone: React, TypeScript, Vite, Tailwind, installable web app (PWA)

**What it does:** every screen, the offline copy, the install on the home screen, push alerts.

**How it is doing:** React 19, Vite 8, Tailwind 4, TypeScript 6, React Router 7 and i18next are current
versions and among the most used tools of their kind. 319 app tests, accessibility audit clean in English
and French on every screen. The build is small and loads fast from Cloudflare.

**Gaps**
- **iPhone:** an installable web app on iPhone works (Safari 16.4 and later, push included once installed),
  but it hasn't been tried on a real iPhone yet (plan 1, waits for 20 minutes with an iPhone).
- **Offline edits:** offline, the app shows the last copy and pauses changes. Fine at home with Wi-Fi; a
  freezer in a basement without signal is where it would show.

**Alternatives considered**
- *A native app (React Native, Flutter, Kotlin):* better camera control and offline storage, but two app
  stores, store reviews, fees for iPhone (US$99 a year), and the whole app rewritten. Not worth it for a
  household app; the web app already installs, takes photos and gets push alerts.
- *Capacitor (the same web app wrapped as a store app):* the way to reach the stores later without a rewrite,
  if the app is ever opened to everyone (plan 4). Not needed now.
- *Next.js or another server-rendered framework:* made for websites that need search engines and
  server pages; this app is private and runs on the phone. Vite is the simpler, right choice.

**Verdict:** keep.

## 2. Database, sign-in and live sync: Supabase (Free)

**What it does:** the shared inventory, lists and recipes; sign-in by code; live updates between phones;
the rules that keep each household's data private (row-level security, 165 database tests); scheduled jobs.

**How it is doing:** far below every free limit (a household is a few hundred rows; 500 MB allowed).

**Gaps**
- **No backups on the free plan** (gap 1). The fix is planned and costs nothing.
- **Pausing:** a free project is paused after about 7 days without database activity. The hourly expiry job
  and daily cleanup jobs touch the database, and Supabase emails a warning a week before; a paused project
  can be restored from the dashboard. Low risk while the app is used.
- **Two free projects per account:** enough (one is used).

**Alternatives considered**
- *Firebase (Google):* similar free plan, but its database (Firestore) is not SQL: the household rules
  would move from tested SQL to Firebase's own rule language, and everything would be rewritten. No gain.
- *PocketBase, Appwrite (self-hosted):* free software, but someone must run and update a server. More work
  and risk than a managed service.
- *Neon or Turso (databases only):* no sign-in, live sync or functions included; we'd assemble them
  ourselves.
- *A local-first sync layer on top of Supabase (PowerSync, ElectricSQL):* gives offline edits that sync later
  (gap 4). Worth a look only if offline editing becomes important; it adds a service and its own limits.

**Verdict:** keep; add the backup.

## 3. Server functions: Supabase Edge Functions (Deno)

**What it does:** everything that needs a secret (the AI key) or must not be trusted to the phone:
photo analysis, typed changes, recipes, shared links, name translation, push alerts. 6 functions,
156 function tests that run the same code in Node.

**How it is doing:** well. The 150-second limit per call is the only constraint that shaped the code
(the AI stops after 110 s and moves to the next model).

**Alternative considered:** *Cloudflare Workers* could run the same functions next to the app. No gain on
its own today; it becomes interesting only together with Workers AI (combination A below).

**Verdict:** keep.

## 4. The AI: Google Gemini API (free tier)

**What it does:** recognizes food in photos, understands typed changes, writes recipes, reads shared recipe
pages, translates saved names.

**How it is doing:** the best free option measured. Photos: about 80–85% of what it names is right (target
80%), and it finds about three quarters of the food on a shelf (`docs/archive/PROGRESS-to-2026-12-21.md`). Recipes 100% on the
eval cases.

**Gaps**
- **One vendor, free tier only** (gap 2): limits are per model and per day, Google changes them without
  notice, and Google Search for recipes is not free for new projects. When every model is busy, the app says
  so and offers manual entry, which is correct but stops the main feature.
- **What Google may do with the data:** on the free tier Google may use what is sent to improve its
  products (the privacy notice says so; only food photos and food names are sent). A paid Google project
  would end that, at roughly $1–3 a month for one household, with a budget cap.

**Alternatives considered**
- *Cloudflare Workers AI:* free 10,000 "neurons" a day on the free plan, vision models included (Llama 4
  Scout, Llama 3.2 Vision, Mistral Small 3.1, Gemma 3), and Cloudflare's terms say it does not train on what
  is sent. A photo costs roughly 100 neurons, so about 90 photos or 150 typed changes a day for free. Not as
  good as Gemini at reading crowded shelves (to be measured with the same eval), so the right place is
  **second in line**, not first.
- *OpenAI, Anthropic, Mistral APIs:* very good, but no lasting free tier for an app; they'd mean billing.
- *An AI on your PC* (plan 3): free and private, but the PC must be on and reachable; slow on photos
  without a strong graphics card.
- *A food-recognition API (Clarifai, LogMeal and the like):* they name a dish on a plate, not 30 packages
  on a shelf, and their free plans are small.
- *Barcodes with Open Food Facts* (plan 6): not an AI, but a free and exact complement for packaged food;
  waits for your OK.

**Photos, the free settings tried (owner request "identify better the food on the pictures"):** see the
section "Photo recognition settings" in `docs/DECISIONS.md` for the measured comparison.

**Verdict:** keep Gemini first; add a second free provider and barcodes as the backups.

## 5. Hosting: Cloudflare Workers (static files, Free)

**What it does:** serves the app's files over HTTPS worldwide, with the security headers.

**How it is doing:** unlimited free requests for static files; deploys on every merge in about a minute.

**Alternatives:** Netlify, Vercel, GitHub Pages are equivalent for a static app; no reason to move. Keeping
Cloudflare opens combination A.

**Verdict:** keep.

## 6. Code, tests and deploys: GitHub and GitHub Actions

**What it does:** the code, the checks on every push (lint, types, app, function and database tests,
browser tests), the database and function deploys, the AI eval.

**Gap:** 2,000 free minutes a month on a private repository, the one free limit that came close in
December (gap 5). Already reduced; public repos get unlimited minutes (the code holds no secrets, but it's
your call).

**Verdict:** keep.

## 7. Push alerts: Web Push (standard, no vendor)

Works on Android Chrome and on iPhone once the app is installed. No account, no cost, no vendor to lose.
**Verdict:** keep. (A vendor like OneSignal or Firebase Cloud Messaging would add an account and a
tracking SDK for nothing.)

## 8. Sign-in emails: Brevo (Free, 300 a day)

Used only by people who add an email. The sender shows a Brevo address because a free email address can't
be authenticated; a domain of your own (about $15 a year) would fix that if it ever matters.
**Verdict:** keep.

## 9. Prices: GroceryPulse (free API) and prices typed by hand

GroceryPulse is a small service: it could change or stop. The app already falls back to typed prices, and
the source is behind an interface (`docs/PRICES.md`). **Verdict:** keep; nothing better is free and allowed.

## 10. Languages: i18next (English, Québec French)

Every string is translated, with a test that both languages have the same keys. **Verdict:** keep.

## 11. Tests

Vitest (app, functions, database rules), Playwright scripts (accessibility in both languages, sync,
offline, invite), and the AI eval on real photos. Strong for a project of this size. One small improvement:
the browser scripts could move to Playwright's own test runner for clearer reports; not urgent.

---

## Combinations worth doing

**A. Cloudflare Workers AI as the second AI (gap 2).** Add a `WorkersAIProvider` next to the Gemini one;
when every Gemini model is busy, the request goes there instead of failing. Same interface, so no screen
changes. Needs: a free Cloudflare API token as a Supabase secret (you create it), and one eval run to
measure it on the golden photos. Free, no training on the data.

**Built 2026-12-18 (branch `m10-more`) and measured:** Llama 4 Scout on Workers AI scored 13/16 typed
changes and, on the golden photos, 64% right and 43% found (AI eval run 50409248179), against about 84% right
and 73% found for Gemini 3.1 Flash-Lite. Mistral Small 3.1 did worse (run 50410348976). So it stays a
fallback only, used when every Gemini model is busy; details in `docs/SERVICES.md`.

**B. Barcodes + photos.** Barcode for packaged food (exact name, brand, size, no AI), photo for the rest
(fresh food, leftovers, crowded shelves). Fewer AI requests, better names. Waits for your OK and for
`world.openfoodfacts.org` to be allowed in the cloud environment.

**C. Backup + Export data.** The weekly encrypted backup (whole database) next to the existing Export data
button (one household, readable JSON): two different safety nets. Waits for your passphrase.

**D. Error log in Supabase.** When a screen crashes or a request fails, the app writes one line (the screen,
the error code, the app version; never names, food or photos) to a table only you can read in Supabase.
Free, no new service, and it tells us about problems before a tester does. Alternative: Sentry's free plan,
but it is one more account and sends more data out.

**E. Later, if the app opens to everyone (plan 4):** Gemini paid tier with a budget cap, Supabase Pro
($25 a month, daily backups), a domain name, and Capacitor for the app stores.

## What not to change

React, Vite, Tailwind, Supabase, Deno functions, Cloudflare, Web Push and i18next: each is a mainstream
choice that fits this app, is current, and costs nothing. Replacing any of them would cost weeks for no
gain the household would notice.
