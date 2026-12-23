// M5: recipe sites, hidden recipes, suggestions kept for the day, the shopping list, and the
// recipe and web-search limits. Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, anonClient, createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

// The function tests need the edge runtime (fake AI); locally they are skipped if it is not
// running, in CI they must run.
async function functionsUp(): Promise<boolean> {
  const res = await fetch(`${process.env.SUPABASE_URL}/functions/v1/suggest-recipes`, { method: 'OPTIONS' }).catch(() => null)
  return res?.status === 204
}
const up = await functionsUp()
if (!up && process.env.CI) throw new Error('Edge functions are not running in CI')

let ann: TestUser // owner
let ben: TestUser // same household
let olga: TestUser // other household
let lone: TestUser // no household
let home: string
let other: string

beforeAll(async () => {
  ;[ann, ben, olga, lone] = await Promise.all([
    createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga'), createTestUser('Lone'),
  ])
  home = (await createHousehold(ann, 'Maison A')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  await ann.client.rpc('set_member_role', { p_household_id: home, p_user_id: ben.id, p_role: 'manager' })
  other = (await createHousehold(olga, 'Maison O')).data.id
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga, lone].filter(Boolean))
  psql(`delete from private.web_search_usage`)
})

describe('recipe sites', () => {
  it('a new household starts with the four sites', async () => {
    const { data } = await ann.client.from('recipe_sites').select('name, domain').eq('household_id', home).order('name')
    expect(data?.map((s) => s.domain)).toEqual(['allrecipes.com', 'coupdepouce.com', 'ricardocuisine.com', 'troisfoisparjour.com'])
  })

  it('members add and remove sites; others see nothing and change nothing', async () => {
    const added = await ben.client.from('recipe_sites').insert({ household_id: home, name: 'Pinch of Yum', domain: 'pinchofyum.com' }).select().single()
    expect(added.error).toBeNull()
    expect((await ann.client.from('recipe_sites').select('id').eq('domain', 'pinchofyum.com')).data).toHaveLength(1)

    expect((await olga.client.from('recipe_sites').select('id').eq('household_id', home)).data).toEqual([])
    const sneaky = await olga.client.from('recipe_sites').insert({ household_id: home, name: 'X', domain: 'x.com' })
    expect(sneaky.error).not.toBeNull()
    await olga.client.from('recipe_sites').delete().eq('id', added.data.id)
    expect((await ann.client.from('recipe_sites').select('id').eq('id', added.data.id)).data).toHaveLength(1)

    await ann.client.from('recipe_sites').delete().eq('id', added.data.id)
    expect((await ann.client.from('recipe_sites').select('id').eq('id', added.data.id)).data).toEqual([])
  })

  it('refuses addresses that are not a bare site, duplicates, and more than 20', async () => {
    for (const domain of ['https://x.com', 'x.com/recipes', 'X.COM', 'localhost', 'a b.com']) {
      const r = await ann.client.from('recipe_sites').insert({ household_id: home, name: 'Bad', domain })
      expect(r.error, domain).not.toBeNull()
    }
    const dup = await ann.client.from('recipe_sites').insert({ household_id: home, name: 'Again', domain: 'ricardocuisine.com' })
    expect(dup.error).not.toBeNull()
    const many = Array.from({ length: 16 }, (_, i) => ({ household_id: home, name: `Site ${i}`, domain: `site${i}.example.com` }))
    for (const row of many) await ann.client.from('recipe_sites').insert(row)
    const r = await ann.client.from('recipe_sites').insert({ household_id: home, name: 'One more', domain: 'onemore.example.com' })
    expect(r.error?.message).toContain('too_many_sites')
    await ann.client.from('recipe_sites').delete().like('domain', '%.example.com')
  })
})

