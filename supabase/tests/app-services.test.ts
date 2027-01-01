// @vitest-environment jsdom
// The app's real database code (apps/web/src/services/supabase.ts) against the local stack:
// the screens' tests use stand-in services, so this checks the queries, column names and error
// codes the app relies on. A guest signs in through the app's own code, as a tester does.
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createSupabaseServices } from '../../apps/web/src/services/supabase'
import { ServiceError, type Services } from '../../apps/web/src/services/types'
import { adminClient, appInvite, createHousehold, createTestUser, deleteTestUsers, type TestUser } from './helpers'

let app: Services
let me: string
let other: TestUser // in another household
let otherHousehold: string
let h: string

const newId = () => crypto.randomUUID()

const code = async (p: Promise<unknown>) => {
  try {
    await p
    return 'ok'
  } catch (e) {
    return e instanceof ServiceError ? e.code : `not a ServiceError: ${(e as Error).message}`
  }
}

beforeAll(async () => {
  localStorage.clear()
  app = createSupabaseServices(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!)
  await app.auth.signInAsGuest('en')
  const session = await app.auth.getSession()
  me = session!.userId
  other = await createTestUser('Other')
  otherHousehold = (await createHousehold(other, 'Their home')).data.id
})

afterAll(async () => {
  await app?.auth.signOut().catch(() => {})
  await deleteTestUsers([{ id: me, email: '', client: adminClient() }, other].filter((u) => u?.id))
})

