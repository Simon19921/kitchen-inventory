# External services and free-tier limits

Free-tier limits change often. Re-check this page at the start of M3 and M8 (Development Plan, section 1).

**Last checked:** 2026-12-17 (M0, and again before M3).

**How it was checked:** this build environment cannot open supabase.com, developers.cloudflare.com or ai.google.dev directly. For Supabase and Cloudflare, the numbers below come from the official documentation source files in the vendors' public GitHub repos (`supabase/supabase` and `cloudflare/cloudflare-docs`), which is the same text the docs sites publish. Gemini's numbers were read by the owner from their own Google AI Studio project.

## Supabase (Free plan): database, auth, realtime, Edge Functions

Source: `apps/docs/content/guides/platform/billing-on-supabase.mdx`, `free-project-pausing.mdx`, `backups.mdx`, `functions/limits.mdx`.

| Item | Free plan |
| --- | --- |
| Free projects | 2 (across all orgs you own or administer; paused projects don't count) |
| Database size | 500 MB per project |
| Egress | 5 GB / month |
| Monthly active users | 50,000 |
| File storage | 1 GB (not used: we store no photos) |
| Edge Function invocations | 500,000 / month (per organization) |
| Edge Function limits | 150 s wall clock, 2 s CPU time per worker, 100 functions per project |
| Realtime messages | 2 million / month |
| Realtime peak connections | 200 |
| Backups | **None on Free.** Supabase recommends regular `supabase db dump` exports. Confirms the Spec's Export data button is needed. |
| Pausing | Paused after ~7 days of low database activity. Warning email ~1 week before. Restorable from the dashboard for up to 1 year. "A few user requests to the database each day" is enough to avoid it. |

**Auth email (checked 2026-12-17, `auth/auth-smtp.mdx` and `packages/shared-data/config.ts`):** without a custom SMTP server, Supabase sends sign-in emails **only to members of the project's organization team**, and at most **2 emails per hour** for the whole project (same on every plan). Custom SMTP (any provider, works on Free) removes the team-only rule; the limit then defaults to 30/hour. **Custom email templates also need custom SMTP on the Free plan** (the hosted API answers `entitlement_required: auth.email_templates`). Sessions last until sign-out (refresh tokens don't expire by default), so a household only needs a few emails a month.

Edge Functions use (M3): one call per photo batch or typed change; far below 500,000 a month. Each call mostly waits on Gemini (wall clock, up to the 150 s limit; the provider stops after 110 s), not CPU. Re-checked for M3 on 2026-12-17: same figures as the M0 check (same day).

Realtime use (M2): each open app holds one connection and receives one message per inventory change, so a household uses a handful of the 200 connections and far less than 1% of the 2 million messages a month.

Expected household use is far below every quota. Pausing is the real risk: a daily expiry-push job that queries the database (M4) also serves as a keep-alive.

## Cloudflare Workers with static assets (Free plan): hosting

Source: `cloudflare-docs` → `workers/static-assets/billing-and-limitations.mdx`, `workers/ci-cd/builds/limits-and-pricing.mdx`.

The owner's dashboard created a Workers Builds project (Cloudflare's current default), not classic Pages. See `docs/DECISIONS.md`.

| Item | Free plan |
| --- | --- |
| Requests to static assets | Free and unlimited (we run no Worker script) |
| Builds | 3,000 build minutes / month, 1 at a time, 20-minute timeout (one build takes about 1 minute) |
| HTTPS | Automatic on `*.workers.dev` (needed for camera, service worker, install) |

For comparison, classic Pages Free: 500 builds / month, 20,000 files per site, preview URL per branch.

## Brevo (Free plan): sign-in emails (custom SMTP for Supabase Auth)

Checked 2026-12-17 (Brevo help center and third-party reviews; brevo.com is not reachable from the build environment).

| Item | Free plan |
| --- | --- |
| Emails | 300 per day (transactional + marketing combined), resets at 00:00 UTC |
| SMTP relay | `smtp-relay.brevo.com`, port 587; the login and the SMTP key come from Brevo → SMTP & API |
| Sender address | Free-mail senders (gmail.com, hotmail.com…) cannot be authenticated, so Brevo rewrites them to a `brevosend.com` address. A domain we own and authenticate (DKIM, DMARC) would fix that later. |

