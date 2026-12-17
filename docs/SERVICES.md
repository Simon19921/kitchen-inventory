# External services and free-tier limits

Free-tier limits change often. Re-check this page at the start of M3 and M8 (Development Plan, section 1).

**Last checked:** 2026-12-17 (M0).

**How it was checked:** this build environment cannot open supabase.com, developers.cloudflare.com or ai.google.dev directly. For Supabase and Cloudflare, the numbers below come from the official documentation source files in the vendors' public GitHub repos (`supabase/supabase` and `cloudflare/cloudflare-docs`), which is the same text the docs sites publish. Gemini's docs are not published that way, so its numbers are **unverified** until the owner confirms them in Google AI Studio.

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

## Google Gemini API (free tier): AI (needed from M3)

**Unverified** (official page not reachable from the build environment). Third-party reports from Sept–Nov 2026 agree roughly on:

| Model (free tier) | Requests/min | Requests/day |
| --- | --- | --- |
| Gemini Flash (current: reported as 3.8 Flash) | ~5 | ~20 |
| Gemini Flash-Lite | ~15 | ~500 |
| Pro models | 0 (not on free tier) | 0 |

- Limits apply per Google Cloud project, not per API key.
- Free-tier prompts may be used by Google to improve its products (Spec section 3). Only food photos, inventory text and recipe prompts are sent.
- The free tier is not available in the EEA, UK or Switzerland. Canada is believed to be eligible; the owner confirms by creating a key.

**Risk:** ~20 requests/day on Flash is tight for a household (each photo scan, typed update and recipe question is one request, plus one retry on invalid JSON). Plan for M3: default to Flash-Lite for text updates, use Flash for photos and recipes, show a clear "daily AI limit reached" message with manual entry (Spec section 6). The `AIProvider` interface lets us swap provider if this proves too small.

**Owner action before M3:** open Google AI Studio → your project → Rate limits, and confirm the real numbers so this table can be corrected.

## GitHub (Free): source control and CI

- Unlimited private repos. GitHub Actions: 2,000 minutes/month on private repos, unlimited on public repos (long-standing limits, not re-verified this session; CI here takes about 1 minute per run).
