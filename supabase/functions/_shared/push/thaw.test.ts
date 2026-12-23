// The thaw alert's copy of the app's matching (app-copy.ts, thaw.ts) must stay the app's: the
// copied lines word for word, and the same foods as Home for the same cases.
import { readFileSync } from 'node:fs'
import { createInstance } from 'i18next'
import { describe, expect, it } from 'vitest'
import en from '../../../../apps/web/src/i18n/locales/en.json' with { type: 'json' }
import fr from '../../../../apps/web/src/i18n/locales/fr-CA.json' with { type: 'json' }
import { thawFor } from '../../../../apps/web/src/lib/thaw.ts'
import type { InventoryItem, PlannedMeal, SavedRecipe } from '../../../../apps/web/src/services/types.ts'
import { thawNotice } from './messages.ts'
import { thawFoods, type ThawHousehold } from './thaw.ts'

const read = (path: string) => readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8')

/** The lines of an app file between two marks. */
function part(path: string, from: string, to?: string): string {
  const text = read(`apps/web/src/lib/${path}`)
  const start = text.indexOf(from)
  const end = to ? text.indexOf(to, start) : text.length
  expect(start, `${path}: ${from}`).toBeGreaterThanOrEqual(0)
  expect(end, `${path}: ${to}`).toBeGreaterThan(start)
  return text.slice(start, end).trimEnd()
}

describe('the copy of the app’s matching', () => {
  const copy = read('supabase/functions/_shared/push/app-copy.ts')

  it.each([
    ['remember.ts', '/** Remembers', undefined],
    ['inventory.ts', 'export function todayIso', '\n\n'],
    ['shelfLife.ts', "type Days = number | 'never'", 'type FoodLike = {'],
    ['recipes.ts', 'const wordsOf = remember(', '/**\n * A kept recipe against'],
  ] as const)('has the lines of %s word for word', (path, from, to) => {
    expect(copy).toContain(part(path, from, to))
  })

  it('has the app’s table of foods (run data/foodkeeper/build_shelf_life.py, or copy the file)', () => {
    expect(read('supabase/functions/_shared/push/shelfLife.data.json')).toBe(read('apps/web/src/lib/shelfLife.data.json'))
  })
})

const TODAY = '2026-12-23'
const TOMORROW = '2026-12-24'

type Food = Partial<InventoryItem> & { name: string }
const food = (f: Food, n: number): InventoryItem => ({
  id: `i${n}`, householdId: 'h', canonicalName: null, category: 'meat', quantity: null, unit: null, location: 'freezer',
  addedAt: '2026-12-01T00:00:00Z', expiresOn: null, expiryEstimated: false, status: 'ok', confirmed: true, updatedAt: '2026-12-01T00:00:00Z', openedOn: null, ...f,
})

type Ingredient = string | { name: string; status?: 'have' | 'missing' | 'staple'; itemId?: string; substitute?: string }
type Meal = { title?: string; meal?: 'breakfast' | 'lunch' | 'supper'; needs: Ingredient[]; leftovers?: boolean; day?: string }

/** The same case given to the app (Home) and to the server, as the database hands it over. */
function both(foods: Food[], meals: Meal[]) {
  const items = foods.map(food)
  const saved = meals.map((m, n): SavedRecipe => ({
    id: `s${n}`, starred: false, createdAt: '2026-12-01T00:00:00Z', lastCookedAt: null, plannedUntil: null,
    recipe: {
      title: m.title ?? `Meal ${n}`, mealType: 'supper', servings: 4, minutes: 30, difficulty: 'easy', steps: [], source: null,
      ingredients: m.needs.map((g) => {
        const o = typeof g === 'string' ? { name: g } : g
        return { name: o.name, quantity: null, status: o.status ?? 'missing', itemId: o.itemId ?? null, ...(o.substitute ? { substitute: { name: o.substitute, itemId: null } } : {}) }
      }),
    },
  } as SavedRecipe))
  const plan: PlannedMeal[] = meals.map((m, n) => ({ id: `p${n}`, day: m.day ?? TOMORROW, savedId: `s${n}`, meal: m.meal ?? 'supper', leftovers: m.leftovers ?? false }))
  const server: ThawHousehold = {
    household: null,
    // The database leaves out other days, leftovers lines and used-up food (supabase/tests/thaw.test.ts).
    meals: plan.filter((p) => p.day === TOMORROW && !p.leftovers).map((p) => {
      const r = saved.find((s) => s.id === p.savedId)!.recipe
      return { meal: p.meal, title: r.title, ingredients: r.ingredients.map((g) => ({ name: g.name, status: g.status, itemId: g.itemId })) }
    }),
    items: items.filter((i) => i.status !== 'used_up'),
  }
  return { app: thawFor(TOMORROW, plan, saved, items, TODAY), server: thawFoods(server, TODAY) }
}

