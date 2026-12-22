// How long the AI usage counts are kept (privacy text: a household's daily counts 90 days, each
// person's 7 days). Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let user: TestUser
let household: string
/** Today in Québec, as use_ai_quota counts days. */
const today = "(now() at time zone 'America/Toronto')::date"

beforeAll(async () => {
  user = await createTestUser('Usage')
  household = (await createHousehold(user, 'Usage home')).data.id
})

afterAll(async () => {
  await deleteTestUsers([user])
})

const daysKept = (table: string, where: string) =>
  psql(`select string_agg((${today} - day)::text, ',' order by day) from ${table} where ${where}`).out

describe('AI usage counts clean-up', () => {
  it('the household’s counts go after 90 days', () => {
    const setup = psql(`
      insert into public.ai_usage (household_id, day, kind, count)
      select '${household}', ${today} - n, 'text', 1 from unnest(array[91, 90, 89, 0]) as n
    `)
    expect(setup.error).toBeNull()
    expect(psql('select private.purge_old_rows()').error).toBeNull()
    expect(daysKept('public.ai_usage', `household_id = '${household}'`)).toBe('90,89,0')
  })

  it('a person’s counts go after 7 days, at their next AI request', async () => {
    const setup = psql(`
      insert into private.ai_usage_by_person (user_id, day, kind, count)
      select '${user.id}', ${today} - n, 'text', 1 from unnest(array[30, 8, 7, 1]) as n
    `)
    expect(setup.error).toBeNull()
    const { error } = await user.client.rpc('use_ai_quota', { p_kind: 'text', p_amount: 1, p_household_id: household })
    expect(error).toBeNull()
    expect(daysKept('private.ai_usage_by_person', `user_id = '${user.id}'`)).toBe('7,1,0')
  })
})
