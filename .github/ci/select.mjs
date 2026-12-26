// Which CI jobs a branch push needs (owner request 2026-12-26): the tests run only when the change can affect them.
//
//   node .github/ci/select.mjs <file with the changed paths, one per line>
//
// Prints `app=true|false`, `db=true|false` and `why=…` for $GITHUB_OUTPUT. When in doubt, it runs the tests:
//   - app: lint, types, unit tests, build and the browser tests. False only when every changed file is outside the app:
//     Claude's own files, the reviewer's scripts, the other workflows, documents.
//   - db: the database tests on the local stack. False only when every app file changed is one they cannot reach:
//     screens and the rest of `apps/web/src` that nothing under `supabase/` imports (`ai/` through it), `apps/web/public`,
//     `android/`, `e2e/`. What they reach is found again on every run by following the imports, so no list to keep.
// A push to `main` and a run by hand run everything without asking this script (ci.yml).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

const ROOT = process.cwd()

/** Files that no CI test reads: a change made only of these runs no tests. Everything else counts as the app. */
export const outsideApp = (f) =>
  f.startsWith('docs/') ||
  f.endsWith('.md') ||
  f.startsWith('.claude/') ||
  f.startsWith('.github/claude-review/') ||
  (f.startsWith('.github/workflows/') && f !== '.github/workflows/ci.yml') ||
  f === 'LICENSE'

/** App files that the database tests can't reach unless something under `supabase/` or `ai/` imports them. */
const webOnly = (f) =>
  f.startsWith('apps/web/src/') || f.startsWith('apps/web/public/') || f.startsWith('android/') || f.startsWith('e2e/')

const CODE = /\.(ts|tsx|mts|js|mjs|json)$/
const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((n) => {
        const p = join(dir, n)
        return n === 'node_modules' ? [] : statSync(p).isDirectory() ? walk(p) : [p]
      })
    : []

/** Relative imports of a file: `import … from`, `export … from`, `import '…'` and `import('…')`. */
const IMPORTS = /(?:\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g
/** Files opened by a fixed path: `new URL('../x', …)` from the file's folder, `readFile('x')` and `readFileSync('x')` from the root. */
const OPENED = /\b(new URL|readFile(?:Sync)?)\(\s*['"]((?:\.{1,2}|apps|ai|android|data|e2e|supabase)\/[^'"]+)['"]/g
/** A path that is only known at run time: a file read or imported by anything else than a fixed text. */
const AT_RUN_TIME =
  /import\.meta\.glob|\breadFile(?:Sync)?\((?!\s*(?:['"]|new URL\(\s*['"]))|\bnew URL\((?!\s*['"])[^;]*?import\.meta\.url|\bimport\((?!\s*['"])/
const EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.json', '/index.ts', '/index.tsx', '/index.js']

/**
 * Every file that the database side reaches: the files under `supabase/` (but not the functions' unit tests,
 * which run with the app's) and what they import or open, again and again (`ai/` too, through the functions). `null` when it can't be sure: an import
 * it can't find, or a file there that reads files by a path only known at run time.
 */
export function reachedFromDb(root = ROOT) {
  const start = walk(join(root, 'supabase'))
    .map((p) => relative(root, p))
    .filter((f) => CODE.test(f) && !(f.startsWith('supabase/functions/') && /\.test\.ts$/.test(f)))
  const seen = new Set()
  const todo = [...start]
  while (todo.length) {
    const f = todo.pop()
    if (seen.has(f)) continue
    seen.add(f)
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(f)) continue
    const text = readFileSync(join(root, f), 'utf8')
    // A path built at run time can't be followed. Only the database side's own files are looked at for this:
    // a file of the app that it imports is already counted whole.
    if (!f.startsWith('apps/') && AT_RUN_TIME.test(text)) return null
    const wanted = [...text.matchAll(IMPORTS)]
      .filter(([, spec]) => spec.startsWith('.'))
      .map(([, spec]) => join(dirname(f), spec.replace(/\?.*$/, '')))
    for (const [, how, path] of text.matchAll(OPENED)) wanted.push(how === 'new URL' ? join(dirname(f), path) : path)
    for (const base of wanted.map((p) => normalize(p))) {
      const found = EXTENSIONS.map((e) => base + e).find((p) => existsSync(join(root, p)) && statSync(join(root, p)).isFile())
      if (!found) return null
      todo.push(found)
    }
  }
  return seen
}

export function select(changed, root = ROOT) {
  const files = changed.map((f) => f.trim()).filter(Boolean)
  if (!files.length) return { app: true, db: true, why: 'no changed files found: everything runs' }
  const app = files.filter((f) => !outsideApp(f))
  if (!app.length) return { app: false, db: false, why: 'nothing in the app changed' }
  const maybeDb = app.filter((f) => !webOnly(f))
  if (maybeDb.length) return { app: true, db: true, why: `a file the database tests may use changed (${maybeDb[0]})` }
  const reached = reachedFromDb(root)
  if (!reached) return { app: true, db: true, why: 'imports of the database side not all found: everything runs' }
  const hit = app.find((f) => reached.has(f))
  if (hit) return { app: true, db: true, why: `a file the database side uses changed (${hit})` }
  return { app: true, db: false, why: 'only screens and other files the database tests do not use changed' }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const r = select(readFileSync(process.argv[2], 'utf8').split('\n'))
    console.log(`app=${r.app}\ndb=${r.db}\nwhy=${r.why}`)
  } catch (e) {
    // Never a skipped test because of a fault here.
    console.log(`app=true\ndb=true\nwhy=selection failed (${String(e).split('\n')[0]}): everything runs`)
  }
}
