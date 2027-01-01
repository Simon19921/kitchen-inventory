import { describe, expect, it } from 'vitest'
import { normalizeChanges, normalizeCheck, normalizeDetected } from './normalize.ts'
import type { InventoryContextItem } from './provider.ts'
import { changeOut, detectedItemOut, detectOut, textOut } from './schemas.ts'

const inv = (p: Partial<InventoryContextItem> & { id: string; name: string }): InventoryContextItem => ({
  canonicalName: null, category: 'other', quantity: null, unit: null, location: 'fridge', ...p,
})
const inventory = [
  inv({ id: 'milk', name: 'Lait 2 %', canonicalName: 'milk', category: 'dairy', location: 'fridge' }),
  inv({ id: 'chk1', name: 'Poulet entier', canonicalName: 'chicken', category: 'meat', location: 'freezer' }),
  inv({ id: 'chk2', name: 'Cuisses de poulet', canonicalName: 'chicken', category: 'meat', location: 'fridge' }),
  inv({ id: 'peas', name: 'Peas', canonicalName: 'pea', category: 'frozen', location: 'freezer' }),
]
const det = (p: Record<string, unknown>) =>
  detectedItemOut.parse({ name: 'X', canonical_name: 'x', category: 'other', location: 'fridge', confidence: 0.9, could_freeze: false, photo: 0, ...p })
const chg = (p: Record<string, unknown>) => changeOut.parse({ action: 'add', name: 'X', canonical_name: 'x', category: 'other', confidence: 0.9, ...p })

