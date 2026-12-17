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
