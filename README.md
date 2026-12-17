# Kitchen Inventory

Household fridge, freezer and pantry tracker with recipe ideas and price checks. Installable web app (PWA), Android first.

Read `CLAUDE.md` and `docs/SPEC.md` first. Progress: `docs/PROGRESS.md`.

## Develop

```sh
npm install
npm run dev        # http://localhost:5173
npm run lint && npm run typecheck && npm test && npm run build
```

Requires Node 22+ (Node 26 LTS recommended, see `.nvmrc`). Local backend: `npm run db:start` (needs Docker), then copy `.env.example` to `apps/web/.env.local` and fill in the publishable key from `npx supabase status`. Security tests: `npm run test:rls`.