describe('photo results', () => {
  it('always asks when confidence is below 0.6, in the user language', () => {
    const [a] = normalizeDetected([det({ name: 'Sauce', confidence: 0.4 })], [], 'fr-CA', ['fridge'])
    expect(a.question).toBe('Est-ce bien « Sauce »?')
    expect(a.choices).toEqual(['Sauce'])
  })

  it('asks just under 0.6, not at 0.6', () => {
    const asked = (confidence: number) => normalizeDetected([det({ confidence })], [], 'en', ['fridge'])[0].question
    expect(asked(0.59)).toBe('Is this “X”?')
    expect(asked(0.6)).toBeNull()
  })

  it('keeps the model question and choices when given', () => {
    const [a] = normalizeDetected([det({ confidence: 0.3, question: 'Soup or chili?', choices: ['Soup', 'Chili', 'Soup'] })], [], 'en', ['fridge'])
    expect(a).toMatchObject({ question: 'Soup or chili?', choices: ['Soup', 'Chili'] })
  })

  it('matches existing items in the same place, never in another place, and drops made-up ids', () => {
    const items = normalizeDetected(
      [
        det({ name: 'Milk', canonical_name: 'Milk', location: 'fridge' }),
        det({ name: 'Peas', canonical_name: 'pea', location: 'fridge', match_id: 'peas' }),
        det({ name: 'Ham', canonical_name: 'ham', match_id: 'invented' }),
      ],
      inventory,
      'en',
      ['fridge'],
    )
    expect(items.map((i) => i.matchId)).toEqual(['milk', null, null])
  })

  it('two items of one food: the one with exactly that name, or none when the name says neither', () => {
    const milks = [
      inv({ id: 'two', name: 'Milk 2%', canonicalName: 'milk', category: 'dairy' }),
      inv({ id: 'skim', name: 'Skim milk', canonicalName: 'milk', category: 'dairy' }),
    ]
    const match = (name: string, source: 'fridge' | 'groceries', location = 'fridge') =>
      normalizeDetected([det({ name, canonical_name: 'milk', category: 'dairy', location })], milks, 'en', [source])[0].matchId
    expect(match('milk 2%', 'fridge')).toBe('two')
    expect(match('Milk', 'fridge')).toBeNull()
    expect(match('Skim milk', 'groceries', 'pantry')).toBe('skim')
  })

  it('updates an existing item from one detected item at most; the others are added', () => {
    const items = normalizeDetected(
      [
        det({ name: 'Lait 2 %', canonical_name: 'milk', match_id: 'milk' }),
        det({ name: 'Skim milk', canonical_name: 'milk', match_id: 'milk' }),
        det({ name: 'Lait au chocolat', canonical_name: 'milk' }),
      ],
      inventory,
      'fr-CA',
      ['fridge'],
    )
    expect(items.map((i) => i.matchId)).toEqual(['milk', null, null])
  })

  it('lists the same food in the same place once, and keeps photo indexes in range', () => {
    const items = normalizeDetected([det({ name: 'Eggs', canonical_name: 'egg', photo: 7 }), det({ name: 'eggs', canonical_name: 'Egg' })], [], 'en', ['fridge', 'fridge'])
    expect(items).toHaveLength(1)
    expect(items[0].photo).toBe(1)
  })

  it('keeps different products that share a simple name', () => {
    const items = normalizeDetected([det({ name: 'Milk 2%', canonical_name: 'milk' }), det({ name: 'Skim milk', canonical_name: 'milk' })], [], 'en', ['fridge'])
    expect(items.map((i) => i.name)).toEqual(['Milk 2%', 'Skim milk'])
  })

  it('marks items from a photo of groceries as bought, and nothing else', () => {
    const items = normalizeDetected(
      [det({ name: 'Eggs', canonical_name: 'egg', photo: 0 }), det({ name: 'Rice', canonical_name: 'rice', location: 'pantry', photo: 1 })],
      [],
      'en',
      ['fridge', 'groceries'],
    )
    expect(items.map((i) => i.bought)).toEqual([false, true])
  })

  it('matches bought food in any place, and proposes the place where it already is', () => {
    const items = normalizeDetected(
      [
        // The model proposes the fridge for fresh peas; the household keeps its peas in the freezer.
        det({ name: 'Peas', canonical_name: 'pea', location: 'fridge' }),
        // A model id in another place is accepted for groceries.
        det({ name: 'Whole chicken', canonical_name: 'chicken', location: 'fridge', match_id: 'chk1' }),
        det({ name: 'Lait 2 %', canonical_name: 'milk', location: 'fridge' }),
      ],
      inventory,
      'fr-CA',
      ['groceries'],
    )
    expect(items.map((i) => [i.matchId, i.location])).toEqual([
      ['peas', 'freezer'],
      ['chk1', 'freezer'],
      ['milk', 'fridge'],
    ])
  })

  it('prefers the bought food in the proposed place, and adds it when the place is ambiguous', () => {
    const fridge = normalizeDetected([det({ name: 'Chicken thighs', canonical_name: 'chicken', location: 'fridge' })], inventory, 'en', ['groceries'])
    expect(fridge[0]).toMatchObject({ matchId: 'chk2', location: 'fridge' })
    // Chicken is in the fridge and the freezer: nothing in the pantry, two elsewhere, so no guess.
    const pantry = normalizeDetected([det({ name: 'Chicken', canonical_name: 'chicken', location: 'pantry' })], inventory, 'en', ['groceries'])
    expect(pantry[0]).toMatchObject({ matchId: null, location: 'pantry' })
  })

  it('a receipt: bought food with the price paid, rounded to the cent; prices from other photos are dropped', () => {
    const [milk, banana, cheese] = normalizeDetected(
      [
        det({ name: 'Lait 2 %', canonical_name: 'milk', location: 'fridge', price: 6.494, price_per: 'item' }),
        det({ name: 'Bananes', canonical_name: 'banana', location: 'pantry', price: 1.74, price_per: 'kg' }),
        det({ name: 'Fromage', canonical_name: 'cheese', location: 'fridge', price: 5, photo: 1 }),
      ],
      inventory,
      'fr-CA',
      ['receipt', 'fridge'],
    )
    expect(milk).toMatchObject({ bought: true, matchId: 'milk', price: { amount: 6.49, per: 'item' } })
    expect(banana).toMatchObject({ bought: true, price: { amount: 1.74, per: 'kg' } })
    expect(cheese.bought).toBe(false)
    expect(cheese.price).toBeUndefined()
  })

  it('a price that makes no sense is dropped', () => {
    expect(det({ price: -2 }).price).toBeUndefined()
    expect(det({ price: 50_000 }).price).toBeUndefined()
    expect(det({ price: 3, price_per: 'lb' }).price_per).toBeUndefined()
  })
  it('passes the brand and whether the amount was read on the package; nonsense is dropped', () => {
    const [flour, guess, plain] = normalizeDetected(
      [
        det({ name: 'Farine', canonical_name: 'flour', quantity: 5, unit: 'kg', amount_read: false, brand: ' Five Roses ' }),
        det({ name: 'Sucre', canonical_name: 'sugar', amount_read: 'maybe', brand: 42 }),
        det({ name: 'Sel', canonical_name: 'salt' }),
      ],
      [], 'fr-CA', ['pantry'],
    )
    expect(flour).toMatchObject({ brand: 'Five Roses', amountRead: false })
    expect(guess.brand).toBeUndefined()
    expect(guess.amountRead).toBeUndefined()
    expect('brand' in plain || 'amountRead' in plain).toBe(false)
  })
})

