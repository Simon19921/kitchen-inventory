// Week plan: saved recipes picked for the coming days. Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

let ann: TestUser // owner
let ben: TestUser // same household, "Recipes and list" level
let olga: TestUser // other household
let home: string
let other: string
let pie: string // a saved recipe of home
let soup: string // a saved recipe of other

const card = { mealType: 'supper', minutes: 30, difficulty: 'easy', servings: 4, ingredients: [], steps: ['Cook.'] }
const save = async (u: TestUser, household: string, title: string) =>
  (await u.client.from('saved_recipes').insert({ household_id: household, title, title_key: title.toLowerCase(), recipe: card }).select('id').single()).data!.id as string
const quebecDay = (offset = 0) => {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + offset, 12)).toISOString().slice(0, 10)
}

beforeAll(async () => {
  ;[ann, ben, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga')])
  home = (await createHousehold(ann, 'Maison A')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  await ann.client.rpc('set_member_role', { p_household_id: home, p_user_id: ben.id, p_role: 'recipes' })
  other = (await createHousehold(olga, 'Maison O')).data.id
  pie = await save(ann, home, 'Leek pie')
  soup = await save(olga, other, 'Soup')
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga].filter(Boolean))
})

describe('week plan', () => {
  it('members plan and take off meals; the other member sees them; another household sees nothing', async () => {
    const line = await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), saved_recipe_id: pie }).select().single()
    expect(line.error).toBeNull()
    expect(line.data).toMatchObject({ household_id: home, created_by: ben.id })
    expect((await ann.client.from('meal_plan').select('id').eq('household_id', home)).data).toHaveLength(1)

    expect((await olga.client.from('meal_plan').select('id').eq('household_id', home)).data).toEqual([])
    await olga.client.from('meal_plan').delete().eq('id', line.data.id)
    expect((await ann.client.from('meal_plan').select('id').eq('id', line.data.id)).data).toHaveLength(1)

    // The same recipe twice on one day is one line.
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), saved_recipe_id: pie })).error?.code).toBe('23505')

    await ann.client.from('meal_plan').delete().eq('id', line.data.id)
    expect((await ann.client.from('meal_plan').select('id').eq('household_id', home)).data).toEqual([])
  })

  it('refuses another household, its recipes, and a creator other than the member', async () => {
    expect((await olga.client.from('meal_plan').insert({ household_id: home, day: quebecDay(), saved_recipe_id: pie })).error).not.toBeNull()
    // A member of both can't put one household's recipe in the other's plan (the key ties them).
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(), saved_recipe_id: soup })).error).not.toBeNull()
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(), saved_recipe_id: pie, created_by: olga.id })).error).not.toBeNull()
    expect((await ann.client.from('meal_plan').update({ day: quebecDay(2) }).eq('household_id', home)).error).not.toBeNull()
  })

  it('takes days from yesterday to two weeks ahead, and 40 lines at most', async () => {
    for (const offset of [-2, 14]) {
      const r = await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(offset), saved_recipe_id: pie })
      expect(r.error?.message).toBe('plan_day')
    }
    for (const offset of [-1, 13]) {
      expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(offset), saved_recipe_id: pie })).error).toBeNull()
    }
    const recipes = await Promise.all(Array.from({ length: 3 }, (_, i) => save(ann, home, `Dish ${i}`)))
    const rows = recipes.flatMap((id) => Array.from({ length: 14 }, (_, d) => ({ household_id: home, day: quebecDay(d - 1), saved_recipe_id: id })))
    // 2 already there + 38 = 40.
    expect((await ann.client.from('meal_plan').insert(rows.slice(0, 38))).error).toBeNull()
    expect((await ann.client.from('meal_plan').insert(rows[38])).error?.message).toBe('plan_full')
    // Past days leave room: only yesterday and later count.
    expect(psql(`update public.meal_plan set day = day - 5 where household_id = '${home}' and day < '${quebecDay()}'`).error).toBeNull()
    expect((await ann.client.from('meal_plan').insert(rows[38])).error).toBeNull()
    await ann.client.from('meal_plan').delete().eq('household_id', home)
  })

  it('a recipe taken off the saved list leaves the plan', async () => {
    const id = await save(ann, home, 'Stew')
    await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(), saved_recipe_id: id })
    await ann.client.from('saved_recipes').delete().eq('id', id)
    expect((await ann.client.from('meal_plan').select('id').eq('saved_recipe_id', id)).data).toEqual([])
  })

  it('the daily clean-up removes days more than a week old', async () => {
    const id = (await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(), saved_recipe_id: pie }).select('id').single()).data!.id
    psql(`update public.meal_plan set day = day - 8 where id = '${id}'`)
    const command = psql(`select command from cron.job where jobname = 'purge-meal-plan'`).out
    expect(psql(command).error).toBeNull()
    expect((await ann.client.from('meal_plan').select('id').eq('id', id)).data).toEqual([])
  })

  it('generator: a line says its meal and leftovers; the same recipe on two meals of a day is two lines', async () => {
    const supper = await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), saved_recipe_id: pie, meal: 'supper' }).select('meal, leftovers').single()
    expect(supper.data).toEqual({ meal: 'supper', leftovers: false })
    const lunch = await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(2), saved_recipe_id: pie, meal: 'lunch', leftovers: true }).select('meal, leftovers').single()
    expect(lunch.data).toEqual({ meal: 'lunch', leftovers: true })
    expect((await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(2), saved_recipe_id: pie, meal: 'supper' })).error).toBeNull()
    expect((await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(2), saved_recipe_id: pie, meal: 'lunch' })).error?.code).toBe('23505')
    expect((await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(3), saved_recipe_id: pie, meal: 'dessert' })).error).not.toBeNull()
    await ann.client.from('meal_plan').delete().eq('household_id', home)
  })

  it('generator: a recipe saved for the week leaves after its day unless starred; only members can mark it', async () => {
    const mk = async (title: string, until: string, starred = false) =>
      (await ben.client.from('saved_recipes').insert({ household_id: home, title, title_key: title.toLowerCase(), recipe: card, planned_until: until, starred }).select('id, planned_until').single()).data!
    const past = await mk('Old plan', quebecDay())
    const kept = await mk('Starred plan', quebecDay(), true)
    const later = await mk('Later plan', quebecDay(3))
    expect(past.planned_until).toBe(quebecDay())
    // Planned again for a later day: a member moves the mark; an outsider can't.
    expect((await ann.client.from('saved_recipes').update({ planned_until: quebecDay(1) }).eq('id', past.id).select('id')).data).toHaveLength(1)
    expect((await olga.client.from('saved_recipes').update({ planned_until: null }).eq('id', later.id).select('id')).data).toEqual([])
    psql(`update public.saved_recipes set planned_until = planned_until - 2 where id in ('${past.id}', '${kept.id}')`)
    const command = psql(`select command from cron.job where jobname = 'purge-planned-recipes'`).out
    expect(psql(command).error).toBeNull()
    const left = (await ann.client.from('saved_recipes').select('title').in('id', [past.id, kept.id, later.id])).data!.map((r) => r.title).sort()
    expect(left).toEqual(['Later plan', 'Starred plan'])
    await ann.client.from('saved_recipes').delete().in('id', [kept.id, later.id])
  })

  it('restaurant: a meal with no recipe and an optional name, once per day and meal; never leftovers', async () => {
    const out = await ben.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), meal: 'supper', restaurant: true, name: 'Sushi place' }).select('saved_recipe_id, restaurant, name, leftovers').single()
    expect(out.error).toBeNull()
    expect(out.data).toEqual({ saved_recipe_id: null, restaurant: true, name: 'Sushi place', leftovers: false })
    // No name is fine; the same day and meal twice is one line, another meal is its own.
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(2), meal: 'lunch', restaurant: true })).error).toBeNull()
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), meal: 'supper', restaurant: true })).error?.code).toBe('23505')
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), meal: 'lunch', restaurant: true })).error).toBeNull()
    // A recipe on the same meal is still allowed (the app shows both).
    expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(1), meal: 'supper', saved_recipe_id: pie })).error).toBeNull()
    // Refused: a restaurant with a recipe or as leftovers, a recipe line with a name, no recipe and no restaurant, a name too long or blank.
    for (const row of [
      { restaurant: true, saved_recipe_id: pie },
      { restaurant: true, leftovers: true },
      { saved_recipe_id: pie, name: 'Pie night', meal: 'lunch' },
      {},
      { restaurant: true, name: 'x'.repeat(61), meal: 'breakfast' },
      { restaurant: true, name: '   ', meal: 'breakfast' },
    ]) {
      expect((await ann.client.from('meal_plan').insert({ household_id: home, day: quebecDay(3), ...row })).error, JSON.stringify(row)).not.toBeNull()
    }
    // Another household sees nothing and can't plan one for this household.
    expect((await olga.client.from('meal_plan').select('id').eq('restaurant', true).eq('household_id', home)).data).toEqual([])
    expect((await olga.client.from('meal_plan').insert({ household_id: home, day: quebecDay(4), restaurant: true })).error).not.toBeNull()
    await ann.client.from('meal_plan').delete().eq('household_id', home)
  })
})
