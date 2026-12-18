// Daily clean-up (review 2026-12-18): what the app no longer needs is deleted for good.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let user: TestUser
let householdId: string

beforeAll(async () => {
  user = await createTestUser('Purge')
  const { data, error } = await createHousehold(user, 'Purge home')
  if (error) throw error
  householdId = (data as { id: string }).id
})

afterAll(async () => {
  await deleteTestUsers([user])
})

const count = (sql: string) => Number(psql(sql).out)
/** 8 letters, different each run (codes are unique across households). */
const code = (prefix: string) => (prefix + Math.random().toString(36).replace(/[^a-z]/g, '').toUpperCase() + 'XXXXXXXX').slice(0, 8)

describe('daily clean-up of old data', () => {
  it('deletes items and list lines removed over 30 days ago, old suggestions, counts and codes; keeps the rest', () => {
    const h = `'${householdId}'`
    const [oldCode, newCode] = [code('PO'), code('PN')]
    const setup = psql(`
      insert into public.inventory_items (household_id, name, location, deleted_at) values
        (${h}, 'Old removed', 'fridge', now() - interval '31 days'),
        (${h}, 'Just removed', 'fridge', now() - interval '1 day'),
        (${h}, 'Still here', 'fridge', null);
      insert into public.shopping_list_items (household_id, name, deleted_at) values
        (${h}, 'Old line', now() - interval '40 days'),
        (${h}, 'Open line', null);
      insert into public.recipe_suggestions (household_id, cache_key, day, language, recipes) values
        (${h}, 'purge:old', current_date - 10, 'en', '[]'),
        (${h}, 'purge:today', current_date, 'en', '[]');
      insert into public.ai_usage (household_id, day, kind, count) values
        (${h}, current_date - 100, 'photo', 3),
        (${h}, current_date - 5, 'photo', 2);
      insert into public.invite_codes (household_id, code, expires_at) values
        (${h}, '${oldCode}', now() - interval '40 days'),
        (${h}, '${newCode}', now() + interval '1 day');
    `)
    expect(setup.error).toBeNull()

    const result = JSON.parse(psql('select private.purge_old_rows()').out)
    expect(result.inventory_items).toBeGreaterThanOrEqual(1)

    const where = `household_id = ${h}`
    expect(psql(`select string_agg(name, ',' order by name) from public.inventory_items where ${where}`).out).toBe('Just removed,Still here')
    expect(psql(`select string_agg(name, ',') from public.shopping_list_items where ${where}`).out).toBe('Open line')
    expect(psql(`select string_agg(cache_key, ',') from public.recipe_suggestions where ${where}`).out).toBe('purge:today')
    expect(count(`select count(*) from public.ai_usage where ${where}`)).toBe(1)
    expect(psql(`select string_agg(code, ',') from public.invite_codes where code in ('${oldCode}', '${newCode}')`).out).toBe(newCode)
  })

  it('runs daily, and only the database can run it', () => {
    expect(psql("select schedule || ' ' || command from cron.job where jobname = 'purge-old-rows'").out).toBe('41 8 * * * select private.purge_old_rows()')
    expect(psql('select private.purge_old_rows()', 'authenticated').error).toMatch(/permission denied/)
  })
})