describe('where an asked-about item is in its photo', () => {
  it('keeps a valid box and drops a broken one (the app then shows the whole photo)', () => {
    const asked = { confidence: 0.4, question: 'What is in the blue container?', choices: ['Soup'] }
    const [ok] = normalizeDetected([det({ ...asked, box_2d: [550.4, 300, 750, 600] })], [], 'en', ['fridge'])
    expect(ok.box).toEqual([550, 300, 750, 600])
    for (const bad of [[0, 0, 1200, 10], [500, 300, 400, 600], [1, 2, 3], 'top left']) {
      const [item] = normalizeDetected([det({ ...asked, name: 'Y', box_2d: bad })], [], 'en', ['fridge'])
      expect(item.box, JSON.stringify(bad)).toBeUndefined()
      expect(item.question).toBe('What is in the blue container?')
    }
  })
})

describe('typed changes', () => {
  it('food bought and put in another place is new there, even with the id of the same food elsewhere (review of 2026-12-30)', () => {
    const milk = inventory.find((i) => i.id === 'milk')!
    const elsewhere = milk.location === 'freezer' ? 'fridge' : 'freezer'
    const [given, only, same] = normalizeChanges(
      [
        chg({ action: 'add', name: 'milk', canonical_name: 'milk', category: 'dairy', item_id: 'milk', location: elsewhere, quantity: 1 }),
        chg({ action: 'add', name: 'milk', canonical_name: 'milk', category: 'dairy', candidate_ids: ['milk'], location: elsewhere, quantity: 1 }),
        chg({ action: 'add', name: 'milk', canonical_name: 'milk', category: 'dairy', item_id: 'milk', location: milk.location, quantity: 1 }),
      ],
      inventory,
      'en',
    )
    expect([given.itemId, only.itemId, same.itemId]).toEqual([null, null, 'milk'])
  })

  it('keeps why food was removed, only on a remove (2026-12-20)', () => {
    const [eaten, thrown, moved] = normalizeChanges(
      [
        chg({ action: 'remove', name: 'milk', item_id: 'milk', removed_as: 'used' }),
        chg({ action: 'remove', name: 'peas', item_id: 'peas', removed_as: 'thrown' }),
        chg({ action: 'move', name: 'milk', item_id: 'milk', location: 'freezer', removed_as: 'thrown' }),
      ],
      inventory,
      'en',
    )
    expect([eaten.removedAs, thrown.removedAs, moved.removedAs]).toEqual(['used', 'thrown', null])
  })

  it('opened food: the day is kept for an update or an add only, and an amount that did not change is not sent (2026-12-23)', () => {
    const milk = inventory.find((i) => i.id === 'milk')!
    const [same, left, gone, wrong, eggs] = normalizeChanges(
      [
        chg({ action: 'update', name: 'milk', item_id: 'milk', opened_days_ago: 0, quantity: milk.quantity ?? undefined, unit: milk.unit ?? undefined }),
        chg({ action: 'update', name: 'milk', item_id: 'milk', opened_days_ago: 1, quantity: 0.25, unit: 'L' }),
        chg({ action: 'remove', name: 'milk', item_id: 'milk', opened_days_ago: 0 }),
        chg({ action: 'update', name: 'milk', item_id: 'milk', quantity: milk.quantity ?? undefined }),
        // Opened, said with the amount there is: only the opening is news.
        chg({ action: 'update', name: 'eggs', item_id: 'eggs', opened_days_ago: 0, quantity: 12, unit: 'pcs' }),
      ],
      [...inventory, inv({ id: 'eggs', name: 'Eggs', quantity: 12, unit: 'pcs' })],
      'en',
    )
    expect(eggs).toMatchObject({ openedDaysAgo: 0, quantity: null, unit: null })
    expect(same).toMatchObject({ openedDaysAgo: 0, quantity: null })
    expect(left).toMatchObject({ openedDaysAgo: 1, quantity: 0.25, unit: 'L' })
    expect(gone.openedDaysAgo).toBeNull()
    expect(wrong).toMatchObject({ openedDaysAgo: null, quantity: milk.quantity })
    const raw = { action: 'update', name: 'milk', canonical_name: 'milk', category: 'dairy', confidence: 0.9 }
    expect(textOut.parse({ changes: [{ ...raw, opened_days_ago: -2 }] }).changes[0].opened_days_ago).toBeUndefined()
  })

  it('a recipe wish the model gets wrong is dropped, the changes still come back', () => {
    const base = { changes: [{ action: 'remove', name: 'milk', canonical_name: 'milk', category: 'dairy', confidence: 0.9 }] }
    expect(textOut.parse({ ...base, recipe: { dish: '  ' } }).recipe).toBeNull()
    expect(textOut.parse({ ...base, recipe: 'butter chicken' }).recipe).toBeNull()
    expect(textOut.parse({ ...base, changes: [{ ...base.changes[0], removed_as: 'eaten' }] }).changes[0].removed_as).toBeUndefined()
    expect(textOut.parse({ ...base, recipe: { dish: 'Poutine' } }).recipe).toEqual({ dish: 'Poutine', save: false })
    expect(textOut.parse(base).recipe).toBeNull()
  })

  it('asks which one when two items could match ("we finished the chicken")', () => {
    const [c] = normalizeChanges([chg({ action: 'remove', name: 'chicken', canonical_name: 'chicken' })], inventory, 'en')
    expect(c).toMatchObject({ itemId: null, candidateIds: ['chk1', 'chk2'], question: 'Which “chicken” do you mean?', unmatched: false })
  })

  it('uses a single candidate directly, and matches across languages by canonical key', () => {
    expect(normalizeChanges([chg({ action: 'remove', name: 'milk', candidate_ids: ['milk'] })], inventory, 'en')[0].itemId).toBe('milk')
    expect(normalizeChanges([chg({ action: 'move', name: 'the milk', canonical_name: 'milk', location: 'freezer' })], inventory, 'en')[0]).toMatchObject({
      itemId: 'milk',
      question: null,
    })
  })

  it('flags a remove that matches nothing, and ignores made-up ids', () => {
    const [c] = normalizeChanges([chg({ action: 'remove', name: 'caviar', canonical_name: 'caviar', item_id: 'zzz' })], inventory, 'fr-CA')
    expect(c).toMatchObject({ itemId: null, unmatched: true, question: '« caviar » n’est pas dans l’inventaire. Vérifiez le nom.' })
  })

  it('the choice offered holds only items that exist, each once', () => {
    const [c] = normalizeChanges([chg({ action: 'remove', name: 'chicken', candidate_ids: ['chk1', 'gone', 'chk2', 'chk1'] })], inventory, 'en')
    expect(c.candidateIds).toEqual(['chk1', 'chk2'])
  })

  it('an unsure change still asks, even when it found its item', () => {
    const [c] = normalizeChanges([chg({ action: 'remove', name: 'milk', item_id: 'milk', confidence: 0.4 })], inventory, 'en')
    expect(c).toMatchObject({ itemId: 'milk', question: 'Is this “milk”?' })
  })

  it('cooked dishes come back once each, at most 3; a malformed list is dropped (2026-12-21)', () => {
    const base = { changes: [] }
    expect(textOut.parse({ ...base, cooked: [{ dish: ' Potage aux carottes ' }, { dish: 'Potage aux carottes' }, { dish: '' }] }).cooked).toEqual(['Potage aux carottes'])
    expect(textOut.parse({ ...base, cooked: [{ dish: 'a' }, { dish: 'b' }, { dish: 'c' }, { dish: 'd' }] }).cooked).toEqual(['a', 'b', 'c'])
    expect(textOut.parse({ ...base, cooked: 'soup' }).cooked).toEqual([])
    expect(textOut.parse(base).cooked).toEqual([])
  })

  it('new leftovers are counted in portions with the leftovers key, never added to another dish’s leftovers', () => {
    const withPasta = [...inventory, inv({ id: 'pasta', name: 'Restes : Pâtes au pesto', canonicalName: 'leftovers', category: 'leftovers', quantity: 2, unit: 'portion' })]
    const [soup] = normalizeChanges(
      [chg({ name: 'Restes : Potage aux carottes', canonical_name: 'leftovers', category: 'leftovers', quantity: 1, unit: 'portions', location: 'fridge' })],
      withPasta,
      'fr-CA',
    )
    expect(soup).toMatchObject({ itemId: null, canonicalName: 'leftovers', unit: 'portion', quantity: 1 })
    const [named] = normalizeChanges([chg({ name: 'Leftover soup', canonical_name: 'carrot soup', category: 'leftovers', quantity: 2 })], withPasta, 'en')
    expect(named).toMatchObject({ canonicalName: 'leftovers', unit: 'portion' })
    // Eating some of the pesto pasta still points to it.
    const [ate] = normalizeChanges([chg({ action: 'update', name: 'Restes : Pâtes au pesto', canonical_name: 'leftovers', category: 'leftovers', item_id: 'pasta', quantity: 1 })], withPasta, 'fr-CA')
    expect(ate).toMatchObject({ itemId: 'pasta', quantity: 1 })
  })

  it('adds to an existing item only in the same place', () => {
    const [same] = normalizeChanges([chg({ name: 'milk', canonical_name: 'milk', location: 'fridge', quantity: 2 })], inventory, 'en')
    const [other] = normalizeChanges([chg({ name: 'milk', canonical_name: 'milk', location: 'pantry' })], inventory, 'en')
    expect(same.itemId).toBe('milk')
    expect(other.itemId).toBeNull()
    expect(other.unmatched).toBe(false)
  })
})