describe('the app’s database code, against the real database', () => {
  it('signs in as a guest and has no household yet', async () => {
    expect(me).toMatch(/^[0-9a-f-]{36}$/)
    expect(await app.households.getMine()).toBeNull()
    const profile = await app.profiles.getMine()
    expect(profile.preferredLanguage).toBe('en')
  })

  it('a wrong code says invalid_invite; a real one starts the household in the guest’s language', async () => {
    expect(await code(app.households.create('Chez nous', 'NOPE1234'))).toBe('invalid_invite')
    expect(await app.households.inviteKind(await appInvite())).toBe('new_household')
    const created = await app.households.create('  Chez nous ', await appInvite())
    h = created.id
    expect(created).toMatchObject({ name: 'Chez nous', dietaryPreference: null, language: 'en' })
    const mine = await app.households.getMine()
    expect(mine?.household.id).toBe(h)
    expect(mine?.members.map((m) => m.role)).toEqual(['owner'])
    expect(mine?.all).toEqual([{ id: h, name: 'Chez nous', role: 'owner' }])
  })

  it('household settings: name, diet, language', async () => {
    const u = await app.households.update(h, { name: ' Maison ', dietaryPreference: ' vegetarian ', language: 'fr-CA' })
    expect(u).toMatchObject({ name: 'Maison', dietaryPreference: 'vegetarian', language: 'fr-CA' })
    expect((await app.households.update(h, { dietaryPreference: '' })).dietaryPreference).toBeNull()
  })

  it('household settings: usual portions, 1 to 24 or as each recipe says', async () => {
    expect((await app.households.getMine(h))?.household.defaultServings).toBeNull()
    expect((await app.households.update(h, { defaultServings: 6 })).defaultServings).toBe(6)
    expect((await app.households.getMine(h))?.household.defaultServings).toBe(6)
    await expect(app.households.update(h, { defaultServings: 30 })).rejects.toBeTruthy()
    expect((await app.households.update(h, { defaultServings: null })).defaultServings).toBeNull()
  })

  it('invites: one active join code, revoked; a household code', async () => {
    const invite = await app.households.createInvite(h)
    expect(invite.code).toMatch(/^[A-Z0-9]{6,}$/)
    expect((await app.households.getActiveInvite(h))?.code).toBe(invite.code)
    expect(await app.households.inviteKind(invite.code)).toBe('join')
    await app.households.revokeInvite(invite.code)
    expect(await app.households.getActiveInvite(h)).toBeNull()
    expect(await code(app.households.createInvite(otherHousehold))).toBe('not_in_household')
  })

  it('profile: name, units, alert settings', async () => {
    await app.profiles.updateDisplayName('Guest Tester')
    await app.profiles.update({ units: 'imperial', notifyDaysBefore: 3, timeZone: 'America/Toronto' })
    expect(await app.profiles.getMine()).toMatchObject({ displayName: 'Guest Tester', units: 'imperial', notifyDaysBefore: 3, timeZone: 'America/Toronto' })
  })

  it('inventory: add, list, update, clear a place and restore, remove', async () => {
    const milk = await app.inventory.add(h, { name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge' }, newId())
    expect(milk).toMatchObject({ name: 'Milk 2%', quantity: 2, unit: 'L', location: 'fridge' })
    const peas = await app.inventory.add(h, { name: 'Frozen peas', category: 'frozen', quantity: null, unit: null, location: 'freezer', expiresOn: null }, newId())
    expect(peas.expiresOn).toBeNull()
    expect((await app.inventory.list(h)).map((i) => i.name).sort()).toEqual(['Frozen peas', 'Milk 2%'])

    const less = await app.inventory.update(milk.id, { quantity: 0.5 })
    expect(less.quantity).toBe(0.5)

    const cleared = await app.inventory.clearLocation(h, 'freezer')
    expect(cleared).toEqual([peas.id])
    expect((await app.inventory.list(h)).map((i) => i.id)).toEqual([milk.id])
    expect((await app.inventory.restore(cleared)).map((i) => i.id)).toEqual([peas.id])

    await app.inventory.remove(milk.id)
    expect((await app.inventory.list(h)).map((i) => i.id)).toEqual([peas.id])
    // Removed on another phone: saving an edit doesn't bring it back, and a second removal keeps
    // the first date (and so the month it was counted in).
    expect(await code(app.inventory.update(milk.id, { quantity: 1 }))).toBe('item_gone')
    const admin = adminClient()
    const first = (await admin.from('inventory_items').select('deleted_at').eq('id', milk.id).single()).data!.deleted_at
    await new Promise((r) => setTimeout(r, 20))
    await app.inventory.remove(milk.id)
    expect((await admin.from('inventory_items').select('deleted_at').eq('id', milk.id).single()).data!.deleted_at).toBe(first)
    // Another household's items stay out of reach.
    const theirs = await other.client.from('inventory_items').insert({ household_id: otherHousehold, name: 'Bread', category: 'bakery', location: 'pantry' }).select('id').single()
    expect(await code(app.inventory.update(theirs.data!.id, { quantity: 1 }))).not.toBe('ok')
  })

  it('shopping list: add, tick, remove', async () => {
    const added = await app.shopping.add(h, [{ name: 'Eggs', quantity: '12' }, { name: 'Flour', recipeTitle: 'Crêpes' }], [newId(), newId()])
    expect(added.map((i) => i.name)).toEqual(['Eggs', 'Flour'])
    const ticked = await app.shopping.update(added[0].id, { checked: true })
    expect(ticked?.checked).toBe(true)
    await app.shopping.remove([added[1].id])
    const list = await app.shopping.list(h)
    expect(list.map((i) => [i.name, i.checked])).toEqual([['Eggs', true]])
    // A line removed meanwhile (on the other phone) gives null, not an error.
    await app.shopping.remove([added[0].id])
    expect(await app.shopping.update(added[0].id, { checked: false })).toBeNull()
  })

  it('added again after a lost answer: there once; removed since, it is added anew', async () => {
    const id = newId()
    const soup = { name: 'Soup', category: 'canned' as const, quantity: 2, unit: 'cans', location: 'pantry' as const }
    await app.inventory.add(h, soup, id)
    expect(await app.inventory.add(h, soup, id)).toMatchObject({ id, name: 'Soup', quantity: 2 })
    const mine = async () => (await app.inventory.list(h)).filter((i) => i.name === 'Soup')
    expect(await mine()).toHaveLength(1)
    await app.inventory.remove(id)
    expect((await app.inventory.add(h, soup, id)).id).not.toBe(id)
    expect(await mine()).toHaveLength(1)
    await app.inventory.remove((await mine())[0].id)

    const ids = [newId(), newId()]
    const lines = [{ name: 'Rice' }, { name: 'Beans', quantity: '2 cans' }]
    await app.shopping.add(h, lines, ids)
    expect((await app.shopping.add(h, lines, ids)).map((i) => i.id).sort()).toEqual([...ids].sort())
    expect(await app.shopping.list(h)).toHaveLength(2)
    await app.shopping.remove(ids)
    const anew = await app.shopping.add(h, lines, ids)
    expect(anew.map((i) => i.name)).toEqual(['Rice', 'Beans'])
    expect(await app.shopping.list(h)).toHaveLength(2)
    await app.shopping.remove(anew.map((i) => i.id))

    // A number taken in another household says nothing about it, and doesn't stop the addition.
    const theirs = await other.client.from('inventory_items').insert({ household_id: otherHousehold, name: 'Secret', category: 'other', location: 'pantry' }).select('id').single()
    const own = await app.inventory.add(h, soup, theirs.data!.id)
    expect(own).toMatchObject({ name: 'Soup', householdId: h })
    await app.inventory.remove(own.id)
  })

  it('removes a food only as it was seen: bought again, changed or removed meanwhile, nothing happens', async () => {
    const before = await app.inventory.outcomes(h)
    const old = { category: 'dairy' as const, unit: 'L', location: 'fridge' as const, expiresOn: '2026-01-05' }
    const milk = await app.inventory.add(h, { ...old, name: 'Old milk', quantity: 0.35 }, newId())
    const cream = await app.inventory.add(h, { ...old, name: 'Old cream', quantity: null }, newId())
    const undated = await app.inventory.add(h, { ...old, name: 'Undated', quantity: 1, expiresOn: null }, newId())
    // The other phone buys milk: the same row, a new date and amount.
    const bought = await app.inventory.update(milk.id, { quantity: 4, expiresOn: '2026-01-20' })
    expect(await app.inventory.removeSeen(milk, 'thrown')).toBe(false)
    expect(await app.inventory.removeSeen({ ...bought, quantity: 3 }, 'thrown')).toBe(false)
    expect(await app.inventory.removeSeen({ ...undated, expiresOn: '2026-01-05' }, 'thrown')).toBe(false)
    expect((await app.inventory.list(h)).map((i) => i.name)).toEqual(expect.arrayContaining(['Old milk', 'Old cream', 'Undated']))
    expect(await app.inventory.outcomes(h)).toEqual(before)
    // As seen: removed and counted once, a second try says it did nothing.
    const seen = await app.inventory.update(milk.id, { quantity: 0.35, expiresOn: '2026-01-05' })
    for (const food of [seen, cream, undated]) expect(await app.inventory.removeSeen(food, 'thrown')).toBe(true)
    expect(await app.inventory.removeSeen(seen, 'used')).toBe(false)
    expect(await app.inventory.outcomes(h)).toEqual({ ...before, thrown: before.thrown + 3 })
    // Another household's food: out of reach.
    const theirs = await other.client.from('inventory_items').insert({ household_id: otherHousehold, name: 'Theirs', category: 'other', location: 'pantry', quantity: 1 }).select('id').single()
    expect(await app.inventory.removeSeen({ id: theirs.data!.id, expiresOn: null, quantity: 1 }, 'thrown')).toBe(false)
    await app.inventory.restore([milk.id, cream.id, undated.id])
    for (const food of [milk, cream, undated]) await app.inventory.remove(food.id)
    expect(await app.inventory.outcomes(h)).toEqual(before)
  })

  it('used up or thrown out, counted for this month; regulars', async () => {
    expect(await app.inventory.outcomes(h)).toEqual({ used: 0, thrown: 0 })
    const a = await app.inventory.add(h, { name: 'Yogurt', category: 'dairy', quantity: 1, unit: null, location: 'fridge' }, newId())
    const b = await app.inventory.add(h, { name: 'Lettuce', category: 'produce', quantity: 1, unit: null, location: 'fridge' }, newId())
    await app.inventory.remove(a.id, 'used')
    await app.inventory.remove(b.id, 'thrown')
    expect(await app.inventory.outcomes(h)).toEqual({ used: 1, thrown: 1 })
    // What the money saved estimate reads: only what was removed with a reason; Undo takes it out.
    const c = await app.inventory.add(h, { name: 'Bread', category: 'bakery', quantity: 1, unit: null, location: 'pantry' }, newId())
    await app.inventory.remove(c.id)
    const removed = await app.inventory.removed(h)
    expect(removed.map((r) => [r.name, r.category, r.quantity, r.removedAs]).sort()).toEqual([['Lettuce', 'produce', 1, 'thrown'], ['Yogurt', 'dairy', 1, 'used']])
    expect(Date.now() - Date.parse(removed[0].removedAt)).toBeLessThan(60_000)
    await app.inventory.restore([b.id])
    expect((await app.inventory.removed(h)).map((r) => r.name)).toEqual(['Yogurt'])
    await app.inventory.remove(b.id, 'thrown')

    const milk = await app.shopping.addRegular(h, { name: 'Milk', quantity: '4 L' })
    expect(milk).toEqual({ id: expect.any(String), name: 'Milk', quantity: '4 L', aisle: null })
    expect(await code(app.shopping.addRegular(h, { name: 'milk' }))).toBe('regular_exists')
    expect((await app.shopping.regulars(h)).map((r) => r.name)).toEqual(['Milk'])
    expect(await app.shopping.updateRegular(milk.id, { quantity: '2 L', aisle: 'dairy' })).toEqual({ id: milk.id, name: 'Milk', quantity: '2 L', aisle: 'dairy' })
    const eggs = await app.shopping.addRegular(h, { name: 'Eggs' })
    expect(await code(app.shopping.updateRegular(eggs.id, { name: 'milk' }))).toBe('regular_exists')
    await app.shopping.removeRegular(eggs.id)
    expect(await app.shopping.aisleOrder(h)).toEqual([])
    await app.shopping.setAisleOrder(h, ['frozen', 'dairy'])
    await app.shopping.setAisleOrder(h, ['dairy'])
    expect(await app.shopping.aisleOrder(h)).toEqual(['dairy'])
    await app.shopping.removeRegular(milk.id)
    expect(await app.shopping.regulars(h)).toEqual([])
  })

  it('recipes: default sites, add and remove a site, hide and unhide, save and star', async () => {
    const sites = await app.recipes.sites(h)
    expect(sites.map((s) => s.domain)).toContain('ricardocuisine.com')
    // The screen cleans the address first (cleanDomain); the database refuses anything else.
    expect(await code(app.recipes.addSite(h, 'Mordu', 'https://www.mordu.ca/recettes/'))).not.toBe('ok')
    const site = await app.recipes.addSite(h, 'Mordu', 'mordu.ca')
    expect(await code(app.recipes.addSite(h, 'Mordu again', 'mordu.ca'))).toBe('site_exists')
    expect(site.domain).toBe('mordu.ca')
    await app.recipes.removeSite(site.id)
    expect((await app.recipes.sites(h)).some((s) => s.id === site.id)).toBe(false)

    const hidden = await app.recipes.hide(h, 'Liver and onions')
    expect((await app.recipes.hidden(h)).map((x) => x.title)).toContain('Liver and onions')
    await app.recipes.unhide(hidden.id)
    expect(await app.recipes.hidden(h)).toEqual([])
    // Foods we don't like (2026-12-22): the same food once, whatever its accents and capitals.
    expect((await app.recipes.addDisliked(h, ['Olives', 'Pâté'])).map((d) => d.name)).toEqual(['Olives', 'Pâté'])
    const foods = await app.recipes.addDisliked(h, ['pate', 'Peas'])
    expect(foods.map((d) => d.name)).toEqual(['Olives', 'Pâté', 'Peas'])
    await app.recipes.removeDisliked(foods[0].id)
    expect((await app.recipes.disliked(h)).map((d) => d.name)).toEqual(['Pâté', 'Peas'])

    const recipe = {
      title: 'Crêpes',
      mealType: 'breakfast' as const,
      minutes: 20,
      difficulty: 'easy' as const,
      servings: 4,
      ingredients: [{ name: 'Flour', quantity: '1 cup', itemId: null, have: false }],
      steps: ['Mix.', 'Cook.'],
      source: null,
    }
    const saved = await app.recipes.save(h, recipe, false)
    expect(saved).toMatchObject({ starred: false })
    await app.recipes.setStarred(saved.id, true)
    expect((await app.recipes.saved(h)).map((s) => [s.recipe.title, s.starred])).toEqual([['Crêpes', true]])
    await app.recipes.unsave(saved.id)
    expect(await app.recipes.saved(h)).toEqual([])

    // Titles the database would refuse: too long, or only emoji (no letters for the key).
    const long = await app.recipes.save(h, { ...recipe, title: `${'Tarte '.repeat(50)}` }, false)
    expect(long.recipe.title.length).toBeLessThanOrEqual(200)
    const emoji = await app.recipes.save(h, { ...recipe, title: '🍝🍝' }, true)
    expect(emoji).toMatchObject({ starred: true })
    expect((await app.recipes.hide(h, '🍝🍝')).title).toBe('🍝🍝')
    for (const s of await app.recipes.saved(h)) await app.recipes.unsave(s.id)
  })

  it('week plan: plan a saved recipe twice on a day (one line), list, take off; unsaved meanwhile', async () => {
    const recipe = {
      title: 'Soupe aux pois', mealType: 'supper' as const, minutes: 60, difficulty: 'easy' as const, servings: 4,
      ingredients: [], steps: ['Cook.'], source: null,
    }
    const saved = await app.recipes.save(h, recipe, false)
    const day = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
    const line = await app.recipes.planMeal(h, saved.id, day)
    expect(line).toMatchObject({ day, savedId: saved.id })
    expect(await app.recipes.planMeal(h, saved.id, day)).toEqual(line)
    expect(await app.recipes.plan(h)).toEqual([line])
    await app.recipes.unplanMeal(line.id)
    expect(await app.recipes.plan(h)).toEqual([])
    await app.recipes.unsave(saved.id)
    await expect(app.recipes.planMeal(h, saved.id, day)).rejects.toMatchObject({ code: 'saved_gone' })
  })

  it('stores: tick a chain, the same chain twice, untick', async () => {
    const before = await app.stores.list(h)
    const store = await app.stores.add(h, 'voila', 'Voilà')
    expect(store).toMatchObject({ banner: 'voila', name: 'Voilà', website: 'https://voila.ca' })
    expect(await code(app.stores.add(h, 'voila', 'Voilà'))).toBe('store_exists')
    await app.stores.remove(store.id)
    expect((await app.stores.list(h)).length).toBe(before.length)
  })

  it('people: level and name changed, then removed; an app code', async () => {
    const mate = await createTestUser('Mate')
    try {
      const invite = await app.households.createInvite(h)
      await mate.client.rpc('join_household', { p_code: invite.code })
      await app.households.setMemberRole(h, mate.id, 'recipes')
      await app.households.setMemberName(h, mate.id, ' Mamie ')
      const him = (await app.households.getMine(h))!.members.find((m) => m.userId === mate.id)
      expect(him).toMatchObject({ displayName: 'Mamie', role: 'recipes' })
      await app.households.removeMember(h, mate.id)
      expect((await app.households.getMine(h))!.members).toHaveLength(1)
      expect(await app.households.inviteKind((await app.households.createAppInvite(h)).code)).toBe('new_household')
    } finally {
      await deleteTestUsers([mate])
    }
  })

  it('a saved recipe: edited, planned, cooked; a restaurant evening; kept ideas; this phone’s alerts', async () => {
    const recipe = { title: 'Chili', mealType: 'supper' as const, minutes: 45, difficulty: 'easy' as const, servings: 4, ingredients: [], steps: ['Cook.'], source: null }
    const saved = await app.recipes.save(h, recipe, false)
    expect((await app.recipes.updateSaved(saved.id, { ...recipe, title: 'Chili doux' })).recipe.title).toBe('Chili doux')
    const day = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
    // Kept (edited above): planning it again gives it no clean-up day (review of 2026-12-30).
    expect(await app.recipes.setPlannedUntil(saved.id, day)).toBeNull()
    expect((await app.recipes.saved(h)).find((s) => s.id === saved.id)?.plannedUntil).toBeNull()
    // Made by the generator: kept until the later day, never brought back sooner.
    const made = await app.recipes.save(h, { ...recipe, title: 'Chili du plan' }, false, today)
    expect(await app.recipes.setPlannedUntil(made.id, day)).toBe(day)
    expect(await app.recipes.setPlannedUntil(made.id, today)).toBe(day)
    expect((await app.recipes.saved(h)).find((s) => s.id === made.id)?.plannedUntil).toBe(day)
    expect(Date.parse(await app.recipes.markCooked(saved.id))).not.toBeNaN()
    expect(await app.recipes.planRestaurant(h, day, 'supper', 'Chez Ashton')).toMatchObject({ day, restaurant: true, name: 'Chez Ashton' })
    expect(await app.recipes.keptToday(h, day, 'en')).toEqual([])
    const endpoint = `https://fcm.googleapis.com/fcm/send/app-${crypto.randomUUID()}`
    await app.push.save({ endpoint, p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) })
    await app.push.remove(endpoint)
    expect(await code(app.push.save({ endpoint: 'https://evil.test/x', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }))).not.toBe('ok')
  })

  it('a second household: open either; leaving one keeps the other', async () => {
    const invite = await other.client.rpc('create_invite', { p_household_id: otherHousehold })
    expect(await code(app.households.join('ZZZZZZ'))).toBe('invalid_invite')
    const joined = await app.households.join(invite.data.code)
    expect(joined.id).toBe(otherHousehold)
    expect(await code(app.households.join(invite.data.code))).not.toBe('ok')
    const mine = await app.households.getMine(otherHousehold)
    expect(mine?.household.id).toBe(otherHousehold)
    expect(mine?.all.map((x) => x.id).sort()).toEqual([h, otherHousehold].sort())
    expect((await app.households.getMine(h))?.household.id).toBe(h)
    await app.households.leave(otherHousehold)
    expect((await app.households.getMine(otherHousehold))?.household.id).toBe(h)
  })

  it('a member reads every month of used and thrown food, oldest first; an outsider none', async () => {
    const months = [
      { household_id: h, month: '2025-03-01', used: 5, thrown: 2 },
      { household_id: h, month: '2024-11-01', used: 1, thrown: 0 },
    ]
    expect((await adminClient().from('food_outcomes').upsert(months)).error).toBeNull()
    const all = await app.inventory.monthlyOutcomes(h)
    expect(all.slice(0, 2)).toEqual([{ month: '2024-11-01', used: 1, thrown: 0 }, { month: '2025-03-01', used: 5, thrown: 2 }])
    expect(all.map((m) => m.month)).toEqual(all.map((m) => m.month).sort())
    expect((await other.client.from('food_outcomes').select('month').eq('household_id', h)).data).toEqual([])
  })

  it('lists past the database’s 1,000 rows come whole', async () => {
    const before = (await app.inventory.list(h)).length
    const hiddenBefore = (await app.recipes.hidden(h)).length
    const rows = Array.from({ length: 1001 }, (_, i) => ({ household_id: h, name: `Many ${i}`, location: 'pantry' }))
    // Exactly one full page: the next one is empty, not an error.
    const hidden = Array.from({ length: 1000 - hiddenBefore }, (_, i) => ({ household_id: h, title: `Hidden ${i}`, title_key: `hidden ${i}` }))
    expect((await adminClient().from('inventory_items').insert(rows)).error).toBeNull()
    expect((await adminClient().from('hidden_recipes').insert(hidden)).error).toBeNull()
    expect(new Set((await app.inventory.list(h)).map((i) => i.id)).size).toBe(before + 1001)
    expect(await app.recipes.hidden(h)).toHaveLength(1000)
    await adminClient().from('inventory_items').delete().eq('household_id', h).like('name', 'Many %')
    await adminClient().from('hidden_recipes').delete().eq('household_id', h).like('title', 'Hidden %')
  })

  it('a long list changed while its pages are read: nothing is skipped, and the order stays', async () => {
    // Half on the same instant, half a few microseconds apart.
    const at = (i: number) => `2026-12-01T10:00:00.${String(i < 600 ? 100 : i).padStart(6, '0')}Z`
    const foods = Array.from({ length: 1200 }, (_, i) => ({ household_id: h, name: `Long ${i}`, location: 'pantry', added_at: at(i) }))
    const titles = Array.from({ length: 1200 }, (_, i) => ({ household_id: h, title: `Long ${i}`, title_key: `long ${i}`, created_at: at(i) }))
    expect((await adminClient().from('inventory_items').insert(foods)).error).toBeNull()
    expect((await adminClient().from('hidden_recipes').insert(titles)).error).toBeNull()

    /** Reads the list, and once its first page is there, removes the first row of that page. */
    const readWhileRemoving = async <T extends { id: string }>(table: string, read: () => Promise<T[]>, remove: (id: string) => PromiseLike<{ error: unknown }>) => {
      const real = globalThis.fetch
      let removed: string | undefined
      const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const answer = await real(input, init)
        const url = input instanceof Request ? input.url : String(input)
        if (removed === undefined && url.includes(`/rest/v1/${table}?`)) {
          removed = ((await answer.clone().json()) as { id: string }[])[0].id
          expect((await remove(removed)).error).toBeNull()
        }
        return answer
      })
      const rows = await read().finally(() => spy.mockRestore())
      expect(removed).toBeDefined()
      return rows.map((r) => r.id)
    }

    const items = (await app.inventory.list(h)).map((i) => i.id)
    expect(items.length).toBeGreaterThanOrEqual(1200)
    expect(await readWhileRemoving('inventory_items', () => app.inventory.list(h), (id) =>
      adminClient().from('inventory_items').update({ deleted_at: new Date().toISOString() }).eq('id', id))).toEqual(items)

    const hidden = (await app.recipes.hidden(h)).map((r) => r.id)
    expect(hidden.length).toBeGreaterThanOrEqual(1200)
    expect(await readWhileRemoving('hidden_recipes', () => app.recipes.hidden(h), (id) =>
      adminClient().from('hidden_recipes').delete().eq('id', id))).toEqual(hidden)

    await adminClient().from('inventory_items').delete().eq('household_id', h).like('name', 'Long %')
    await adminClient().from('hidden_recipes').delete().eq('household_id', h).like('title', 'Long %')
  })

  it('deleting the household needs its exact name', async () => {
    expect(await code(app.households.deleteAll(h, 'wrong'))).toBe('wrong_name')
    await app.households.deleteAll(h, 'Maison')
    expect(await app.households.getMine()).toBeNull()
  })
})
