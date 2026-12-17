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
- Gemini free-tier numbers in `docs/SERVICES.md` are unverified (owner to confirm in AI Studio before M3). Reported ~20 requests/day on Flash is a risk for the $0 goal.