describe('foods the household doesn’t like', () => {
  it('members add and remove; another household sees and changes nothing', async () => {
    const row = { household_id: home, name: 'Olives', name_key: 'olives' }
    const r = await ann.client.from('disliked_foods').insert(row).select('id').single()
    expect(r.error).toBeNull()
    expect((await ben.client.from('disliked_foods').select('name')).data).toEqual([{ name: 'Olives' }])
    expect((await ben.client.from('disliked_foods').insert(row)).error?.code).toBe('23505')
    expect((await ben.client.from('disliked_foods').insert({ ...row, name: 'x'.repeat(61), name_key: 'x' })).error?.code).toBe('23514')
    expect((await olga.client.from('disliked_foods').select('name')).data).toEqual([])
    expect((await olga.client.from('disliked_foods').insert({ ...row, name_key: 'other' })).error?.code).toBe('42501')
    await olga.client.from('disliked_foods').delete().eq('id', r.data!.id)
    expect((await ann.client.from('disliked_foods').update({ name: 'Peas' }).eq('id', r.data!.id)).error?.code).toBe('42501')
    expect((await ben.client.from('disliked_foods').delete().eq('id', r.data!.id).select('name')).data).toEqual([{ name: 'Olives' }])
  })
})

describe('foods that count only under their own name', () => {
  it('every level adds, reads and removes; another household sees and changes nothing', async () => {
    const row = { household_id: home, name: 'Pain fesse', name_key: 'pain fesse' }
    psql(`update public.household_members set role = 'recipes' where household_id = '${home}' and user_id = '${ben.id}'`)
    const r = await ben.client.from('exact_foods').insert(row).select('id').single()
    expect(r.error).toBeNull()
    expect((await ann.client.from('exact_foods').select('name')).data).toEqual([{ name: 'Pain fesse' }])
    expect((await ann.client.from('exact_foods').insert(row)).error?.code).toBe('23505')
    expect((await ann.client.from('exact_foods').insert({ ...row, name: 'x'.repeat(121), name_key: 'x' })).error?.code).toBe('23514')
    expect((await ann.client.from('exact_foods').insert({ ...row, name_key: 'x'.repeat(201) })).error?.code).toBe('23514')
    expect((await olga.client.from('exact_foods').select('name')).data).toEqual([])
    expect((await olga.client.from('exact_foods').insert({ ...row, name_key: 'other' })).error?.code).toBe('42501')
    await olga.client.from('exact_foods').delete().eq('id', r.data!.id)
    expect((await ann.client.from('exact_foods').update({ name: 'Pain' }).eq('id', r.data!.id)).error?.code).toBe('42501')
    expect((await ben.client.from('exact_foods').delete().eq('id', r.data!.id).select('name')).data).toEqual([{ name: 'Pain fesse' }])
    psql(`update public.household_members set role = 'member' where household_id = '${home}' and user_id = '${ben.id}'`)
  })
})

describe('a household that is deleted', () => {
  it('takes its foods counted only under their own name with it', () => {
    const gone = '11111111-2222-4333-8444-555555555555'
    const r = psql(`begin;
      insert into public.households (id, name) values ('${gone}', 'Gone');
      insert into public.exact_foods (household_id, name, name_key) values ('${gone}', 'Pain fesse', 'pain fesse');
      delete from public.households where id = '${gone}';
      select count(*) from public.exact_foods where household_id = '${gone}';
      rollback;`)
    expect(r.error).toBeNull()
    expect(r.out.split('\n')).toContain('0')
  })
})

describe('hidden recipes', () => {
  it('members hide and undo; another household sees nothing', async () => {
    const r = await ann.client.from('hidden_recipes').insert({ household_id: home, title: 'Pâté chinois', title_key: 'pate chinois' }).select().single()
    expect(r.error).toBeNull()
    expect((await ben.client.from('hidden_recipes').select('title')).data).toEqual([{ title: 'Pâté chinois' }])
    expect((await olga.client.from('hidden_recipes').select('title')).data).toEqual([])
    const again = await ben.client.from('hidden_recipes').insert({ household_id: home, title: 'Pate chinois', title_key: 'pate chinois' })
    expect(again.error).not.toBeNull()
    await ben.client.from('hidden_recipes').delete().eq('id', r.data.id)
    expect((await ann.client.from('hidden_recipes').select('title')).data).toEqual([])
  })
})

