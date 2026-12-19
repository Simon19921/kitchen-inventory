// "It's been a while": when a saved recipe was last made. Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let ann: TestUser
let olga: TestUser
let pie: string

const card = { mealType: 'supper', minutes: 30, difficulty: 'easy', servings: 4, ingredients: [], steps: ['Cook.'] }

beforeAll(async () => {
  ;[ann, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Olga')])
  const home = (await createHousehold(ann, 'Maison A')).data.id
  await createHousehold(olga, 'Maison O')
  pie = (await ann.client.from('saved_recipes').insert({ household_id: home, title: 'Leek pie', title_key: 'leek pie', recipe: card }).select('id, last_cooked_at').single()).data!.id
})

afterAll(async () => {
  await deleteTestUsers([ann, olga].filter(Boolean))
})

describe('last made', () => {
  it('a member marks a saved recipe made: the date is the server’s, never one chosen by the phone', async () => {
    const before = Date.now()
    const made = await ann.client.from('saved_recipes').update({ last_cooked_at: '2001-01-01T00:00:00Z' }).eq('id', pie).select('last_cooked_at').single()
    expect(made.error).toBeNull()
    const at = Date.parse(made.data!.last_cooked_at)
    expect(at).toBeGreaterThan(before - 60_000)
    expect(at).toBeLessThan(Date.now() + 60_000)
    // It can't be cleared either.
    const cleared = await ann.client.from('saved_recipes').update({ last_cooked_at: null }).eq('id', pie).select('last_cooked_at').single()
    expect(cleared.data!.last_cooked_at).not.toBeNull()
  })

  it('another household can’t mark it, and a new save starts with no date', async () => {
    const tried = await olga.client.from('saved_recipes').update({ last_cooked_at: new Date().toISOString() }).eq('id', pie).select('id')
    expect(tried.data ?? []).toEqual([])
    const home = (await ann.client.from('saved_recipes').select('household_id').eq('id', pie).single()).data!.household_id
    const sneaky = await ann.client.from('saved_recipes').insert({ household_id: home, title: 'Soup', title_key: 'soup', recipe: card, last_cooked_at: new Date().toISOString() }).select('id')
    expect(sneaky.error).not.toBeNull() // the column can't be set on a new save
  })
})