describe('rename check', () => {
  const item = { name: 'Eggs', category: 'fruit' as const, quantity: 2, unit: 'kg', location: 'fridge' as const }
  it('keeps only what differs from the item', () => {
    expect(normalizeCheck({ category: 'eggs', quantity_ok: false, quantity: 12, unit: 'pcs', why: 'Counted.' }, item))
      .toEqual({ category: 'eggs', quantity: 12, unit: 'pcs', why: 'Counted.' })
    // The amount is fine: only the category.
    expect(normalizeCheck({ category: 'eggs', quantity_ok: true, quantity: 12, unit: 'pcs' }, item)).toEqual({ category: 'eggs' })
    // The same amount again, or "not ok" without an amount, is no suggestion.
    expect(normalizeCheck({ category: 'fruit', quantity_ok: false, quantity: 2, unit: 'KG' }, item)).toBeNull()
    expect(normalizeCheck({ category: 'fruit', quantity_ok: false }, item)).toBeNull()
  })
  it('the reason gets curly apostrophes', () => {
    expect(normalizeCheck({ category: 'eggs', quantity_ok: true, why: "Ça n'a pas de sens pour l'œuf ('x')." }, item)?.why).toBe("Ça n’a pas de sens pour l’œuf ('x').")
  })
  it('"other" never replaces a category', () => {
    expect(normalizeCheck({ category: 'other', quantity_ok: true, why: 'x' }, item)).toBeNull()
  })
})