Supabase applies its own email rate limit on top: 30 per hour (set in `supabase/config.jsonc`, `auth.rate_limit.email_sent`).

## Google Gemini API (free tier): AI (needed from M3)

**Verified 2026-12-17** by the owner from Google AI Studio → "Limite de débit de l'API Gemini", project *Kitchen-Inventory*, free tier ("Niveau sans frais"). Limits are per project and **per model** (each model has its own quota).

Text-output models that matter for this app:

| Model | RPM | TPM | RPD |
| --- | --- | --- | --- |
| Gemini 3.8 Flash | 5 | 250K | 20 |
| Gemini 3.6 Flash | 5 | 250K | 20 |
| Gemini 3 Flash | 5 | 250K | 20 |
| Gemini 4 Hydrogen | 5 | 250K | 20 |
| Gemini 3.5 Flash Lite | 15 | 250K | 500 |
| Gemini 3.1 Flash Lite | 15 | 250K | 500 |
| Gemini 2.5 Flash Lite | 10 | 250K | 20 |
| Gemma 4 26B / Gemma 4 31B (open models) | 30 | 16K | 14,400 |
| Gemini 3.1 Pro, Gemini 4 Neon, Gemini 4 Carbon, Gemini 2 Flash / Flash Lite | 0 | 0 | 0 (not on free tier) |

Other: Gemini Embedding 1/2: 100 RPM, 30K TPM, 1K RPD (possibly useful for product matching in M8). Search grounding on Gemini 3 and newer: 0/day.

**What this means for the app (to settle in M3):**
- Flash-class models: about 20 requests/day each. Too few to rely on one alone for a household.
- Flash-Lite models: 500/day each. Likely the default for typed updates, recipe chat and matching.
- Gemma 4: 14,400/day but only 16K tokens per minute. Tried in M3 as the last fallback for typed changes: it failed the first eval (see below), so it is not used for now.
- Plan: an ordered model list per task inside the Gemini provider (best model first, then fall back to the next model when one returns a rate-limit error), plus a clear "daily AI limit reached" message with manual entry. All behind `AIProvider`.
- Free-tier prompts may be used by Google to improve its products (Spec section 3). Only food photos, inventory text and recipe prompts are sent.
**As built in M3:** photos try Gemini 3.8 Flash → 3.6 Flash → 3 Flash → 3.5 Flash-Lite → 3.1 Flash-Lite (one request carries up to 4 photos); typed changes try 3.1 Flash-Lite → 3.5 Flash-Lite → 3.8 Flash (3.1 first: equally accurate and never overloaded in the eval). API IDs (from the key's model list, 2026-12-17): `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3-flash-preview`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. Gemma 4 (`gemma-4-31b-it`) answered 503 or invalid JSON in the first eval, so it is not used. The app also caps each household at 30 photo requests and 60 typed changes a day. Rough capacity for all households together: 60 Flash photo requests a day (240 photos), then about 1,000 on Flash-Lite; typed changes about 1,000 a day. The AI eval re-checks the model IDs each run. A full eval run uses about 14 requests per text model (Flash-Lite only by default) and one request per golden case per photo model.

**API fields used** (checked 2026-12-17 against the API's discovery document, revision 20261217): `POST v1beta/models/{model}:generateContent` with header `x-goog-api-key`; `generationConfig.responseMimeType` + `responseJsonSchema`, `thinkingConfig.thinkingLevel` (not on Gemma), `mediaResolution` (`MEDIA_RESOLUTION_MEDIUM` for photos); images as `inlineData`. Temperature is ignored by Gemini 3.6 Flash and newer, so it is not set. `GET v1beta/models` lists the models a key can use.

- Free tier not available in the EEA, UK or Switzerland. Canada works (the owner's project is on the free tier).

## GitHub (Free): source control and CI

- Unlimited private repos. GitHub Actions: 2,000 minutes/month on private repos, unlimited on public repos (long-standing limits, not re-verified this session; CI here takes about 1 minute per run).
