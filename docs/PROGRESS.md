# Progress

## M0. Setup and verification — 2026-12-17

**Built**
- Repo with npm workspaces; React 19 + TypeScript + Vite 8 + Tailwind 4 PWA in `apps/web`.
- App shell from the mockup: dark theme tokens, bottom navigation (Home, Recipes, List, More), Home screen with the four tiles, sync status card and an "Expiring Soon" section, and empty-state screens for Inventory, Recipes, Shopping List and Price Check.
- English and French (fr-CA) for every string, with a test that both languages have the same keys.
- Installable PWA: web manifest, app icons (including maskable), service worker that precaches the shell.
- CI (GitHub Actions): lint, typecheck, unit tests, build.
- Free-tier limits recorded in `docs/SERVICES.md`; choices in `docs/DECISIONS.md`.

**Verified here**
- `npm run lint`, `typecheck`, `test` (5 tests) and `build` all pass.
- In Chromium emulating a Pixel 7: Chrome reports no installability errors and no manifest errors; the service worker is active; the app reloads offline from cache; no console errors.

**Deployed:** https://kitchen-inventory.simon-charbonneau.workers.dev/ (Cloudflare Workers static assets, auto-deploys from `main`).

**Owner check (the "Done when" test), passed 2026-12-17**
- [x] The deployed URL opens in Chrome on the Android phone.
- [x] The app installs to the Home Screen and launches full-screen.
- [x] It opens offline, and the French switch works.

**Status: M0 done.**

**Known limits / notes**
- Sync status shows "Not synchronized yet" because sign-in and sync start in M1/M2.
- Gemini free-tier numbers confirmed from the owner's AI Studio project (see `docs/SERVICES.md`): Flash 20/day, Flash-Lite 500/day, Gemma 4 14,400/day. Model fallback plan to settle in M3.
- Supabase account created by the owner (project to be created in M1).

## M1. Auth and household — 2026-12-17

**Built**
- Database (`supabase/migrations/…_households_and_members.sql`): `profiles`, `households`, `household_members`, `invite_codes`; Row-Level Security on every table; `create_household`, `create_invite`, `join_household` functions; a profile is created for every new account.
- Sign-in by email: 6-digit code or link (one email, English and French).
- First run: your name, then create a household or join one with an invite code.
- More tab: household name and members, create/share/replace an invite code, signed-in email, sign out.
- Every Supabase call goes through `services/` interfaces; UI tests use an in-memory fake.
- CI runs the RLS tests against a local Supabase on every push; `deploy-supabase.yml` applies migrations and Auth settings to the hosted project.

**Verified here**
- `npm run test:rls`: 25 tests against a local Supabase. Two accounts see the same household and both members; a third account sees nothing, cannot edit, cannot add itself, cannot reuse, guess or use expired codes; signed-out visitors get nothing. Deliberately breaking one policy made 6 tests fail, so the tests do catch leaks.
- `npm test`: 13 UI tests (sign-in, setup, join errors, invite, sign out, load error, French).
- Browser run (Pixel 7 size) against the local stack: two people signed in with emailed codes, one created a household, the other joined with the code, both saw 2 members; a third was refused; the email link also signs in.

**Added before the phone test (owner request)**
- Invite link (`/join/CODE`) and "Share the app" link (`/join`), both via the phone's share menu, with step-by-step messages in the sender's language.
- Invite banner and code prefill after sign-in; install guide on the sign-in screen and Home (Android and iPhone steps).
- Home shows who is signed in and their household (name, member count); tapping it opens More.
- 19 UI tests; browser run (local stack): an invite link opened on an iPhone-sized French browser, sign-in, code prefilled, joined, both members listed, saved code cleared.

**Owner check**
- [x] Hosted Supabase project created (`ihwebxsskudvqfnteylm`, Canada Central); migrations and Auth settings applied by the Deploy Supabase workflow.
- [ ] Brevo connected as Supabase's SMTP; sign in on the phone with the emailed 6-digit code; create the household.
- [ ] Second person signs in and joins with the invite code; both see 2 members.

