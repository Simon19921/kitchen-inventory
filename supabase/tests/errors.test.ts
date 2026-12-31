// Error log for debugging (owner answer 2026-12-18): signed-in people add a line through
// log_app_error; nobody reads the table through the app. Run: npm run test:rls (local stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, createGuest, createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let ann: TestUser
let guest: TestUser
const code = `test-${Date.now()}`
const count = (c = code) => Number(psql(`select count(*) from diagnostics.app_errors where code = '${c}'`).out)

beforeAll(async () => {
  ann = await createTestUser('Ann')
  // A member: someone in no household can fill only a small part of the log (review of 2026-12-30).
  await createHousehold(ann, 'Maison A')
  guest = await createGuest()
})

afterAll(async () => {
  psql(`delete from diagnostics.app_errors where code like 'test-%'`)
  await deleteTestUsers([ann, guest].filter(Boolean))
})

describe('error log', () => {
  it('a signed-in person adds one line, with no user or household on it', async () => {
    const r = await ann.client.rpc('log_app_error', {
      p_kind: 'crash', p_code: code, p_screen: 'recipes', p_version: '0.1.0+abc1234', p_detail: 'TypeError at index-Ab12.js:1:2345',
    })
    expect(r.error).toBeNull()
    expect(count()).toBe(1)
    expect(psql(`select kind || ' ' || screen || ' ' || version || ' ' || detail from diagnostics.app_errors where code = '${code}'`).out).toBe(
      'crash recipes 0.1.0+abc1234 TypeError at index-Ab12.js:1:2345',
    )
    const columns = psql(`select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'diagnostics' and table_name = 'app_errors'`).out
    expect(columns).toBe('id,at,kind,code,screen,version,detail,platform')
  })

  it('says which kind of app it came from, and takes the Android app’s own crashes (2026-12-21)', async () => {
    const r = await ann.client.rpc('log_app_error', {
      p_kind: 'native', p_code: `${code}-native`, p_screen: '', p_version: '1.42', p_detail: 'NullPointerException at MainActivity.java:120', p_platform: 'android-app',
    })
    expect(r.error).toBeNull()
    expect(psql(`select kind || ' ' || platform from diagnostics.app_errors where code = '${code}-native'`).out).toBe('native android-app')
    // An app still open on the old version sends five arguments: still accepted, platform empty.
    expect((await ann.client.rpc('log_app_error', { p_kind: 'request', p_code: `${code}-old-app`, p_screen: 'home', p_version: '1' })).error).toBeNull()
    expect(psql(`select coalesce(platform, 'none') from diagnostics.app_errors where code = '${code}-old-app'`).out).toBe('none')
    expect((await ann.client.rpc('log_app_error', { p_kind: 'crash', p_code: `${code}-bad`, p_screen: '', p_version: '1', p_platform: 'Ann’s phone' })).error).not.toBeNull()
    psql(`delete from diagnostics.app_errors where code in ('${code}-native', '${code}-old-app')`)
  })

  it('refuses free text: a food name with spaces in the code, an email, an unknown kind', async () => {
    const bad = [
      { p_kind: 'request', p_code: 'milk 2 L', p_screen: 'home', p_version: '1' },
      { p_kind: 'request', p_code: code, p_screen: 'someone@example.com', p_version: '1' },
      { p_kind: 'request', p_code: code, p_screen: 'home', p_version: '1', p_detail: 'Ann’s “milk”' },
      { p_kind: 'note', p_code: code, p_screen: 'home', p_version: '1' },
    ]
    for (const args of bad) expect((await ann.client.rpc('log_app_error', args)).error, JSON.stringify(args)).not.toBeNull()
    expect(count()).toBe(1)
  })

  it('a visitor who is not signed in cannot write', async () => {
    const r = await anonClient().rpc('log_app_error', { p_kind: 'crash', p_code: `${code}-anon`, p_screen: '', p_version: '1' })
    expect(r.error).not.toBeNull()
    expect(count(`${code}-anon`)).toBe(0)
  })

  it('nobody reads it through the app, not even with the server key', async () => {
    for (const role of ['authenticated', 'anon']) {
      expect(psql('select count(*) from diagnostics.app_errors', role).error, role).toMatch(/permission denied/)
    }
    const admin = await adminClient().schema('diagnostics').from('app_errors').select('id')
    expect(admin.error).not.toBeNull()
  })

  it('stops at 200 lines an hour and deletes lines older than 30 days', async () => {
    psql(`insert into diagnostics.app_errors (at, kind, code, screen, version) values (now() - interval '31 days', 'request', '${code}-old', 'home', '1')`)
    psql(`insert into diagnostics.app_errors (kind, code, screen, version) select 'request', '${code}-fill', 'home', '1' from generate_series(1, 200 - (select count(*) from diagnostics.app_errors where at > now() - interval '1 hour')::int)`)
    expect((await ann.client.rpc('log_app_error', { p_kind: 'request', p_code: `${code}-over`, p_screen: 'home', p_version: '1' })).error).toBeNull()
    expect(count(`${code}-over`)).toBe(0)
    psql(`delete from diagnostics.app_errors where code = '${code}-fill'`)
    expect((await ann.client.rpc('log_app_error', { p_kind: 'request', p_code: `${code}-next`, p_screen: 'home', p_version: '1' })).error).toBeNull()
    expect(count(`${code}-next`)).toBe(1)
    expect(count(`${code}-old`)).toBe(0)
  })

  it('someone in no household stops at 20 lines an hour in all; a member’s line still gets in', async () => {
    psql(`insert into diagnostics.app_errors (kind, code, screen, version) select 'request', '${code}-fill', 'home', '1' from generate_series(1, greatest(0, 20 - (select count(*) from diagnostics.app_errors where at > now() - interval '1 hour')::int))`)
    expect((await guest.client.rpc('log_app_error', { p_kind: 'request', p_code: `${code}-guest`, p_screen: 'home', p_version: '1' })).error).toBeNull()
    expect(count(`${code}-guest`)).toBe(0)
    expect((await ann.client.rpc('log_app_error', { p_kind: 'request', p_code: `${code}-member`, p_screen: 'home', p_version: '1' })).error).toBeNull()
    expect(count(`${code}-member`)).toBe(1)
    psql(`delete from diagnostics.app_errors where code like '${code}-%'`)
  })
})