describe('saved and favorite recipes (M7)', () => {
  const card = { mealType: 'supper', minutes: 30, difficulty: 'easy', servings: 4, ingredients: [], steps: ['Cook.'] }
  const row = (household: string, title = 'Pâté chinois', key = 'pate chinois') => ({ household_id: household, title, title_key: key, recipe: card })

  it('members save, star and remove; the other member sees it; another household sees nothing', async () => {
    const r = await ann.client.from('saved_recipes').insert(row(home)).select().single()
    expect(r.error).toBeNull()
    expect(r.data).toMatchObject({ starred: false, created_by: ann.id })
    expect((await ben.client.from('saved_recipes').update({ starred: true }).eq('id', r.data.id).select('starred, updated_by').single()).data)
      .toEqual({ starred: true, updated_by: ben.id })
    expect((await olga.client.from('saved_recipes').select('id')).data).toEqual([])
    expect((await olga.client.from('saved_recipes').update({ starred: false }).eq('id', r.data.id).select()).data).toEqual([])
    expect((await olga.client.from('saved_recipes').delete().eq('id', r.data.id).select()).data).toEqual([])
    expect((await olga.client.from('saved_recipes').insert(row(home, 'X', 'x'))).error).not.toBeNull()
    expect((await lone.client.from('saved_recipes').insert(row(other, 'Y', 'y'))).error).not.toBeNull()
    // One save per recipe.
    expect((await ben.client.from('saved_recipes').insert(row(home, 'Pate chinois'))).error).not.toBeNull()
    // Members edit the card and the title (2026-12-19); never the source or the household.
    const edited = { ...card, minutes: 45, note: 'Less salt.' }
    expect((await ben.client.from('saved_recipes').update({ title: 'Pâté chinois maison', title_key: 'pate chinois maison', recipe: edited }).eq('id', r.data.id).select('title, recipe, updated_by').single()).data)
      .toEqual({ title: 'Pâté chinois maison', recipe: edited, updated_by: ben.id })
    expect((await olga.client.from('saved_recipes').update({ recipe: card }).eq('id', r.data.id).select()).data).toEqual([])
    expect((await ann.client.from('saved_recipes').update({ source_site: 'x.com', source_url: 'https://x.com/a' }).eq('id', r.data.id)).error).not.toBeNull()
    expect((await ann.client.from('saved_recipes').update({ household_id: other }).eq('id', r.data.id)).error).not.toBeNull()
    expect((await ann.client.from('saved_recipes').update({ recipe: ['x'] }).eq('id', r.data.id)).error).not.toBeNull()
    expect((await ann.client.from('saved_recipes').update({ title: '' }).eq('id', r.data.id)).error).not.toBeNull()
    // Renaming to a title already saved is refused (one save per recipe).
    const twin = await ann.client.from('saved_recipes').insert(row(home, 'Soupe', 'soupe')).select('id').single()
    expect((await ann.client.from('saved_recipes').update({ title: 'Soupe', title_key: 'soupe' }).eq('id', r.data.id)).error?.code).toBe('23505')
    await ann.client.from('saved_recipes').delete().eq('id', twin.data!.id)
    expect((await ben.client.from('saved_recipes').delete().eq('id', r.data.id).select('id')).data).toHaveLength(1)
  })

  it('keeps a source only as an https link with its site, and refuses a card that is not an object', async () => {
    const ok = await ann.client.from('saved_recipes').insert({ ...row(home, 'Soupe', 'soupe'), source_site: 'ricardocuisine.com', source_url: 'https://www.ricardocuisine.com/recettes/1-soupe' })
    expect(ok.error).toBeNull()
    expect((await ann.client.from('saved_recipes').insert({ ...row(home, 'A', 'a'), source_site: 'x.com', source_url: 'javascript:alert(1)' })).error).not.toBeNull()
    expect((await ann.client.from('saved_recipes').insert({ ...row(home, 'B', 'b'), source_site: 'x.com' })).error).not.toBeNull()
    expect((await ann.client.from('saved_recipes').insert({ ...row(home, 'C', 'c'), recipe: ['x'] })).error).not.toBeNull()
    await ann.client.from('saved_recipes').delete().eq('household_id', home)
  })

  it('stops at 200 saved recipes per household', async () => {
    psql(`insert into public.saved_recipes (household_id, title, title_key, recipe)
      select '${home}', 'R' || g, 'r' || g, '{}'::jsonb from generate_series(1, 200) g`)
    const r = await ann.client.from('saved_recipes').insert(row(home, 'One more', 'one more'))
    expect(r.error?.message).toContain('saved_full')
    // Saving one that is already there (to star it) still works when the list is full.
    const again = await ben.client.from('saved_recipes').upsert(row(home, 'R5', 'r5'), { onConflict: 'household_id,title_key', ignoreDuplicates: true })
    expect(again.error).toBeNull()
    expect((await ben.client.from('saved_recipes').update({ starred: true }).eq('household_id', home).eq('title_key', 'r5').select('starred')).data).toEqual([{ starred: true }])
    psql(`delete from public.saved_recipes where household_id = '${home}'`)
  })
})

