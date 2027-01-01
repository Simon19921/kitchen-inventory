// How many rows a household can keep (security round 2026-12-23): a changed app must not be able to
// fill the free database every household shares. Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let ann: TestUser
let olga: TestUser
let home: string
let other: string

beforeAll(async () => {
  ;[ann, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Olga')])
  home = (await createHousehold(ann, 'Maison A')).data.id
  other = (await createHousehold(olga, 'Maison O')).data.id
})

afterAll(() => deleteTestUsers([ann, olga].filter(Boolean)))

const kept = async () => (await ann.client.from('recipe_suggestions').select('cache_key', { count: 'exact', head: true }).eq('household_id', home)).count

describe('rows per household', () => {
  it('disliked foods: 100, even in one request; another household is not affected', async () => {
    const rows = (h: string, n: number) => Array.from({ length: n }, (_, i) => ({ household_id: h, name: `Food ${i}`, name_key: `food ${i}` }))
    const tooMany = await ann.client.from('disliked_foods').insert(rows(home, 101))
    expect(tooMany.error?.message).toContain('too_many_rows')
    expect((await ann.client.from('disliked_foods').insert(rows(home, 100))).error).toBeNull()
    expect((await ann.client.from('disliked_foods').insert({ household_id: home, name: 'More', name_key: 'more' })).error?.message).toContain('too_many_rows')
    expect((await olga.client.from('disliked_foods').insert(rows(other, 1))).error).toBeNull()
  })

  it('foods counted only under their own name: 200', async () => {
    psql(`insert into public.exact_foods (household_id, name, name_key) select '${home}', 'F' || g, 'f' || g from generate_series(1, 200) g`)
    const r = await ann.client.from('exact_foods').insert({ household_id: home, name: 'One more', name_key: 'one more' })
    expect(r.error?.message).toContain('too_many_rows')
  })

  it('hidden recipes: 2000', async () => {
    psql(`insert into public.hidden_recipes (household_id, title, title_key) select '${home}', 'R' || g, 'r' || g from generate_series(1, 2000) g`)
    const r = await ann.client.from('hidden_recipes').insert({ household_id: home, title: 'One more', title_key: 'one more' })
    expect(r.error?.message).toContain('too_many_rows')
  })

  it('kept suggestions: past 300 the oldest makes room, and replacing one removes nothing', async () => {
    psql(`insert into public.recipe_suggestions (household_id, cache_key, day, language, recipes)
      select '${home}', 'k' || g, date '2026-01-01' + g, 'en', '[]'::jsonb from generate_series(1, 300) g`)
    const row = (key: string) => ({ household_id: home, cache_key: key, day: '2026-12-23', language: 'en', recipes: [] })
    const keep = (key: string) => ann.client.from('recipe_suggestions').upsert(row(key), { onConflict: 'household_id,cache_key' })
    expect((await keep('k5')).error).toBeNull()
    expect(await kept()).toBe(300)
    expect((await keep('new')).error).toBeNull()
    expect(await kept()).toBe(300)
    const { data } = await ann.client.from('recipe_suggestions').select('cache_key').in('cache_key', ['k1', 'k2', 'k5', 'new'])
    expect(data?.map((r) => r.cache_key).sort()).toEqual(['k2', 'k5', 'new'])
    // Sent together, each still makes its own room.
    const together = await Promise.all(Array.from({ length: 40 }, (_, i) => keep(`p${i}`)))
    expect(together.filter((r) => r.error)).toEqual([])
    expect(await kept()).toBe(300)
  })

  it('inventory: 5000, the removed ones still kept for a week included', async () => {
    psql(`insert into public.inventory_items (household_id, name, location, deleted_at)
      select '${home}', 'F' || g, 'pantry', case when g > 10 then now() end from generate_series(1, 5000) g`)
    const r = await ann.client.from('inventory_items').insert({ household_id: home, name: 'One more', location: 'pantry' })
    expect(r.error?.message).toContain('too_many_rows')
  })

  it('shopping list: 300 lines on the list, and 5000 in all with the removed ones (review of 2026-12-30)', async () => {
    psql(`insert into public.shopping_list_items (household_id, name, deleted_at) select '${other}', 'L' || g, now() from generate_series(1, 5000) g`)
    const r = await olga.client.from('shopping_list_items').insert({ household_id: other, name: 'One more' })
    expect(r.error?.message).toContain('too_many_rows')
    psql(`delete from public.shopping_list_items where household_id = '${other}'`)
    expect((await olga.client.from('shopping_list_items').insert({ household_id: other, name: 'Milk' })).error).toBeNull()
  })
})