describe('leftovers are matched by dish name only', () => {
  const left = [
    inv({ id: 'chili', name: 'Leftovers: chili', canonicalName: 'leftovers', category: 'leftovers' }),
    inv({ id: 'frozen', name: 'Lasagna', canonicalName: 'lasagna', category: 'frozen', location: 'freezer' }),
  ]
  const out = (p: Record<string, unknown>, items = left) =>
    normalizeChanges([chg({ action: 'remove', canonical_name: 'leftovers', category: 'leftovers', ...p })], items, 'en')[0]

  it('never takes another dish’s leftovers ("threw out the leftover lasagna")', () => {
    expect(out({ name: 'Leftovers: lasagna' })).toMatchObject({ itemId: null, candidateIds: [], unmatched: true })
    expect(out({ name: 'leftover lasagna', canonical_name: 'lasagna' })).toMatchObject({ itemId: null, unmatched: true })
    const french = [inv({ id: 'soupe', name: 'Restes : soupe', canonicalName: 'leftovers', category: 'leftovers' })]
    expect(out({ name: 'Restes : ragoût' }, french)).toMatchObject({ itemId: null, unmatched: true })
    expect(out({ name: 'reste de soupe' }, french).itemId).toBe('soupe')
  })

  it('finds its own dish, and asks which when no dish is named and there are several', () => {
    expect(out({ name: 'the leftover chili' }).itemId).toBe('chili')
    expect(out({ name: 'Chili', canonical_name: 'chili' }).itemId).toBe('chili')
    expect(out({ name: 'the leftovers' }).itemId).toBe('chili')
    const two = [...left, inv({ id: 'stew', name: 'Leftovers: stew', canonicalName: 'leftovers', category: 'leftovers' })]
    expect(out({ name: 'the leftovers' }, two)).toMatchObject({ itemId: null, candidateIds: ['chili', 'stew'] })
  })

  it('a photo never updates another dish’s leftovers', () => {
    const [a] = normalizeDetected([det({ name: 'Leftovers', canonical_name: 'leftovers', category: 'leftovers' })], left, 'en', ['fridge'])
    expect(a.matchId).toBeNull()
  })
})