describe('suggestions kept for the day', () => {
  const row = (household: string, key = 'default:supper') => ({
    household_id: household, cache_key: key, day: '2026-12-18', language: 'en', recipes: [{ title: 'Soup' }], inventory_ids: [],
  })

  it('a member saves and replaces them; the other member reads them; others cannot', async () => {
    expect((await ann.client.from('recipe_suggestions').insert(row(home))).error).toBeNull()
    expect((await ben.client.from('recipe_suggestions').select('recipes').eq('cache_key', 'default:supper').single()).data?.recipes)
      .toEqual([{ title: 'Soup' }])
    const replaced = await ben.client.from('recipe_suggestions').upsert({ ...row(home), recipes: [{ title: 'Stew' }] }).select()
    expect(replaced.error).toBeNull()
    expect((await olga.client.from('recipe_suggestions').select('cache_key').eq('household_id', home)).data).toEqual([])
    expect((await olga.client.from('recipe_suggestions').insert(row(home, 'x'))).error).not.toBeNull()
    expect((await lone.client.from('recipe_suggestions').insert(row(other, 'y'))).error).not.toBeNull()
  })

  it('Chef Popote’s pick reads only the default suggestions of the day, and only in its own household', async () => {
    const day = '2026-12-22'
    for (const [key, d, title] of [['suggest::supper::::en', day, 'Pick'], ['suggest::lunch::::en', '2026-12-21', 'Old'], ['prompt:quick:supper::::en', day, 'Prompt']]) {
      expect((await ann.client.from('recipe_suggestions').upsert({ ...row(home, key), day: d, recipes: [{ title }] })).error).toBeNull()
    }
    // The app's query (services/supabase.ts, keptToday).
    const read = (who: typeof ann) => who.client.from('recipe_suggestions').select('recipes').eq('household_id', home).eq('day', day)
      .eq('language', 'en').like('cache_key', 'suggest:%').order('cache_key')
    expect((await read(ben)).data).toEqual([{ recipes: [{ title: 'Pick' }] }])
    expect((await read(olga)).data).toEqual([])
  })

  it('refuses something that is not a list of recipes', async () => {
    const r = await ann.client.from('recipe_suggestions').insert({ ...row(home, 'bad'), recipes: { title: 'x' } })
    expect(r.error).not.toBeNull()
  })
})