const CASES: [string, Food[], Meal[], string[]][] = [
  ['an English name, cut and plural aside', [{ name: 'Chicken' }], [{ needs: ['chicken thighs', 'rice'] }], ['chicken thighs']],
  ['a French name, accents and plural', [{ name: 'Poulet' }, { name: 'Crevettes', category: 'seafood' }], [{ needs: ['Cuisses de poulet', 'crevette'] }], ['Cuisses de poulet', 'crevette']],
  ['the AI’s English name', [{ name: 'Bœuf haché', canonicalName: 'ground beef' }], [{ needs: ['ground beef'] }], ['ground beef']],
  ['an item linked by id', [{ name: 'Mystery bag' }], [{ needs: [{ name: 'pork', status: 'have', itemId: 'i0' }] }], ['pork']],
  ['a link to food that is gone', [{ name: 'Pork' }], [{ needs: [{ name: 'pork', status: 'have', itemId: 'gone' }] }], ['pork']],
  ['in the fridge and the freezer, fridge first', [{ name: 'Chicken', location: 'fridge' }, { name: 'Chicken' }], [{ needs: ['chicken'] }], []],
  ['in the fridge and the freezer, freezer first', [{ name: 'Chicken' }, { name: 'Chicken', location: 'fridge' }], [{ needs: ['chicken'] }], []],
  ['leftovers of a dish are not its food', [{ name: 'Leftovers: Chicken curry', category: 'leftovers', canonicalName: 'leftovers' }], [{ needs: ['chicken'] }], []],
  ['cooked food asked for is leftovers', [{ name: 'Restes : riz', category: 'leftovers' }], [{ needs: ['riz cuit'] }], ['riz cuit']],
  ['past its date', [{ name: 'Chicken', expiresOn: '2026-12-22' }], [{ needs: ['chicken'] }], []],
  ['past its date, linked by id', [{ name: 'Chicken', expiresOn: '2026-12-22' }], [{ needs: [{ name: 'chicken', status: 'have', itemId: 'i0' }] }], []],
  ['a guessed date in the freezer does not count', [{ name: 'Chicken', expiresOn: '2026-12-01', expiryEstimated: true }], [{ needs: ['chicken'] }], ['chicken']],
  ['dated today', [{ name: 'Chicken', expiresOn: TODAY }], [{ needs: ['chicken'] }], ['chicken']],
  ['a staple', [{ name: 'Butter', category: 'dairy' }], [{ needs: [{ name: 'butter', status: 'staple' }] }], []],
  ['a substitute in the freezer', [{ name: 'Turkey' }], [{ needs: [{ name: 'veal', substitute: 'turkey' }] }], []],
  ['a kind of food, none named', [{ name: 'Pork' }], [{ needs: ['meat'] }], []],
  ['not another food with a shared word', [{ name: 'Peanut butter' }, { name: 'Chicken broth' }], [{ needs: ['butter', 'chicken'] }], []],
  ['in the fridge, too old for tomorrow', [{ name: 'Chicken', location: 'fridge', expiresOn: TODAY }, { name: 'Chicken' }], [{ needs: ['chicken'] }], ['chicken']],
  ['the same, linked by id', [{ name: 'Chicken', location: 'fridge', expiresOn: TODAY }, { name: 'Chicken' }], [{ needs: [{ name: 'chicken', status: 'have', itemId: 'i0' }] }], ['chicken']],
  ['in the fridge, good until tomorrow', [{ name: 'Chicken' }, { name: 'Chicken', location: 'fridge', expiresOn: TOMORROW }], [{ needs: ['chicken'] }], []],
  ['two names of one food', [{ name: 'Steak haché' }], [{ needs: ['boeuf haché'] }], ['boeuf haché']],
  ['ground pork is not the ground beef a recipe asks for', [{ name: 'Boeuf haché' }, { name: 'Steak haché de porc', location: 'fridge', expiresOn: '2026-12-26' }], [{ needs: ['Boeuf haché'] }], ['Boeuf haché']],
  ['the cut named is in the freezer, another in the fridge', [{ name: 'Poitrines de poulet' }, { name: 'Poulet', location: 'fridge' }], [{ needs: ['Poitrines de poulet'] }], []],
  ['used up', [{ name: 'Chicken', status: 'used_up' }], [{ needs: ['chicken'] }], []],
  ['a leftovers meal, another day', [{ name: 'Chicken' }], [{ needs: ['chicken'], leftovers: true }, { needs: ['chicken'], day: TODAY }], []],
  [
    'meals in their order, each food once',
    [{ name: 'Chicken' }, { name: 'Bread', category: 'bakery' }, { name: 'Peas', category: 'produce' }],
    [{ title: 'Curry', needs: ['chicken', 'peas'] }, { title: 'Toast', meal: 'breakfast', needs: ['bread'] }, { title: 'Salad', meal: 'lunch', needs: ['lettuce'] }, { title: 'Pie', needs: ['chicken'] }],
    ['bread', 'chicken', 'peas'],
  ],
]

