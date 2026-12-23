---
name: local-stack
description: Start, repair and use the local Supabase stack (Docker) for this app, build the app against it, and run the database and browser tests (RLS, ai, a11y, sync, offline, invite). Use before npm run test:rls or any e2e script, when Docker or Supabase is down ("Cannot connect to the Docker daemon"), or to look at the app in a browser.
---

# Local stack

The hosted Supabase project cannot be reached from the cloud sessions (proxy 403), so all
database, function and browser testing happens on the local stack.

## Start it

```bash
docker ps >/dev/null 2>&1 || {
  # A stale pid file stops dockerd from starting after a session restart.
  rm -f /var/run/docker.pid /var/run/docker/containerd/containerd.pid
  nohup dockerd > /tmp/dockerd.log 2>&1 &
  sleep 8
}
npm run db:start            # supabase start, without the services the tests don't use
npx supabase migration up --local   # apply new migrations without wiping data
```

`npm run db:reset` re-creates the database from all migrations (wipes local data).
Edge Functions run locally with the fake AI: `supabase/functions/.env` must contain
`AI_PROVIDER=fake` (CI writes it; never put a real key there).

The local keys come from `npx supabase status -o env` (local demo keys, not secrets):

```bash
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
```

## Database tests

```bash
npm run test:rls
```

A port conflict on 54322 in CI is a runner problem, not the code: re-run.

## Browser tests

Use the built app, not the dev server (the dev server compiles on first load and can reload
mid-test). Playwright and Chromium are pre-installed in cloud sessions; don't install them.

```bash
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" npm run build
(cd apps/web && nohup npx vite preview --port 4173 --strictPort > /tmp/preview.log 2>&1 &)
for _ in $(seq 1 30); do curl -sf http://localhost:4173/ >/dev/null && break; sleep 1; done

# Scan and typed updates. MOCK_AI=1 answers the AI calls in the browser when the local
# functions can't run; CI runs the real functions with the fake AI instead.
SUPABASE_SECRET_KEY=$SECRET_KEY APP_URL=http://localhost:4173 MOCK_AI=1 node e2e/ai.mjs
# Every screen in English and French with axe-core; any problem fails.
SUPABASE_SECRET_KEY=$SECRET_KEY APP_URL=http://localhost:4173 node e2e/a11y.mjs
```

Other scripts (see the comment at the top of each): `e2e/sync.mjs` (two users, real-time),
`e2e/offline.mjs` (read-only offline), `e2e/invite.mjs` (invite links),
`e2e/back.mjs` (the phone's Back, places in lists, Undo). Pass a folder as
the first argument to save screenshots.

Rebuild without the `VITE_SUPABASE_*` overrides afterwards if anything will use `dist/` for
the hosted project. Stop only the preview and processes you started.

## Screenshots for the owner

Use Playwright at a phone size (for example 412×915) with `deviceScaleFactor: 2`, save them in
the session scratchpad (not in the repo), check them yourself, then send them. Never commit
screenshots that show real email addresses.
