// App icons in every preset accent colour (Settings → Color), in public/icons/<ICON_SET>/<id>/.
// Run after changing public/favicon.svg or the colour list in src/lib/accents.ts:
//   npm run generate-color-icons -w apps/web
// A new drawing needs a new ICON_SET (src/lib/accents.ts): Chrome never downloads an installed
// app's icon again from an address it already knows.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { ACCENTS, DEFAULT_ACCENT, ICON_SET } from '../src/lib/accents.ts'

const base = readFileSync('public/favicon.svg', 'utf8')
if (!base.includes(DEFAULT_ACCENT.toUpperCase())) throw new Error('favicon.svg must draw with the default accent')
for (const a of ACCENTS) {
  mkdirSync(`public/icons/${ICON_SET}/${a.id}`, { recursive: true })
  writeFileSync(`public/icons/${ICON_SET}/${a.id}/favicon.svg`, base.replaceAll(DEFAULT_ACCENT.toUpperCase(), a.hex.toUpperCase()))
}
execFileSync('npx', ['pwa-assets-generator', '--config', 'pwa-assets.colors.config.ts', '--manifest', 'false'], { stdio: 'inherit' })
