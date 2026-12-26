// node --test .github/ci/ (run first by CI's `changes` job, from the repo's root).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { reachedFromDb, select } from './select.mjs'

test('documents and Claude files only: no tests', () => {
  assert.deepEqual(
    { ...select(['docs/PROGRESS.md', '.claude/skills/my-ship/SKILL.md', '.github/claude-review/review.sh', '.github/workflows/android.yml']), why: '' },
    { app: false, db: false, why: '' },
  )
})

test('nothing found, the selection itself or CI changed: everything', () => {
  for (const changed of [[], [''], ['.github/ci/select.mjs'], ['.github/workflows/ci.yml'], ['package-lock.json'], ['.nvmrc']]) {
    const r = select(changed)
    assert.equal(r.app && r.db, true, `${changed}: ${r.why}`)
  }
})

test('the database side: database tests too', () => {
  for (const f of ['supabase/migrations/20990101000000_x.sql', 'supabase/functions/_shared/ai/fake.ts', 'ai/prompts.ts', 'data/foods.json', 'apps/web/package.json', 'apps/web/vite.config.ts'])
    assert.equal(select([f]).db, true, f)
})

test('an app file the database tests import: database tests too', () => {
  for (const f of ['apps/web/src/services/supabase.ts', 'apps/web/src/services/types.ts', 'apps/web/src/lib/shelfLife.ts'])
    assert.deepEqual([select([f]).app, select([f]).db], [true, true], f)
})

test('screens only: app tests, no database tests', () => {
  for (const f of ['apps/web/src/pages/AislesPage.tsx', 'apps/web/src/components/AppShell.tsx', 'android/app/build.gradle.kts', 'e2e/back.mjs']) {
    const r = select([f, 'docs/PROGRESS.md'])
    assert.deepEqual([r.app, r.db], [true, false], `${f}: ${r.why}`)
  }
})

test('what the database side reaches is found by following its imports', () => {
  const reached = reachedFromDb()
  assert.ok(reached, 'every import of the database side is found')
  assert.ok(reached.has('apps/web/src/services/supabase.ts'), 'the database tests import the app’s database service')
  assert.ok(!reached.has('apps/web/src/pages/AislesPage.tsx'))
})

function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'select-'))
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true })
    writeFileSync(join(root, f), text)
  }
  return root
}

test('follows imports again and again, of every kind', () => {
  const root = repo({
    'supabase/tests/a.test.ts': "import { b } from '../../apps/web/src/b'\nimport type {\n  C,\n} from '../../apps/web/src/c.ts'\nconst d = await import('../../apps/web/src/d')",
    'supabase/functions/x/index.ts': "export * from '../../../apps/web/src/e.json'\nimport '../../../apps/web/src/f.js'",
    'supabase/functions/x/index.test.ts': "import '../../../apps/web/src/only-in-unit-test'",
    'apps/web/src/b.ts': "import { g } from './g?raw'",
    'apps/web/src/c.ts': '',
    'apps/web/src/d.tsx': '',
    'apps/web/src/e.json': '{}',
    'apps/web/src/f.js': '',
    'apps/web/src/g.ts': '',
    'apps/web/src/screen.tsx': '',
  })
  assert.deepEqual([...reachedFromDb(root)].filter((f) => f.startsWith('apps/')).sort(), ['b.ts', 'c.ts', 'd.tsx', 'e.json', 'f.js', 'g.ts'].map((f) => `apps/web/src/${f}`))
  assert.equal(select(['apps/web/src/screen.tsx'], root).db, false)
  assert.equal(select(['apps/web/src/g.ts'], root).db, true)
})

test('a file opened by a fixed path counts too', () => {
  const root = repo({
    'supabase/tests/a.test.ts': "readFileSync(new URL('../../apps/web/src/words.txt', import.meta.url))\nreadFileSync('apps/web/src/list.css', 'utf8')",
    'apps/web/src/words.txt': '',
    'apps/web/src/list.css': '',
  })
  assert.deepEqual([...reachedFromDb(root)].filter((f) => f.startsWith('apps/')).sort(), ['apps/web/src/list.css', 'apps/web/src/words.txt'])
})

test('a test file of another folder that a database test uses: database tests too', () => {
  const root = repo({ 'supabase/tests/a.test.ts': "import x from '../../e2e/fixtures/list.json'", 'e2e/fixtures/list.json': '{}', 'e2e/back.mjs': '' })
  assert.equal(select(['e2e/fixtures/list.json'], root).db, true)
  assert.equal(select(['e2e/back.mjs'], root).db, false)
})

test('an import it cannot find, or a path only known at run time: database tests run', () => {
  for (const text of [
    "import { x } from '../../apps/web/src/gone'",
    'readFileSync(new URL(`../${name}`, import.meta.url))',
    'const file = new URL(`../${name}.json`, import.meta.url)\nreadFileSync(file)',
    "const file = '../../apps/web/src/screen.tsx'\nawait readFile(file)",
    'await import(name)',
  ]) {
    const root = repo({ 'supabase/tests/a.test.ts': text, 'apps/web/src/screen.tsx': '' })
    assert.equal(reachedFromDb(root), null, text)
    assert.equal(select(['apps/web/src/screen.tsx'], root).db, true, text)
  }
})
