# Technical decisions

Short records of choices not fixed by the Development Plan. Newest last.

## 2026-12-17 (M0)

- **Hosting: Cloudflare (owner approved), as a Worker with static assets** rather than classic Pages. The owner's dashboard created a Workers Builds project, which is what Cloudflare now recommends for new sites. Same free cost; it builds on every push to GitHub. `wrangler.jsonc` at the root publishes `apps/web/dist` and sends unknown paths to `index.html`. Dashboard settings: build command `npm run build`, deploy command `npx wrangler deploy`, root directory empty, Node version from `.nvmrc`. No Cloudflare key lives in this repo or in the agent's environment.
- **Node 26** (current LTS, "Lithium") in `.nvmrc` for CI and Cloudflare. Code also runs on Node 22+.
- **TypeScript 6.0, not 7.** TypeScript 7 (the native compiler) is out, but `typescript-eslint` supports only `<6.1`. Move to 7 when the linter supports it.
- **npm workspaces** (`apps/*`, later `packages/*`) instead of pnpm: one less tool to install.
- **`packages/shared` is not created yet.** It arrives with its first real content (types and the shelf-life table) in M1/M2, so there is no empty package to maintain.
- **Icons: small inline SVGs** in `apps/web/src/components/icons.tsx` instead of an icon library, to avoid a dependency for about 15 icons. Food-category illustrations (Spec 11, deviation 1) will need an open-licensed set; choose it in M2.
- **PWA: `vite-plugin-pwa`** (Workbox `generateSW`, auto-update). Precaches the app shell so the app opens offline. App icons are generated from `apps/web/public/favicon.svg` with `npm run generate-pwa-assets -w apps/web`.
- **Theme tokens** live once in `apps/web/src/index.css` (`@theme`, Tailwind 4). Each token is both a Tailwind utility and a CSS variable.
- **Language:** the browser language picks the default (any `fr-*` gives `fr-CA`), and the choice is remembered on the device. A temporary language switch is on the More tab, so French can be tested now. M2 moves it into Settings.

## 2026-12-17 (M1)

- **Sign-in email carries a 6-digit code and a magic link.** Same Supabase `signInWithOtp` call as the plan's magic link; the email template adds the code. Reason: an iPhone Home Screen app does not share storage with Safari, and some mail apps (Outlook, Gmail) open links in their own browser, so a link alone can sign people in to the wrong place. Typing the code always signs in inside the installed app. Template: `supabase/templates/sign-in.html` (English and French).
- **Implicit auth flow (supabase-js default), not PKCE**, so the link still works when it opens in a different browser from the one that asked for it.
- **One household per user** in the MVP (unique `household_members.user_id`). Multi-household is M10.
- **Access-granting rows are created only by `SECURITY DEFINER` functions** (`create_household`, `create_invite`, `join_household`), never by direct insert. Tables get explicit, column-level grants; `anon` gets nothing.
- **Invite codes:** 8 characters from an alphabet without look-alikes (no 0/O, 1/I/L), single use, valid 72 hours, one live code per household. Unknown, used and expired codes all return the same `invalid_invite` error.
- **`profiles` table** holds the Spec's User fields (display name, language, time zone, days before expiry). Email stays in `auth.users`.
- **Hosted database changes are applied by GitHub Actions** (`deploy-supabase.yml`: `supabase db push` + `supabase config push`). Secrets live in GitHub Actions secrets. The agent's environment cannot reach supabase.co and never holds them.
- **Production Supabase URL and publishable key are committed** in `apps/web/.env.production`. They are public by design (shipped to every browser anyway); Row-Level Security protects the data.
- **Backend behind interfaces:** `apps/web/src/services/types.ts` (`AuthService`, `HouseholdService`, `ProfileService`), Supabase implementation in `services/supabase.ts`, in-memory fake for UI tests.
- **Supabase CLI 3** is a root dev dependency; its config is `supabase/config.jsonc`.
