import { describe, expect, it } from 'vitest'
import { normalizeChanges, normalizeDetected } from './normalize.ts'
import type { InventoryContextItem } from './provider.ts'
import { changeOut, detectedItemOut } from './schemas.ts'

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
    const [a] = normalizeDetected([det({ name: 'Sauce', confidence: 0.4 })], [], 'fr-CA', 1)
    expect(a.question).toBe('Est-ce bien « Sauce »?')
    expect(a.choices).toEqual(['Sauce'])
  })

  it('keeps the model question and choices when given', () => {
    const [a] = normalizeDetected([det({ confidence: 0.3, question: 'Soup or chili?', choices: ['Soup', 'Chili', 'Soup'] })], [], 'en', 1)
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
      1,
    )
    expect(items.map((i) => i.matchId)).toEqual(['milk', null, null])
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
      1,
    )
    expect(items.map((i) => i.matchId)).toEqual(['milk', null, null])
  })

  it('lists the same food in the same place once, and keeps photo indexes in range', () => {
    const items = normalizeDetected([det({ name: 'Eggs', canonical_name: 'egg', photo: 7 }), det({ name: 'eggs', canonical_name: 'Egg' })], [], 'en', 2)
    expect(items).toHaveLength(1)
    expect(items[0].photo).toBe(1)
  })

  it('keeps different products that share a simple name', () => {
    const items = normalizeDetected([det({ name: 'Milk 2%', canonical_name: 'milk' }), det({ name: 'Skim milk', canonical_name: 'milk' })], [], 'en', 1)
    expect(items.map((i) => i.name)).toEqual(['Milk 2%', 'Skim milk'])
  })
})

describe('typed changes', () => {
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

  it('adds to an existing item only in the same place', () => {
    const [same] = normalizeChanges([chg({ name: 'milk', canonical_name: 'milk', location: 'fridge', quantity: 2 })], inventory, 'en')
    const [other] = normalizeChanges([chg({ name: 'milk', canonical_name: 'milk', location: 'pantry' })], inventory, 'en')
    expect(same.itemId).toBe('milk')
    expect(other.itemId).toBeNull()
    expect(other.unmatched).toBe(false)
  })
})
