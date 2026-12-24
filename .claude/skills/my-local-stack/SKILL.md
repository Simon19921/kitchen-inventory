---
name: my-local-stack
description: Start, repair and use the local Supabase stack (Docker) for this app, build the app against it, and run the database and browser tests (RLS, ai, a11y, layout, sync, offline, back). Use before npm run test:rls or any e2e script, when Docker or Supabase is down ("Cannot connect to the Docker daemon"), or to look at the app in a browser.
---

# Local stack

The hosted Supabase project cannot be reached from the cloud sessions (proxy 403), so all
database, function and browser testing happens on the local stack.

## Start it

```bash
docker ps >/dev/null 2>&1 || {
  # A stale pid file stops dockerd from starting after a session restart.
  rm -f /var/run/docker.pid /var/run/docker/containerd/containerd.pid
  setsid nohup dockerd > /tmp/dockerd.log 2>&1 < /dev/null &
  timeout 60 sh -c 'until docker info >/dev/null 2>&1; do sleep 1; done'
}
npm run db:start            # supabase start, without the services the tests don't use
npx supabase migration up --local   # apply new migrations without wiping data
```

Docker and the preview stop when the session restarts or sleeps. Check both before each browser
run: `ERR_CONNECTION_REFUSED` or an "App not configured" page means one of them is down.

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
# Through node, not npx: stopping npx leaves the server running.
(cd apps/web && setsid nohup node ../../node_modules/vite/bin/vite.js preview --port 4173 --strictPort > /tmp/preview.log 2>&1 < /dev/null &)
for _ in $(seq 1 30); do curl -sf http://localhost:4173/ >/dev/null && break; sleep 1; done

# Scan and typed updates. MOCK_AI=1 answers the AI calls in the browser when the local
# functions can't run; CI runs the real functions with the fake AI instead.
SUPABASE_SECRET_KEY=$SECRET_KEY APP_URL=http://localhost:4173 MOCK_AI=1 node e2e/ai.mjs
# Every screen in English and French with axe-core; any problem fails.
# The two languages at once, in the background (about 3 minutes); SHOTS_ALL=1 keeps every picture.
export SUPABASE_SECRET_KEY=$SECRET_KEY APP_URL=http://localhost:4173 SHOTS_ALL=1
for l in en fr-CA; do A11Y_LANG=$l timeout 400 node e2e/a11y.mjs <scratchpad>/shots > <scratchpad>/a11y-$l.log 2>&1 & done; wait
# Narrow phones, large text and long names, in French: anything cut, covered or too wide fails.
node e2e/layout.mjs <scratchpad>/layout
```

Add `HEADERS_FILE=apps/web/dist/_headers` to `e2e/ai.mjs` to apply the live app's security headers.
In a git worktree, use another port (a second preview also needs `--bypass-lock`), and remove its links to `node_modules` before deleting it.

GitHub's computer has wider letters than this one, like some phones. When `layout.mjs` fails only there,
run it with `FONTCONFIG_FILE` pointing to a small fonts.conf that turns every family into DejaVu Sans.

Other scripts (see the comment at the top of each; give them `APP_URL=http://localhost:4173`):
`e2e/sync.mjs` (two users, real-time), `e2e/offline.mjs` (read-only offline),
`e2e/back.mjs` (the phone's Back, places in lists, Undo). Pass a folder as
the first argument to save screenshots.

Rebuild without the `VITE_SUPABASE_*` overrides afterwards if anything will use `dist/` for
the hosted project. Stop only the preview and processes you started.

## Screenshots for the owner

Use Playwright at a phone size (for example 412×915) with `deviceScaleFactor: 2`, save them in
the session scratchpad (not in the repo), check them yourself, then send them. Never commit
screenshots that show real email addresses.