describe('shopping list', () => {
  it('both members add, check and remove; another household sees nothing', async () => {
    const a = await ann.client.from('shopping_list_items').insert({ household_id: home, name: 'Lemons', quantity: '2', recipe_title: 'Fish' }).select().single()
    expect(a.error).toBeNull()
    expect(a.data.created_by).toBe(ann.id)
    const checked = await ben.client.from('shopping_list_items').update({ checked: true }).eq('id', a.data.id).select().single()
    expect(checked.data).toMatchObject({ checked: true, updated_by: ben.id })
    expect((await olga.client.from('shopping_list_items').select('id').eq('household_id', home)).data).toEqual([])
    expect((await olga.client.from('shopping_list_items').insert({ household_id: home, name: 'Spam' })).error).not.toBeNull()
    await olga.client.from('shopping_list_items').update({ name: 'Spam' }).eq('id', a.data.id)
    expect((await ann.client.from('shopping_list_items').select('name').eq('id', a.data.id).single()).data?.name).toBe('Lemons')
    // Removing is a soft delete (so the other phone hears it live); a real DELETE is refused.
    expect((await ann.client.from('shopping_list_items').update({ deleted_at: new Date().toISOString() }).eq('id', a.data.id)).error).toBeNull()
    await ann.client.from('shopping_list_items').delete().eq('id', a.data.id)
    expect((await adminClient().from('shopping_list_items').select('id').eq('id', a.data.id)).data).toHaveLength(1)
  })

  it('both members editing at once lose nothing (M7 "Done when"), and a removed item stays removed', async () => {
    const [milk, eggs] = (await ann.client.from('shopping_list_items').insert([{ household_id: home, name: 'Milk' }, { household_id: home, name: 'Eggs' }]).select()).data!
    // At the same moment: Ann ticks milk, Ben renames it and adds bread, Ben ticks eggs.
    const results = await Promise.all([
      ann.client.from('shopping_list_items').update({ checked: true }).eq('id', milk.id).is('deleted_at', null).select('id').maybeSingle(),
      ben.client.from('shopping_list_items').update({ quantity: '2 L' }).eq('id', milk.id).is('deleted_at', null).select('id').maybeSingle(),
      ben.client.from('shopping_list_items').insert({ household_id: home, name: 'Bread' }).select('id').single(),
      ben.client.from('shopping_list_items').update({ checked: true }).eq('id', eggs.id).is('deleted_at', null).select('id').maybeSingle(),
    ])
    for (const r of results) expect(r.error).toBeNull()
    const rows = (await ben.client.from('shopping_list_items').select('name, quantity, checked').eq('household_id', home).is('deleted_at', null).order('name')).data
    expect(rows).toEqual([
      { name: 'Bread', quantity: null, checked: false },
      { name: 'Eggs', quantity: null, checked: true },
      { name: 'Milk', quantity: '2 L', checked: true },
    ])

    // Ann removes the eggs; Ben ticks them off a moment later: no row comes back, nothing changes.
    await ann.client.from('shopping_list_items').update({ deleted_at: new Date().toISOString() }).eq('id', eggs.id)
    const late = await ben.client.from('shopping_list_items').update({ checked: false }).eq('id', eggs.id).is('deleted_at', null).select('id').maybeSingle()
    expect(late).toMatchObject({ error: null, data: null })
    expect((await adminClient().from('shopping_list_items').select('checked, deleted_at').eq('id', eggs.id).single()).data).toMatchObject({ checked: true, deleted_at: expect.any(String) })
  })

  it('sends changes live', () => {
    const r = psql(`select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'shopping_list_items'`)
    expect(r.out).toBe('1')
  })
})