describe('the same line twice', () => {
  const jug = { name: 'Lait 2 %', canonical_name: 'milk', category: 'dairy', quantity: 4, unit: 'L' }

  it('keeps both lines of bought food in one photo', () => {
    for (const source of ['receipt', 'groceries'] as const) {
      const items = normalizeDetected([det(jug), det(jug)], inventory, 'fr-CA', [source])
      expect(items.map((i) => [i.quantity, i.matchId])).toEqual([[4, 'milk'], [4, null]])
    }
  })

  it('keeps one for the same thing in two photos, or twice in a photo of a place', () => {
    expect(normalizeDetected([det(jug), det({ ...jug, photo: 1 })], [], 'en', ['groceries', 'groceries'])).toHaveLength(1)
    expect(normalizeDetected([det(jug), det(jug)], [], 'en', ['fridge'])).toHaveLength(1)
  })
})

describe('long answers', () => {
  it('a big grocery trip typed in one message, or four crowded photos, are not refused whole', () => {
    const change = { action: 'add', name: 'Pommes', canonical_name: 'apple', category: 'produce', confidence: 0.9 }
    expect(textOut.parse({ changes: Array(120).fill(change) }).changes).toHaveLength(120)
    const item = { name: 'Lait', canonical_name: 'milk', category: 'dairy', location: 'fridge', confidence: 0.9, could_freeze: false, photo: 0 }
    expect(detectOut.parse({ items: Array(200).fill(item) }).items).toHaveLength(200)
  })
})
