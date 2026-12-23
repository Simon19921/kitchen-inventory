// The evening "take it out of the freezer" alert: the setting and due_thaw_reminders().
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

/** Days as the week plan counts them (Québec), so that the plan's limits accept them. */
const day = (offset: number) => {
  const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + offset, 12)).toISOString().slice(0, 10)
}

let ann: TestUser // member of the home
let ben: TestUser // member of the home, and of the cottage
let olga: TestUser // another household
let home: string
let cottage: string
let other: string

type Row = { user_id: string; language: string; local_day: string; households: { household: string | null; meals: { meal: string; title: string; ingredients: unknown[] }[]; items: { name: string }[] }[] }

const due = async (at: string) => {
  const { data, error } = await adminClient().rpc('due_thaw_reminders', { p_now: at })
  expect(error).toBeNull()
  return (data as Row[]).filter((r) => [ann.id, ben.id, olga.id].includes(r.user_id))
}
const forget = () => psql(`update public.profiles set last_thaw_reminder = null where id in ('${ann.id}', '${ben.id}', '${olga.id}')`)

const save = async (u: TestUser, household: string, title: string, ingredient = 'Chicken') => {
  const recipe = { mealType: 'supper', servings: 4, minutes: 30, difficulty: 'easy', ingredients: [{ name: ingredient, quantity: '1', status: 'have', itemId: null }], steps: ['Cook.'] }
  const { data, error } = await u.client.from('saved_recipes').insert({ household_id: household, title, title_key: title.toLowerCase(), recipe }).select('id').single()
  expect(error).toBeNull()
  return data!.id as string
}
const plan = async (u: TestUser, line: Record<string, unknown>) => expect((await u.client.from('meal_plan').insert(line)).error).toBeNull()
const food = async (u: TestUser, household: string, name: string, location = 'freezer') => {
  const { data, error } = await u.client.from('inventory_items').insert({ household_id: household, name, category: 'meat', location }).select('id').single()
  expect(error).toBeNull()
  return data!.id as string
}
const phone = (u: TestUser) =>
  u.client.rpc('save_push_subscription', { p_endpoint: `https://fcm.googleapis.com/fcm/send/thaw-${crypto.randomUUID()}`, p_p256dh: 'B'.repeat(87), p_auth: 'a'.repeat(22) })

// The person's day D is tomorrow in Québec: the meals planned for them are then 2 days from now.
const D = day(1)
const NEXT = day(2)
const EVENING = `${D}T19:37:00Z` // for someone whose time zone is UTC

beforeAll(async () => {
  ;[ann, ben, olga] = await Promise.all([createTestUser('Ann'), createTestUser('Ben'), createTestUser('Olga')])
  home = (await createHousehold(ann, 'Home')).data.id
  const invite = await ann.client.rpc('create_invite')
  await ben.client.rpc('join_household', { p_code: invite.data.code })
  other = (await createHousehold(olga, 'Elsewhere')).data.id
  cottage = (await createHousehold(ben, 'Cottage')).data.id
  for (const u of [ann, ben, olga]) await u.client.from('profiles').update({ time_zone: 'UTC' }).eq('id', u.id)
})

afterAll(async () => {
  await deleteTestUsers([ann, ben, olga].filter(Boolean))
})

describe('the thaw alert setting', () => {
  it('is off by default; a person switches on their own, not the server’s day nor someone else’s', async () => {
    expect((await ann.client.from('profiles').select('thaw_reminder').eq('id', ann.id).single()).data).toEqual({ thaw_reminder: false })
    expect((await ann.client.from('profiles').update({ thaw_reminder: true }).eq('id', ann.id)).error).toBeNull()
    expect((await ann.client.from('profiles').update({ last_thaw_reminder: '2026-01-01' }).eq('id', ann.id)).error?.code).toBe('42501')
    expect((await ben.client.from('profiles').update({ thaw_reminder: false }).eq('id', ann.id).select('id')).data).toEqual([])
  })

  it('nobody signed in or out can ask who is due, nor mark them', async () => {
    expect((await ann.client.rpc('due_thaw_reminders', {})).error?.code).toBe('42501')
    for (const role of ['authenticated', 'anon']) {
      expect(psql('select * from public.due_thaw_reminders()', role).error).toMatch(/permission denied/)
      expect(psql(`select public.mark_thaw_reminded('${ann.id}', '2026-01-01')`, role).error).toMatch(/permission denied/)
    }
  })
})