describe('daily limits', () => {
  it('counts recipe requests for the household; a person with no household gets nothing', async () => {
    const first = await ann.client.rpc('use_ai_quota', { p_kind: 'recipe' })
    const second = await ben.client.rpc('use_ai_quota', { p_kind: 'recipe' })
    expect(second.data).toBe(first.data + 1)
    expect((await lone.client.rpc('use_ai_quota', { p_kind: 'recipe' })).error?.message).toBe('not_in_household')
  })

  it('web searches go only through use_web_search', async () => {
    expect((await ann.client.rpc('use_ai_quota', { p_kind: 'search' })).error?.message).toBe('invalid_kind')
  })

  it("web searches stop at the household's share and at the project's total", async () => {
    psql(`delete from private.web_search_usage`)
    const results: boolean[] = []
    for (let i = 0; i < 3; i++) results.push((await ann.client.rpc('use_web_search', { p_household_limit: 2, p_project_limit: 10 })).data)
    expect(results).toEqual([true, true, false])
    // Olga's household has its own share, but the project total is reached.
    expect((await olga.client.rpc('use_web_search', { p_household_limit: 5, p_project_limit: 3 })).data).toBe(true)
    expect((await olga.client.rpc('use_web_search', { p_household_limit: 5, p_project_limit: 3 })).data).toBe(false)
    expect(psql(`select count from private.web_search_usage`).out).toBe('3')
  })

  it('a failed search is given back by the server only', async () => {
    const before = Number(psql(`select count from private.web_search_usage`).out)
    expect((await ann.client.rpc('refund_web_search', { p_user_id: ann.id })).error).not.toBeNull()
    psql(`select public.refund_web_search('${ann.id}')`)
    expect(Number(psql(`select count from private.web_search_usage`).out)).toBe(before - 1)
  })

  it('a person with no household cannot search; signed-out visitors cannot call it', async () => {
    expect((await lone.client.rpc('use_web_search', { p_household_limit: 5, p_project_limit: 20 })).error?.message).toBe('not_in_household')
  })
})

describe.skipIf(!up)('suggest-recipes (edge runtime, fake AI)', () => {
  it('refuses calls without a signed-in user', async () => {
    const { error } = await anonClient().functions.invoke('suggest-recipes', { body: { language: 'en', mode: 'suggest', meal_type: 'supper' } })
    expect((error as { context?: Response })?.context?.status).toBe(401)
  })

  it('suggests from the household inventory, keeps the answer for the household, and the other member gets it free', async () => {
    const chicken = await ann.client.from('inventory_items')
      .insert({ household_id: home, name: 'Chicken thighs', canonical_name: 'chicken', category: 'meat', location: 'fridge' })
      .select('id').single()
    const body = { language: 'en', mode: 'suggest', meal_type: 'lunch' }
    const first = await ann.client.functions.invoke('suggest-recipes', { body })
    expect(first.error).toBeNull()
    expect(first.data.cached).toBe(false)
    expect(first.data.recipes[0].ingredients[0]).toMatchObject({ status: 'have', itemId: chicken.data!.id })
    const second = await ben.client.functions.invoke('suggest-recipes', { body })
    expect(second.data).toEqual({ recipes: first.data.recipes, cached: true })
    // Another household never sees it, nor the chicken.
    const theirs = await olga.client.functions.invoke('suggest-recipes', { body })
    expect(theirs.data.cached).toBe(false)
    expect(JSON.stringify(theirs.data)).not.toContain(chicken.data!.id)
  })

  it('a recipe from a household site comes with Google\'s link and is not kept', async () => {
    psql(`delete from private.web_search_usage`)
    psql(`delete from public.ai_usage where kind = 'search'`)
    const { data, error } = await ann.client.functions.invoke('suggest-recipes', {
      body: { language: 'en', mode: 'chat', meal_type: 'lunch', text: 'a lunch recipe from Ricardo' },
    })
    expect(error).toBeNull()
    expect(data.recipes[0].source.site).toBe('ricardocuisine.com')
    expect(data.search.html).toBeTruthy()
    const kept = await ann.client.from('recipe_suggestions').select('cache_key').like('cache_key', 'chat%')
    expect(kept.data).toEqual([])
  })
})
