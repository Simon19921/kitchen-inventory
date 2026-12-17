// App icons in every preset accent colour (Settings → Color). Orange uses the main icons in
// public/; each other colour gets public/icons/<id>/. Run after changing public/favicon.svg or
// the colour list in src/lib/theme.ts: npm run generate-color-icons -w apps/web
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { ACCENTS, DEFAULT_ACCENT } from '../src/lib/accents.ts'

const base = readFileSync('public/favicon.svg', 'utf8')
if (!base.includes(DEFAULT_ACCENT.toUpperCase())) throw new Error('favicon.svg must draw with the default accent')
for (const a of ACCENTS.filter((x) => x.hex !== DEFAULT_ACCENT)) {
  mkdirSync(`public/icons/${a.id}`, { recursive: true })
  writeFileSync(`public/icons/${a.id}/favicon.svg`, base.replaceAll(DEFAULT_ACCENT.toUpperCase(), a.hex.toUpperCase()))
}
execFileSync('npx', ['pwa-assets-generator', '--config', 'pwa-assets.colors.config.ts', '--manifest', 'false'], { stdio: 'inherit' })