describe('who is due', () => {
  it('needs the setting, a phone, a recipe planned tomorrow and frozen food', async () => {
    await food(ann, home, 'Chicken')
    const pie = await save(ann, home, 'Chicken pie')
    expect(await due(EVENING)).toEqual([]) // no phone
    await phone(ann)
    await phone(olga)
    expect(await due(EVENING)).toEqual([]) // nothing planned
    await plan(ann, { household_id: home, day: NEXT, saved_recipe_id: pie })
    const rows = await due(`${D}T20:07:00Z`) // planned after the first look: the next run finds it
    expect(rows).toEqual([
      {
        user_id: ann.id,
        language: expect.any(String),
        local_day: D,
        households: [
          {
            household: null,
            meals: [{ meal: 'supper', title: 'Chicken pie', ingredients: [{ name: 'Chicken', status: 'have', itemId: null }] }],
            items: [{ id: expect.any(String), name: 'Chicken', canonicalName: null, category: 'meat', location: 'freezer', expiresOn: null, expiryEstimated: false }],
          },
        ],
      },
    ])
  })

  it('until the alert is noted: once a day, by one run only', async () => {
    expect(await due(`${D}T21:07:00Z`)).toHaveLength(1) // looked at, nothing sent: asked again
    const mark = async (day: string) => (await adminClient().rpc('mark_thaw_reminded', { p_user: ann.id, p_day: day })).data
    expect((await Promise.all([mark(D), mark(D)])).sort()).toEqual([false, true])
    expect(await due(`${D}T21:07:00Z`)).toEqual([])
    expect(await mark(NEXT)).toBe(true)
    forget()
  })

  it('at the time, up to 3 hours later', async () => {
    forget()
    expect(await due(`${D}T19:07:00Z`)).toEqual([])
    expect(await due(`${D}T22:37:00Z`)).toEqual([])
    expect(await due(`${D}T22:07:00Z`)).toHaveLength(1)
  })

  it('counts "tomorrow" in the person’s time zone, on both sides of midnight UTC', async () => {
    // 19:37 in Tokyo is 10:37 UTC the same day; in Vancouver it is the next day in UTC.
    for (const [time_zone, at] of [['Asia/Tokyo', `${D}T10:37:00Z`], ['America/Vancouver', `${NEXT}T03:37:00Z`]]) {
      await ann.client.from('profiles').update({ time_zone }).eq('id', ann.id)
      forget()
      const [row] = await due(at)
      expect(row?.local_day, time_zone).toBe(D)
      expect(row.households[0].meals.map((m) => m.title)).toEqual(['Chicken pie'])
    }
    await ann.client.from('profiles').update({ time_zone: 'UTC' }).eq('id', ann.id)
  })

  it('leaves out meals out, leftovers, other days, and food used up or removed', async () => {
    const stew = await save(ann, home, 'Stew')
    const soup = await save(ann, home, 'Soup')
    await plan(ann, { household_id: home, day: NEXT, saved_recipe_id: stew, leftovers: true })
    await plan(ann, { household_id: home, day: NEXT, meal: 'lunch', restaurant: true, name: 'Sushi' })
    await plan(ann, { household_id: home, day: D, saved_recipe_id: soup })
    const used = await food(ann, home, 'Used peas')
    expect((await ann.client.from('inventory_items').update({ status: 'used_up' }).eq('id', used)).error).toBeNull()
    const gone = await food(ann, home, 'Removed fish')
    expect((await ann.client.from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', gone)).error).toBeNull()
    await food(ann, home, 'Milk', 'fridge')
    forget()
    const [row] = await due(EVENING)
    expect(row.households[0].meals.map((m) => m.title)).toEqual(['Chicken pie'])
    expect(row.households[0].items.map((i) => i.name).sort()).toEqual(['Chicken', 'Milk'])
  })

  it('only the person’s households, each named for someone in several', async () => {
    await ben.client.from('profiles').update({ thaw_reminder: true }).eq('id', ben.id)
    await olga.client.from('profiles').update({ thaw_reminder: true }).eq('id', olga.id)
    await phone(ben)
    await food(ben, cottage, 'Trout')
    await plan(ben, { household_id: cottage, day: NEXT, saved_recipe_id: await save(ben, cottage, 'Trout supper', 'Trout') })
    await food(olga, other, 'Duck')
    await plan(olga, { household_id: other, day: NEXT, saved_recipe_id: await save(olga, other, 'Duck supper', 'Duck') })
    forget()
    const rows = await due(EVENING)
    const of = (u: TestUser) => rows.find((r) => r.user_id === u.id)!.households.map((h) => [h.household, h.meals.map((m) => m.title)])
    expect(of(ann)).toEqual([[null, ['Chicken pie']]])
    expect(of(ben)).toEqual([['Home', ['Chicken pie']], ['Cottage', ['Trout supper']]])
    expect(of(olga)).toEqual([[null, ['Duck supper']]])
    // No longer a member: nothing of that household.
    expect(psql(`delete from public.household_members where user_id = '${ben.id}' and household_id = '${home}'`).error).toBeNull()
    forget()
    const after = (await due(EVENING)).find((r) => r.user_id === ben.id)!
    expect(after.households.map((h) => [h.household, h.meals.map((m) => m.title)])).toEqual([[null, ['Trout supper']]])
  })
})