describe('the same foods as Home', () => {
  it.each(CASES)('%s', (_name, foods, meals, expected) => {
    const { app, server } = both(foods, meals)
    expect(app.foods).toEqual(expected)
    expect(server).toEqual(app)
  })
})

it('a household filled on purpose is left out', () => {
  const meals = [{ meal: 'supper', title: 'Curry', ingredients: [{ name: 'chicken', status: null, itemId: null }] }]
  const chickens = (n: number) => Array.from({ length: n }, (_, i) => food({ name: 'Chicken' }, i))
  expect(thawFoods({ meals, items: chickens(1000) }, TODAY).foods).toEqual(['chicken'])
  expect(thawFoods({ meals, items: chickens(1001) }, TODAY).foods).toEqual([])
})

describe('the thaw alert’s words', () => {
  const one = [{ household: null, foods: ['chicken thighs'], meals: ['Chicken curry'] }]

  it('in English and French; nothing to take out, no alert', () => {
    expect(thawNotice('en', one)).toEqual({ title: 'Take out of the freezer tonight', body: 'Chicken thighs, for tomorrow: Chicken curry.', url: '/recipes/week', tag: 'thaw' })
    expect(thawNotice('fr-CA', [{ household: null, foods: ['poulet'], meals: ['Cari au poulet'] }])).toMatchObject({
      title: 'À sortir du congélateur ce soir',
      body: 'Poulet, pour demain\u00a0: Cari au poulet.',
    })
    expect(thawNotice('en', [{ household: null, foods: [], meals: [] }])).toBeNull()
  })

  it('four foods and how many more; each household named for a person in several', () => {
    const many = [
      { household: 'Home', foods: ['a', 'b', 'c'], meals: ['Soup'] },
      { household: 'Cottage', foods: ['a', 'd', 'e'], meals: ['Stew'] },
    ]
    expect(thawNotice('en', many)!.body).toBe('A (Home), b (Home), c (Home), a (Cottage) and 2 more, for tomorrow: Soup, Stew.')
    expect(thawNotice('fr-CA', many)!.body).toBe('A (Home), b (Home), c (Home), a (Cottage) et 2 autres, pour demain\u00a0: Soup, Stew.')
  })

  it.each([['en', en], ['fr-CA', fr]] as const)('the Android app’s words are the same (%s)', async (language, words) => {
    const i18n = createInstance()
    await i18n.init({ lng: language, resources: { [language]: { translation: words } }, interpolation: { escapeValue: false } })
    const server = thawNotice(language, [{ household: null, foods: ['a', 'b', 'c', 'd', 'e'], meals: ['Soup', 'Stew'] }])!
    const list = i18n.t('alerts.thawListMore', { list: 'a, b, c, d', count: 1 })
    expect(server.title).toBe(i18n.t('alerts.thawTitle'))
    expect(server.body).toBe(i18n.t('alerts.thawBody', { list: `A${list.slice(1)}`, meals: 'Soup, Stew' }))
  })
})