## M2. Inventory and sync — 2026-12-17

**Built**
- Database (`supabase/migrations/…_inventory_and_settings.sql`): `inventory_items` with Row-Level Security, column-level grants, soft delete, and Realtime; `profiles.units`; `leave_household()` and `remove_member()`.
- Inventory screen: filter chips with counts (All, Fridge, Freezer, Pantry), search, soonest-expiry order, food pictures by category, "Expires in N days" / "Maybe gone bad" labels, Add item button. Add/edit form: name, place (moving = changing it), category, quantity and unit (comma or dot), optional expiry date; remove with confirmation.
- Live sync between the phones of a household, with automatic reconnect and catch-up.
- Real sync status on Home (up to date / synchronizing / offline / failed, last sync time, refresh) and a real Expiring Soon list.
- Offline start from the cached household and inventory (read-only), including after the sign-in token expired.
- Settings on the More tab: rename household, members with remove (owner), invite, leave household, language, units, dietary preference, share the app, sign out.

**Verified here**
- `npm run test:rls`: 45 tests. New: members add, edit, move and soft-delete items; bad values refused; items can't move to another household; no hard delete; an outsider can't read, add, change or remove items, even by id; a live change reaches the other member in under 2 s and **never reaches an outsider's subscription**; units; remove member (owner only); leaving hands ownership over; the last one out deletes everything. Loosening the read rule made 5 tests fail, including the live-sync one.
- `npm test`: 40 UI tests (helpers, add/validate/filter/search/edit/move/remove, live changes, item removed while open, French plurals, sync status, offline start read-only, sign-out clears the cache, settings).
- `e2e/sync.mjs`, two Pixel-size browsers on the local stack: add 184 ms, move 785 ms, remove 181 ms (each includes saving). **Done-when target (under 2 s) met.**
- `e2e/offline.mjs`, production build with service worker: reload with no network and an expired token shows the cached inventory in under 0.1 s, read-only; editing returns online.

**Owner check (the "Done when" test)**
- [ ] On two phones (or a phone and a computer) in the same household: add an item on one, it appears on the other within 2 seconds; move it and remove it the same way.
- [ ] Airplane mode: the installed app opens and shows the inventory; changes are disabled until the connection returns.

**Known limits / notes**
- Expiry dates are typed by hand for now (estimates come in M4). Expiring Soon uses a fixed 3 days until the M4 setting.
- No offline editing (read-only, as planned).
- Receipt scanning: requested by the owner, then put on hold (`docs/BACKLOG.md`).

## Owner addition (during M3): accent color — 2026-12-17

**Built:** Settings → Preferences → **Color**: 8 preset colors or any color from the phone's picker, applied at once to the whole app and remembered on the phone. Custom colors that would be hard to read on the dark background are lightened a little (the screen says so).

**Verified here:** 6 new tests (every preset readable, text on buttons readable, dark custom color lightened, saved value restored and checked, French labels); in a Pixel-size browser on the local stack, purple and teal recolor Settings and Home, the choice survives a reload, and a navy pick is lightened to a readable blue.

**Owner check**
- [ ] On the phone: More → Color, pick a color; the buttons, tabs and icons change, and the color is still there after closing and reopening the app.

**App icon (owner request, same day):** the installed app's icon now follows the chosen color (8 icon sets; custom colors use the closest). Verified: 4 new tests (icon files exist for every color, links switch, closest color, tab icon matches the main icon); in Chromium, a purple choice makes the browser read `manifest-purple.webmanifest` with purple icons and no installability errors.

**App icon changed to white (owner request, same day):** the per-color icons were removed; the icon is now a white hat on the dark background for everyone (`public/favicon.svg`, icons regenerated). A test checks that choosing a color no longer changes the icon or manifest links.
- [ ] On the Android phone: the Home Screen icon becomes the white hat (Chrome checks about once a day; accept "update the app icon" if asked).
