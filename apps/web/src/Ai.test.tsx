import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { addAmounts, changeReviewed, convertQuantity, mergeDetected, planPhotos, planText, rematch, rematchBought, type ReviewChange, type ReviewItem } from './lib/proposals'
import { runLimited } from './lib/photos'
import { ServiceError, type InventoryItem, type ProposedItem } from './services/types'
import { createFakeServices, fakeItem, proposedChange, proposedItem } from './test/fakeServices'
import { renderApp } from './test/render'

it('pounds and ounces add up (16 oz in a pound), and never mix with grams', () => {
  expect(convertQuantity(8, 'oz', 'lb')).toBe(0.5)
  expect(addAmounts({ quantity: 1, unit: 'lb' }, { quantity: 8, unit: 'oz' })).toMatchObject({ quantity: 1.5, unit: 'lb' })
  expect(convertQuantity(1, 'lb', 'oz')).toBe(16)
  expect(convertQuantity(500, 'g', 'lb')).toBeNull()
})

// jsdom has no canvas: photo preparation is replaced by a stand-in that keeps the place.
vi.mock('./lib/photos', async (orig) => ({
  ...(await orig<typeof import('./lib/photos')>()),
  preparePhoto: async (_file: Blob, location: string) => ({ jpegBase64: 'AAAA', location }),
  // The minute-by-minute pacing has its own test (runLimited); screens here don't wait a minute.
  REQUESTS_PER_MINUTE: 1000,
}))

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
  URL.createObjectURL = vi.fn(() => 'blob:photo')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'p.jpg', { type: 'image/jpeg' })
const review = (p: Partial<ReviewItem>): ReviewItem => ({ ...proposedItem(p), key: 'k', include: true, answered: false, ...p })
const rchange = (p: Partial<ReviewChange>): ReviewChange => ({ ...proposedChange(p), key: 'k', include: true, ...p })

describe('proposal logic', () => {
  it('Freeze: units that differ, no amount read, a change of mind, a new name, both places in one scan', () => {
    const f1 = fakeItem({ id: 'f1', name: 'Bread', canonicalName: 'bread', location: 'fridge', quantity: 1, unit: 'loaf' })
    const grams = fakeItem({ id: 'z1', name: 'Bread', canonicalName: 'bread', location: 'freezer', quantity: 400, unit: 'g' })
    const z1 = { ...grams, quantity: 3, unit: 'loaf' }
    const seen = (p: Partial<ReviewItem> = {}) => review({ name: 'Bread', canonicalName: 'bread', location: 'fridge', matchId: 'f1', quantity: 2, unit: 'loaf', ...p })
    const change = (i: ReviewItem, patch: Partial<ReviewItem>, inv: InventoryItem[]) => changeReviewed(i, patch, inv, new Set())
    const freeze = (i: ReviewItem, inv: InventoryItem[]) => change(i, { location: 'freezer', freezing: true }, inv)
    const ops = (i: ReviewItem[], inv: InventoryItem[]) => planPhotos(i, inv).ops.map((op) => ({ ...op, source: undefined }))
    // Loaves don't add to grams: the fridge entry moves instead.
    expect(ops([freeze(seen(), [f1, grams])], [f1, grams])).toEqual([{ kind: 'update', id: 'f1', patch: { location: 'freezer', quantity: 2, unit: 'loaf' } }])
    // No amount read: the one in the fridge joins. The freezer is saved before the fridge entry goes.
    const frozen = freeze(seen({ quantity: null, unit: null }), [f1, z1])
    expect(ops([frozen], [f1, z1])).toEqual([
      { kind: 'update', id: 'z1', patch: { quantity: 4, unit: 'loaf' }, base: 3 },
      { kind: 'remove', id: 'f1' },
    ])
    // Back to the fridge: its own entry again, nothing removed.
    expect(ops([change(change(frozen, { location: 'fridge' }, [f1, z1]), { quantity: 2, unit: 'loaf' }, [f1, z1])], [f1, z1])).toEqual([{ kind: 'update', id: 'f1', patch: { quantity: 2, unit: 'loaf' } }])
    // Renamed after Freeze: another food, so the bread stays where it is.
    expect(ops([change(freeze(seen(), [f1, z1]), { name: 'Bagels', canonicalName: 'bagels' }, [f1, z1])], [f1, z1])).toMatchObject([{ kind: 'add', item: { name: 'Bagels', location: 'freezer', quantity: 2 } }])
    // Used up on another phone during the review: only the freezer is updated.
    expect(ops([freeze(seen(), [f1, z1])], [z1])).toEqual([{ kind: 'update', id: 'z1', patch: { quantity: 5, unit: 'loaf' }, base: 3 }])
    // Correcting the place with Edit is not freezing: the fridge entry stays.
    expect(ops([change(seen(), { location: 'freezer' }, [f1])], [f1])).toMatchObject([{ kind: 'add', item: { location: 'freezer' } }])
    // The freezer photo of the same scan shows 4: the 2 frozen come on top, whatever the order.
    const inFreezer = review({ key: 'z', name: 'Bread', canonicalName: 'bread', location: 'freezer', matchId: 'z1', quantity: 4, unit: 'loaf' })
    expect(ops([freeze(seen(), [f1, z1]), inFreezer], [f1, z1])).toEqual([
      { kind: 'update', id: 'z1', patch: { quantity: 4, unit: 'loaf' } },
      { kind: 'update', id: 'z1', patch: { quantity: 6, unit: 'loaf' }, base: 4 },
      { kind: 'remove', id: 'f1' },
    ])
    // The same with bread the app doesn't know yet: one new item, both entries saved by it.
    expect(planPhotos([freeze(seen({ matchId: null }), []), { ...inFreezer, matchId: null }], []).ops).toMatchObject([
      { kind: 'add', source: 'z', also: ['k'], item: { location: 'freezer', quantity: 6 } },
    ])
  })

  it('Freeze: the same food named a bit differently joins, another kind does not', () => {
    const z = (name: string, canonicalName: string) => fakeItem({ id: 'z', name, canonicalName, location: 'freezer', quantity: 1, unit: 'pcs' })
    const frozen = (name: string, canonicalName: string) => review({ name, canonicalName, location: 'freezer', freezing: true, matchId: null, quantity: 2, unit: 'pcs' })
    const kind = (name: string, simple: string, there: InventoryItem) => planPhotos([frozen(name, simple)], [there]).ops[0].kind
    expect(kind('Chicken breasts', 'chicken breast', z('Chicken breast, boneless', 'chicken breast'))).toBe('update')
    expect(kind('Rye bread', 'bread', z('White bread', 'bread'))).toBe('add')
    expect(kind('Leftovers: soup', 'leftovers', z('Leftovers', 'leftovers'))).toBe('add')
  })

  it('runs tasks a few at a time, all of them', async () => {
    let now = 0
    let most = 0
    const ran: number[] = []
    const tasks = Array.from({ length: 9 }, (_, i) => async () => {
      most = Math.max(most, ++now)
      await new Promise((r) => setTimeout(r, 0))
      ran.push(i)
      now--
    })
    await runLimited(tasks, 4)
    expect(ran.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(most).toBe(4)
  })

  it('paces the photos: no more than the set number start in any minute', async () => {
    let clock = 0
    const startedAt: number[] = []
    const waits: boolean[] = []
    const tasks = Array.from({ length: 20 }, () => async () => {
      startedAt.push(clock)
      clock += 2_000 // each photo takes 2 seconds
    })
    await runLimited(tasks, 4, {
      perMinute: 13,
      onWait: (w) => waits.push(w),
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
      },
    })
    expect(startedAt).toHaveLength(20)
    for (const t of startedAt) expect(startedAt.filter((s) => s > t - 60_000 && s <= t).length).toBeLessThanOrEqual(13)
    expect(startedAt[13]).toBeGreaterThanOrEqual(startedAt[0] + 60_000)
    expect(waits).toContain(true)
    expect(waits.at(-1)).toBe(false)
  })

  it('merges batches: the same product in the same place once (the surer one); other products stay', () => {
    const merged = mergeDetected([
      [proposedItem({ name: 'Milk 2%', canonicalName: 'milk', question: 'Milk?' })],
      [
        proposedItem({ name: 'milk 2%', canonicalName: 'milk' }),
        proposedItem({ name: 'Skim milk', canonicalName: 'milk' }),
        proposedItem({ name: 'Milk 2%', canonicalName: 'milk', location: 'freezer' }),
      ],
    ])
    expect(merged.map((m) => [m.name, m.location, m.question])).toEqual([
      ['milk 2%', 'fridge', null],
      ['Skim milk', 'fridge', null],
      ['Milk 2%', 'freezer', null],
    ])
  })

  it('the same jar in two photos of a place is one item, even named a bit differently', () => {
    const mayo = (photo: number, over: Partial<ProposedItem> = {}) => proposedItem({ name: 'Mayonnaise', canonicalName: 'mayonnaise', photo, ...over })
    // Photo 2 reads the brand and the size: that sighting is kept, once.
    const merged = mergeDetected([[mayo(0)], [mayo(1, { name: "Hellmann's Mayonnaise", quantity: 890, unit: 'ml' })]])
    expect(merged.map((m) => [m.name, m.quantity, m.photo])).toEqual([["Hellmann's Mayonnaise", 890, 1]])
    // An amount read in only one photo is kept whichever name wins.
    expect(mergeDetected([[mayo(0, { quantity: 1, unit: 'pcs' })], [mayo(1, { question: 'Mayo?' , name: 'Light mayonnaise' })]]).map((m) => [m.name, m.quantity])).toEqual([['Mayonnaise', 1]])
    // Not merged: two jars in one photo, another place, a different product, or food just bought.
    expect(mergeDetected([[mayo(0), mayo(0, { name: 'Mayonnaise light' })]])).toHaveLength(2)
    expect(mergeDetected([[mayo(0)], [mayo(1, { name: 'Mayonnaise light', location: 'pantry' })]])).toHaveLength(2)
    expect(mergeDetected([[proposedItem({ name: 'Skim milk', canonicalName: 'milk', photo: 0 })], [proposedItem({ name: 'Milk 2%', canonicalName: 'milk', photo: 1 })]])).toHaveLength(2)
    expect(mergeDetected([[mayo(0, { bought: true })], [mayo(1, { name: 'Mayonnaise light', bought: true })]])).toHaveLength(2)
  })

  it('photo items: a match updates the existing item without erasing an amount the AI did not read', () => {
    const ops = planPhotos([
      review({ key: 'a', name: 'Milk', matchId: 'm1', quantity: 1, unit: 'L' }),
      review({ key: 'b', name: 'Eggs', matchId: 'e1', quantity: null, unit: null, location: 'fridge' }),
      review({ key: 'c', name: 'Butter', canonicalName: 'butter', quantity: 1, unit: 'pcs', category: 'dairy' }),
      review({ key: 'd', name: 'Plate', include: false }),
    ], [fakeItem({ id: 'm1', name: 'Milk', quantity: 2, unit: 'L' }), fakeItem({ id: 'e1', name: 'Eggs', quantity: 12, unit: 'pcs' })]).ops
    expect(ops).toEqual([
      { kind: 'update', source: 'a', id: 'm1', patch: { quantity: 1, unit: 'L' } },
      // Nothing read about it, and its place is left alone: another phone may have moved it.
      { kind: 'update', source: 'b', id: 'e1', patch: {} },
      { kind: 'add', source: 'c', item: { name: 'Butter', canonicalName: 'butter', category: 'dairy', quantity: 1, unit: 'pcs', location: 'fridge' } },
    ])
  })

  it('food seen at home keeps the match over food just bought, in either order of the photos (review of 2026-12-30)', () => {
    const jug = proposedItem({ name: 'Milk', canonicalName: 'milk', quantity: 4, unit: 'L', bought: true, matchId: 'm1', photo: 0 })
    const carton = proposedItem({ name: 'Milk', canonicalName: 'milk', quantity: 1, unit: 'L', matchId: 'm1', photo: 1 })
    for (const order of [[[jug], [carton]], [[carton], [jug]]]) {
      const merged = mergeDetected(order)
      expect(merged.find((m) => !m.bought)?.matchId).toBe('m1')
      expect(merged.find((m) => m.bought)?.matchId).toBeNull()
    }
  })

  it('an amount read without its unit keeps the stored unit (review of 2026-12-30)', () => {
    const ops = planPhotos([review({ key: 'f', name: 'Flour', matchId: 'f1', quantity: 2, unit: null, location: 'pantry' })], [fakeItem({ id: 'f1', name: 'Flour', quantity: 1, unit: 'kg', location: 'pantry' })]).ops
    expect(ops).toEqual([{ kind: 'update', source: 'f', id: 'f1', patch: { quantity: 2, unit: 'kg' } }])
  })

  it('a different answer updates the item with that name, or adds a new one', () => {
    const inventory = [fakeItem({ id: 'milk', name: 'Milk' }), fakeItem({ id: 'cream', name: 'Cream', canonicalName: 'cream' }), fakeItem({ id: 'jam', name: 'Jam', location: 'pantry' })]
    expect(rematch({ location: 'fridge' }, 'cream', inventory)).toBe('cream')
    expect(rematch({ location: 'fridge' }, 'Jam', inventory)).toBeNull()
    expect(rematch({ location: 'fridge' }, 'Yogurt', inventory)).toBeNull()
  })

  it('typed changes: amounts add up in the stored unit; remove, move and update use the item', () => {
    const inventory = [
      fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }),
      fakeItem({ id: 'flour', name: 'Flour', quantity: 2, unit: 'kg' }),
      fakeItem({ id: 'peas', name: 'Peas' }),
      fakeItem({ id: 'jam', name: 'Jam', quantity: 2, unit: 'jars' }),
    ]
    const ops = planText(
      [
        rchange({ key: '1', action: 'add', itemId: 'milk', quantity: 2, unit: 'l' }),
        rchange({ key: '2', action: 'add', itemId: 'flour', quantity: 250, unit: 'g' }),
        rchange({ key: '3', action: 'add', itemId: 'peas', quantity: 500, unit: 'g' }),
        rchange({ key: '4', action: 'move', itemId: 'peas', location: 'freezer' }),
        rchange({ key: '5', action: 'update', itemId: 'milk', quantity: 0.5 }),
        rchange({ key: '6', action: 'remove', itemId: 'jam' }),
        rchange({ key: '7', action: 'add', name: 'Bread', canonicalName: 'bread', category: 'bakery', location: 'pantry' }),
        rchange({ key: '8', action: 'remove', unmatched: true, include: false }),
      ],
      inventory,
    ).ops
    expect(ops).toEqual([
      { kind: 'update', source: '1', id: 'milk', patch: { quantity: 3, unit: 'L' }, base: 1 },
      { kind: 'update', source: '2', id: 'flour', patch: { quantity: 2.25, unit: 'kg' }, base: 2 },
      { kind: 'update', source: '3', id: 'peas', patch: { quantity: 500, unit: 'g' }, base: null },
      { kind: 'update', source: '4', id: 'peas', patch: { location: 'freezer' } },
      { kind: 'update', source: '5', id: 'milk', patch: { quantity: 0.5 } },
      { kind: 'remove', source: '6', id: 'jam' },
      { kind: 'add', source: '7', item: { name: 'Bread', canonicalName: 'bread', category: 'bakery', quantity: null, unit: null, location: 'pantry' } },
    ])
  })

  it('typed changes: two additions to one item both count', () => {
    const inventory = [fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }), fakeItem({ id: 'eggs', name: 'Eggs' })]
    expect(
      planText(
        [
          rchange({ key: '1', action: 'add', itemId: 'milk', quantity: 2, unit: 'L' }),
          rchange({ key: '2', action: 'add', itemId: 'milk', quantity: 500, unit: 'mL' }),
          rchange({ key: '3', action: 'add', itemId: 'eggs', quantity: 6 }),
          rchange({ key: '4', action: 'add', itemId: 'eggs', quantity: 12 }),
        ],
        inventory,
      ).ops,
    ).toEqual([
      { kind: 'update', source: '1', id: 'milk', patch: { quantity: 3, unit: 'L' }, base: 1 },
      { kind: 'update', source: '2', id: 'milk', patch: { quantity: 3.5, unit: 'L' }, base: 3 },
      { kind: 'update', source: '3', id: 'eggs', patch: { quantity: 6, unit: null }, base: null },
      { kind: 'update', source: '4', id: 'eggs', patch: { quantity: 18, unit: null }, base: 6 },
    ])
  })

  it('typed changes that cannot be saved are named with a reason, never saved, and never erase an amount', () => {
    const inventory = [fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }), fakeItem({ id: 'chips', name: 'Chips', quantity: 1, unit: 'bag' })]
    const { ops, problems } = planText(
      [
        rchange({ key: 'cans', action: 'add', itemId: 'chips', quantity: 2, unit: 'cans' }),
        rchange({ key: 'some', action: 'add', itemId: 'milk', quantity: null }),
        rchange({ key: 'where', action: 'move', itemId: 'milk', location: null }),
        rchange({ key: 'left', action: 'update', itemId: 'milk', quantity: null }),
        rchange({ key: 'done', action: 'remove', itemId: 'chips' }),
        rchange({ key: 'after', action: 'update', itemId: 'chips', quantity: 1 }),
        rchange({ key: 'off', action: 'update', itemId: 'milk', quantity: null, include: false }),
      ],
      inventory,
    )
    expect(Object.fromEntries(problems)).toEqual({ cans: 'units', some: 'noAmount', where: 'noPlace', left: 'noAmount', after: 'gone' })
    expect(ops).toEqual([{ kind: 'remove', source: 'done', id: 'chips' }])
  })

  it('receipt in parts: a line in two photos where they overlap counts once; groceries bags still add up', () => {
    const milk = (photo: number, quantity = 4) => proposedItem({ name: 'Milk 2%', quantity, unit: 'L', bought: true, photo, price: { amount: 6.49, per: 'item' } })
    expect(mergeDetected([[milk(0)], [milk(1)]], new Set([0, 1])).map((i) => i.quantity)).toEqual([4])
    // A different amount is another purchase; groceries photos (not receipts) are two bags.
    expect(mergeDetected([[milk(0)], [milk(1, 2)]], new Set([0, 1])).map((i) => i.quantity)).toEqual([6])
    expect(mergeDetected([[milk(0)], [milk(1)]]).map((i) => i.quantity)).toEqual([8])
  })

  it('lines added together at different prices keep none; the same price stays', () => {
    const milk = (quantity: number, amount?: number, per: 'item' | 'kg' = 'item') =>
      proposedItem({ name: 'Milk 2%', quantity, unit: 'L', bought: true, ...(amount ? { price: { amount, per } } : {}) })
    const price = (...lines: ReturnType<typeof milk>[]) => mergeDetected([lines]).map((i) => [i.quantity, i.price?.amount ?? null])
    expect(price(milk(1, 2.49), milk(4, 7.29))).toEqual([[5, null]])
    expect(price(milk(1, 2.49), milk(1, 2.49, 'kg'))).toEqual([[2, null]])
    // Once dropped, a later line doesn't bring one back.
    expect(price(milk(1, 2.49), milk(1, 2.99), milk(2, 5.49))).toEqual([[4, null]])
    expect(price(milk(1, 2.49), milk(4))).toEqual([[5, null]])
    expect(price(milk(4), milk(1, 2.49))).toEqual([[5, null]])
    expect(price(milk(4, 7.29), milk(4, 7.29))).toEqual([[8, 7.29]])
    expect(price(milk(4, 7.29), milk(4))).toEqual([[8, 7.29]])
    expect(price(milk(4), milk(4, 7.29), milk(4, 7.29))).toEqual([[12, 7.29]])
    // A count is not a size: two cans and one can cost the same each.
    const cans = (quantity: number, amount?: number) => proposedItem({ name: 'Beans', quantity, unit: 'can', bought: true, ...(amount ? { price: { amount, per: 'item' as const } } : {}) })
    expect(price(cans(2, 1.29), cans(1))).toEqual([[3, 1.29]])
  })

  it('photo items: one inventory item is updated once at most', () => {
    const merged = mergeDetected([
      [proposedItem({ name: 'Milk 2%', canonicalName: 'milk', matchId: 'milk' })],
      [proposedItem({ name: 'Skim milk', canonicalName: 'milk', matchId: 'milk' })],
    ])
    expect(merged.map((i) => i.matchId)).toEqual(['milk', null])

    const items = [review({ key: 'a', matchId: 'milk' }), review({ key: 'b', name: 'Skim milk', matchId: 'milk' })]
    expect(planPhotos(items, [fakeItem({ id: 'milk', name: 'Milk' })]).ops.map((o) => o.kind)).toEqual(['update', 'add'])
    // An item deleted meanwhile (on another phone) is added again rather than lost.
    expect(planPhotos([review({ key: 'a', matchId: 'gone' })], []).ops.map((o) => o.kind)).toEqual(['add'])
  })

  it('groceries: bought food adds to what is there, in the stored unit, or is saved apart when units differ', () => {
    const inventory = [
      fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }),
      fakeItem({ id: 'rice', name: 'Rice', quantity: 500, unit: 'g', location: 'pantry' }),
      fakeItem({ id: 'eggs', name: 'Eggs', quantity: 12, unit: 'pcs' }),
      fakeItem({ id: 'jam', name: 'Jam', quantity: null, unit: null, location: 'pantry' }),
      fakeItem({ id: 'ham', name: 'Ham', quantity: 300, unit: 'g' }),
    ]
    const ops = planPhotos(
      [
        review({ key: 'a', name: 'Milk', matchId: 'milk', quantity: 2, unit: 'L', bought: true }),
        review({ key: 'b', name: 'Rice', matchId: 'rice', quantity: 2, unit: 'kg', location: 'pantry', bought: true }),
        review({ key: 'c', name: 'Eggs', matchId: 'eggs', quantity: 2, unit: 'kg', bought: true }),
        review({ key: 'd', name: 'Jam', matchId: 'jam', quantity: 1, unit: 'pcs', location: 'pantry', bought: true }),
        review({ key: 'e', name: 'Ham', matchId: 'ham', quantity: null, unit: null, bought: true }),
      ],
      inventory,
    ).ops
    expect(ops).toEqual([
      { kind: 'update', source: 'a', id: 'milk', patch: { quantity: 3, unit: 'L' }, base: 1 },
      { kind: 'update', source: 'b', id: 'rice', patch: { quantity: 2500, unit: 'g' }, base: 500 },
      { kind: 'add', source: 'c', item: expect.objectContaining({ name: 'Eggs', quantity: 2, unit: 'kg' }) },
      { kind: 'update', source: 'd', id: 'jam', patch: { quantity: 1, unit: 'pcs' }, base: null },
      { kind: 'update', source: 'e', id: 'ham', patch: { quantity: 300, unit: 'g' }, base: 300 },
    ])
    expect(rematch({ location: 'fridge' }, 'Milk', [fakeItem({ id: 'milk', name: 'Milk' })], new Set(['milk']))).toBeNull()
  })
})

describe('new food on an item past its date (2026-12-22)', () => {
  const old = () => fakeItem({ id: 'milk', name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 1, unit: 'L', expiresOn: '2020-01-05', expiryEstimated: true, openedOn: '2020-01-01' })
  const fresh = { openedOn: null, expiryEstimated: true, expiresOn: expect.stringMatching(/^20[2-9]\d-/) }

  it('bought food replaces it with a new date when the old one is gone, else adds to it', () => {
    const bought = review({ key: 'a', name: 'Milk 2%', matchId: 'milk', quantity: 2, unit: 'L', bought: true })
    expect(planPhotos([bought], [old()]).ops).toEqual([{ kind: 'update', source: 'a', id: 'milk', patch: { quantity: 3, unit: 'L' }, base: 1 }])
    const [op] = planPhotos([{ ...bought, replaces: 'milk' }], [old()]).ops
    expect(op).toEqual({ kind: 'update', source: 'a', id: 'milk', patch: { quantity: 2, unit: 'L', ...fresh } })
    expect((op as { patch: { expiresOn: string } }).patch.expiresOn > '2026').toBe(true)
    // Matched to another item since: the answer was about the old one.
    expect(planPhotos([{ ...bought, replaces: 'other' }], [old()]).ops).toEqual([{ kind: 'update', source: 'a', id: 'milk', patch: { quantity: 3, unit: 'L' }, base: 1 }])
  })

  it('a typed purchase too, even in another unit or without an amount', () => {
    const c = { ...proposedChange({ action: 'add', name: 'milk', itemId: 'milk', quantity: 2, unit: 'cartons' }), key: 'a', include: true }
    expect(planText([c], [old()]).problems.get('a')).toBe('units')
    expect(planText([{ ...c, replaces: 'milk' }], [old()])).toEqual({ ops: [{ kind: 'update', source: 'a', id: 'milk', patch: { quantity: 2, unit: 'cartons', ...fresh } }], problems: new Map() })
  })

  it('the review says the old one is past its date, and one tap replaces it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [old()] })
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'milk', itemId: 'milk', quantity: 2, unit: 'L' })]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'We bought 2 L of milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('What you have is past its date (Jan 5).')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'The old one is gone' }))
    expect(screen.getByText('Replaces the old Milk 2%, with a new date.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ quantity: 2, unit: 'L', openedOn: null, expiryEstimated: true }))
    expect(fake.state.items[0].expiresOn! > '2026').toBe(true)
  })
})

describe('groceries: amounts and matches', () => {
  it('a count never adds to a weight or a volume; counts and units of the same kind do', () => {
    expect(addAmounts({ quantity: 600, unit: 'g' }, { quantity: 2, unit: null })).toBeNull()
    expect(addAmounts({ quantity: 2, unit: null }, { quantity: 1, unit: 'L' })).toBeNull()
    expect(addAmounts({ quantity: 6, unit: null }, { quantity: 6, unit: 'pcs' })).toEqual({ quantity: 12, unit: 'pcs' })
    expect(addAmounts({ quantity: 1, unit: 'L' }, { quantity: 500, unit: 'ml' })).toEqual({ quantity: 1.5, unit: 'L' })
  })

  it('the same food in two groceries photos adds up, and stays apart from food seen in a place', () => {
    const merged = mergeDetected([
      [proposedItem({ name: 'Milk 2%', quantity: 2, unit: 'L', bought: true, matchId: 'm1' })],
      [proposedItem({ name: 'Milk 2%', quantity: 2, unit: 'L', bought: true })],
      [proposedItem({ name: 'Milk 2%', quantity: 1, unit: 'L' })],
      [proposedItem({ name: 'Eggs', quantity: 12, unit: 'pcs', bought: true }), proposedItem({ name: 'Eggs', quantity: 1, unit: 'kg', bought: true })],
    ])
    expect(merged.map((i) => [i.name, i.quantity, i.unit, !!i.bought, i.matchId])).toEqual([
      ['Milk 2%', 4, 'L', true, 'm1'],
      ['Milk 2%', 1, 'L', false, null],
      ['Eggs', 12, 'pcs', true, null],
      ['Eggs', 1, 'kg', true, null],
    ])
  })

  it('an amount added up with an estimated one stays estimated, whichever came first', () => {
    const flour = (photo: number, amountRead: boolean) =>
      proposedItem({ name: 'Flour', quantity: 2.5, unit: 'kg', brand: 'Five Roses', bought: true, photo, amountRead })
    const marks = (...reads: boolean[]) => mergeDetected(reads.map((r, i) => [flour(i, r)])).map((i) => [i.quantity, i.amountRead])
    expect(marks(true, false)).toEqual([[5, false]])
    expect(marks(false, true)).toEqual([[5, false]])
    expect(marks(false, true, true)).toEqual([[7.5, false]])
    expect(marks(true, true)).toEqual([[5, true]]) // read on both packages
  })

  it('an amount taken from another photo of the same food comes with its "estimated" mark', () => {
    const seen = (photo: number, p: Parameters<typeof proposedItem>[0]) =>
      proposedItem({ name: 'Flour', canonicalName: 'flour', brand: 'Five Roses', location: 'pantry', photo, ...p })
    for (const amountRead of [false, true]) {
      const amount = seen(0, { quantity: 5, unit: 'kg', amountRead })
      const none = seen(1, { name: 'Five Roses flour', quantity: null, unit: null, amountRead: amountRead ? false : undefined })
      for (const batches of [[[amount], [none]], [[none], [amount]]]) {
        expect(mergeDetected(batches)).toEqual([expect.objectContaining({ name: 'Five Roses flour', quantity: 5, unit: 'kg', amountRead })])
      }
    }
  })

  it('two readings of one bought food: never one sure row when one is to check, whichever came first', () => {
    const sure = proposedItem({ name: 'Sausages', quantity: 1, unit: 'pack', bought: true, confidence: 0.95 })
    const unsure = { ...sure, photo: 1, confidence: 0.4, question: 'Sausages?', choices: ['Sausages', 'Hot dogs'] }
    // Two rows: skipping the unsure one keeps the sure one.
    for (const batches of [[[sure], [unsure]], [[unsure], [sure]]]) {
      expect(mergeDetected(batches).map((i) => [i.quantity, i.question]).sort()).toEqual([[1, null], [1, 'Sausages?']])
    }
    // The sure ones meet, whatever comes first, and have the inventory item.
    const old = { matchId: 'old' }
    expect(mergeDetected([[{ ...unsure, ...old }], [{ ...sure, ...old, photo: 2 }], [{ ...sure, ...old, photo: 3 }]]).map((i) => [i.quantity, i.matchId])).toEqual([[1, null], [2, 'old']])
    expect(mergeDetected([[sure], [{ ...sure, photo: 1, confidence: 0.6 }]]).map((i) => i.confidence)).toEqual([0.95, 0.6])
    // Both to check: one row, as sure as the less sure one.
    expect(mergeDetected([[unsure], [{ ...unsure, photo: 2, confidence: 0.3 }]])).toEqual([expect.objectContaining({ quantity: 2, confidence: 0.3, question: 'Sausages?' })])
    expect(mergeDetected([[sure], [{ ...sure, photo: 1, confidence: 0.85 }]])).toEqual([expect.objectContaining({ quantity: 2, confidence: 0.85 })])
    // The question, its choices and the picture of the doubtful one stay, whichever came first.
    const box = [1, 2, 3, 4] as const
    const asked = { ...unsure, box: [...box] as [number, number, number, number] }
    const dim = { ...sure, confidence: 0.5 }
    for (const batches of [[[dim], [asked]], [[asked], [dim]]]) {
      expect(mergeDetected(batches)).toEqual([expect.objectContaining({ quantity: 2, question: 'Sausages?', choices: ['Sausages', 'Hot dogs'], photo: 1, box: [...box] })])
    }
  })

  it('a name typed letter by letter past the name of a food kept elsewhere leaves the row where it was', () => {
    const inventory = [fakeItem({ id: 'ch', name: 'Poulet', location: 'freezer' }), fakeItem({ id: 'rice', name: 'Riz', location: 'pantry' })]
    const typed = (row: ReviewItem, name: string) => [...name].reduce((r, _, n) => changeReviewed(r, { name: name.slice(0, n + 1) }, inventory, new Set()), row)
    const row: ReviewItem = { ...proposedItem({ name: 'Viande', location: 'fridge', bought: true }), key: 'a', include: true, answered: true }
    expect(typed(row, 'Poulet')).toMatchObject({ matchId: 'ch', location: 'freezer' })
    expect(typed(row, 'Poulet rôti')).toMatchObject({ matchId: null, location: 'fridge' })
    expect(typed(typed(row, 'Poulet'), 'Riz au lait')).toMatchObject({ matchId: null, location: 'fridge' })
    // A place picked by hand is the one it goes back to.
    const picked = changeReviewed(typed(row, 'Poulet'), { location: 'pantry' }, inventory, new Set())
    expect(typed(picked, 'Poulet rôti')).toMatchObject({ matchId: null, location: 'pantry' })
    expect(typed(picked, 'Poulet')).toMatchObject({ matchId: null, location: 'pantry' })
  })

  it('renamed bought food tops up the same food in another place when that place has none', () => {
    const inventory = [fakeItem({ id: 'rice', name: 'Rice', location: 'pantry' }), fakeItem({ id: 'ch1', name: 'Chicken', location: 'fridge' }), fakeItem({ id: 'ch2', name: 'Chicken', location: 'freezer' })]
    expect(rematchBought({ location: 'fridge' }, 'Rice', inventory)).toEqual({ matchId: 'rice', location: 'pantry' })
    expect(rematchBought({ location: 'fridge' }, 'Chicken', inventory)).toEqual({ matchId: 'ch1', location: 'fridge' })
    expect(rematchBought({ location: 'pantry' }, 'Chicken', inventory)).toEqual({ matchId: null, location: 'pantry' })
  })
})

describe('scan: photo, analysis, review', () => {
  it('the empty inventory points to Scan and Tell the app', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory')
    expect(await screen.findByRole('link', { name: 'Scan a photo' })).toHaveAttribute('href', '/scan')
    expect(screen.getByRole('link', { name: 'Tell the app' })).toHaveAttribute('href', '/inventory/update')
  })

  it('sends photos tagged with their place, asks about unsure items, and saves only after confirming', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm1', name: 'Milk 2%', quantity: 0.5, unit: 'L' }] })
    fake.state.aiItems = [
      [
        proposedItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', matchId: 'm1' }),
        proposedItem({ name: 'Container', canonicalName: 'leftovers', confidence: 0.4, question: 'What is in the blue container?', choices: ['Soup', 'Chili'], couldFreeze: true }),
      ],
      // One photo per request: each answer counts its photos from 0.
      [proposedItem({ name: 'Peas', canonicalName: 'pea', location: 'freezer', category: 'frozen', photo: 0 })],
    ]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    fireEvent.change(screen.getByTestId('gallery-input'), { target: { files: [photo()] } })
    expect(within(screen.getByRole('list', { name: 'Photos to analyze' })).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual([
      'Photo 1, Fridge',
      'Photo 2, Freezer',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 2 photos' }))

    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    expect(fake.state.aiPhotoCalls).toEqual([[{ jpegBase64: 'AAAA', location: 'fridge' }], [{ jpegBase64: 'AAAA', location: 'freezer' }]])
    expect(screen.getByText('Already in inventory: Milk 2% (Fridge · 0.5 L). Saving updates it.')).toBeInTheDocument()

    const confirm = screen.getByRole('button', { name: 'Confirm 3 items' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('Check 1 item first.')).toBeInTheDocument()

    const question = screen.getByRole('group', { name: 'What is in the blue container?' })
    // The photo it is about, which opens full screen.
    expect(within(question).getByRole('button', { name: 'Enlarge the photo of Container' })).toBeInTheDocument()
    fireEvent.click(within(question).getByRole('button', { name: 'Chili' }))
    fireEvent.click(screen.getByRole('button', { name: /^Freeze instead: / }))
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.canonicalName, i.location, i.quantity])).toEqual([
      ['Milk 2%', null, 'fridge', 2],
      ['Peas', 'pea', 'freezer', null],
      // The answer replaces the AI's simple name, so later changes match "chili". Frozen: saved last.
      ['Chili', 'chili', 'freezer', null],
    ])
  })

  it('a photo taken with the wrong place picked can be moved to the right one before Analyze', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Peas', canonicalName: 'pea', location: 'freezer', category: 'frozen' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    const place = screen.getByRole('combobox', { name: 'Where photo 1 is from' })
    expect(place).toHaveValue('fridge')
    fireEvent.change(place, { target: { value: 'freezer' } })
    expect(screen.getByRole('img', { name: 'Photo 1, Freezer' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    expect(fake.state.aiPhotoCalls).toEqual([[{ jpegBase64: 'AAAA', location: 'freezer' }]])
  })

  it('shows how sure the AI is; under 80% must be checked: It’s right, Fix it or It’s not there', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [
      [
        proposedItem({ name: 'Milk', canonicalName: 'milk', confidence: 0.95 }),
        proposedItem({ name: 'Sausages', canonicalName: 'sausage', quantity: 6, unit: 'pcs', confidence: 0.7 }),
        proposedItem({ name: 'Butter', canonicalName: 'butter', confidence: 0.75 }),
      ],
    ]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    expect(await screen.findByText('AI 95% sure')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Check Milk' })).not.toBeInTheDocument()
    expect(screen.getByText('Check 2 items first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Confirm/ })).toBeDisabled()

    const sausages = screen.getByRole('group', { name: 'Check Sausages' })
    expect(within(sausages).getByText(/only 70% sure/)).toBeInTheDocument()
    fireEvent.click(within(sausages).getByRole('button', { name: 'It’s not there' }))
    expect(screen.getByRole('checkbox', { name: 'Sausages' })).not.toBeChecked()
    fireEvent.click(within(screen.getByRole('group', { name: 'Check Butter' })).getByRole('button', { name: 'It’s right' }))
    expect(screen.queryByRole('group', { name: 'Check Butter' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 items' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.name).sort()).toEqual(['Butter', 'Milk']))
  })

  it('“Next to check” is shown only while the row it goes to is out of view', async () => {
    const watched: { target: Element; see: (visible: boolean) => void }[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private cb: IntersectionObserverCallback
        constructor(cb: IntersectionObserverCallback) {
          this.cb = cb
        }
        observe(target: Element) {
          watched.push({ target, see: (isIntersecting) => this.cb([{ target, isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver) })
        }
        disconnect() {}
      },
    )
    try {
      const fake = createFakeServices({ signedIn: true, household: true })
      const ask = (name: string) => proposedItem({ name, canonicalName: 'leftovers', confidence: 0.4, question: `What is in the ${name}?`, choices: ['Soup'] })
      fake.state.aiItems = [[ask('box'), ask('jar')]]
      renderApp(fake.services, '/scan')
      fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
      fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
      const bar = (await screen.findByRole('button', { name: 'Next to check (2 left)' })).parentElement!
      const row = (name: string) => screen.getByRole('checkbox', { name }).closest('li')
      expect(watched.at(-1)!.target).toBe(row('box'))
      // Not before it is known where the row is: no flash over a question in view.
      expect(bar).toHaveClass('invisible')
      act(() => watched.at(-1)!.see(false))
      expect(bar).not.toHaveClass('invisible')
      act(() => watched.at(-1)!.see(true))
      expect(bar).toHaveClass('invisible')
      // Answered: the next open row is the one watched.
      fireEvent.click(within(screen.getByRole('group', { name: 'What is in the box?' })).getByRole('button', { name: 'Soup' }))
      expect(watched.at(-1)!.target).toBe(row('jar'))
      act(() => watched.at(-1)!.see(false))
      expect(bar).not.toHaveClass('invisible')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('the same jar in two photos counts as sure as its surer sighting', () => {
    const one = proposedItem({ name: 'Mayo', canonicalName: 'mayonnaise', confidence: 0.7, photo: 0 })
    const two = proposedItem({ name: 'Mayo', canonicalName: 'mayonnaise', confidence: 0.9, photo: 1 })
    expect(mergeDetected([[one], [two]])).toEqual([expect.objectContaining({ confidence: 0.9 })])
  })

  it('"Not food" leaves the item out and unblocks Confirm; "Something else" takes a typed name', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const ask = (name: string, question: string) =>
      proposedItem({ name, canonicalName: 'leftovers', confidence: 0.4, question, choices: ['Soup', 'Chili'] })
    fake.state.aiItems = [[ask('Box', 'What is in the box?'), ask('Jar', 'What is in the jar?')]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    expect(await screen.findByText('Check 2 items first.')).toBeInTheDocument()

    // Next question goes to the first one still open, ready to answer.
    fireEvent.click(screen.getByRole('button', { name: 'Next to check (2 left)' }))
    const box = screen.getByRole('group', { name: 'What is in the box?' })
    expect(within(box).getByRole('button', { name: 'Soup' })).toHaveFocus()
    fireEvent.click(within(box).getByRole('button', { name: 'Not food, skip it' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next to check (1 left)' }))
    expect(within(screen.getByRole('group', { name: 'What is in the jar?' })).getByRole('button', { name: 'Soup' })).toHaveFocus()
    expect(screen.getByRole('checkbox', { name: 'Box' })).not.toBeChecked()

    const jar = screen.getByRole('group', { name: 'What is in the jar?' })
    fireEvent.click(within(jar).getByRole('button', { name: 'Something else' }))
    // The name is ready to be typed over: focused, all of it selected.
    const name = screen.getByLabelText('Name') as HTMLInputElement
    expect(name).toHaveFocus()
    expect([name.selectionStart, name.selectionEnd]).toEqual([0, 'Jar'.length])
    // The photo stays in view (once) while the name is erased and typed, until Done.
    const photos = () => screen.queryAllByRole('button', { name: /^Enlarge the photo of/ })
    expect(photos()).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '' } })
    expect(photos()).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Confirm 1 item' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Pes' } })
    expect(photos()).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Pesto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done editing Pesto', expanded: true }))
    expect(photos()).toHaveLength(0)
    expect(screen.queryByText(/Answer \d questions? first/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.name)).toEqual(['Pesto']))
    expect(fake.state.items[0].canonicalName).toBe('pesto')
  })

  it('an item can be edited or left out before saving', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Yogourt', canonicalName: 'yogurt' }), proposedItem({ name: 'Plate', canonicalName: 'plate' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })

    fireEvent.click(screen.getByRole('checkbox', { name: 'Plate' }))
    // Left out: struck through in a readable color (not faded below the contrast minimum).
    expect(within(screen.getByRole('list', { name: 'Detected items' })).getByText('Plate')).toHaveClass('line-through', 'text-muted')
    fireEvent.click(screen.getByRole('button', { name: 'Edit Yogourt' }))
    expect(screen.getByLabelText('Name')).toHaveFocus()
    expect((screen.getByLabelText('Name') as HTMLInputElement).selectionEnd).toBe('Yogourt'.length)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Greek yogurt' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '0,75' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'kg' } })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))

    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items).toMatchObject([{ name: 'Greek yogurt', quantity: 0.75, unit: 'kg' }])
  })

  it('a name typed over the AI’s gets the rename check: its category and amount suggestion can be used', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Apples', canonicalName: 'apple', category: 'fruit', quantity: 1, unit: 'kg' })]]
    fake.state.aiCheck = { category: 'eggs', quantity: 12, unit: 'pcs', why: 'Eggs are counted one by one.' }
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Apples' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Eggs' } })
    fireEvent.blur(screen.getByLabelText('Name'))
    expect(await screen.findByText('For “Eggs”, the AI suggests')).toBeInTheDocument()
    expect(fake.state.aiCheckCalls).toEqual([{ name: 'Eggs', previousName: 'Apples', category: 'fruit', quantity: 1, unit: 'kg', location: 'fridge' }])
    fireEvent.click(screen.getByRole('button', { name: 'Use the suggestion' }))
    expect(screen.getByLabelText('Category')).toHaveValue('eggs')
    expect(screen.getByLabelText('Quantity')).toHaveValue('12')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items).toMatchObject([{ name: 'Eggs', category: 'eggs', quantity: 12, unit: 'pcs' }])
  })

  it('Freeze: joins the same food in the freezer, else the fridge entry moves; never listed twice (2026-12-22)', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'f1', name: 'Bread', quantity: 1, unit: 'loaf', location: 'fridge' },
        { id: 'z1', name: 'Bread', quantity: 2, unit: 'loaf', location: 'freezer' },
        { id: 's1', name: 'Soup', quantity: 1, unit: 'L', location: 'fridge' },
        { id: 'z2', name: 'Peas', quantity: 1, unit: 'kg', location: 'freezer' },
      ],
    })
    fake.state.aiItems = [
      [
        proposedItem({ name: 'Bread', canonicalName: 'bread', matchId: 'f1', quantity: 3, unit: 'loaf', couldFreeze: true }),
        proposedItem({ name: 'Soup', canonicalName: 'soup', matchId: 's1', quantity: 2, unit: 'L', couldFreeze: true }),
        proposedItem({ name: 'Peas', canonicalName: 'pea', quantity: 500, unit: 'g', couldFreeze: true }),
        proposedItem({ name: 'Ham', canonicalName: 'ham', quantity: 300, unit: 'g', couldFreeze: true }),
      ],
    ]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    for (const b of screen.getAllByRole('button', { name: /^Freeze instead: / })) fireEvent.click(b)
    expect(screen.getByText('Adds to Bread (Freezer · 2 loaves): 5 loaves after saving.')).toBeInTheDocument()
    expect(screen.getByText('Soup (2 L) moves from the fridge to the freezer.')).toBeInTheDocument()
    expect(screen.getByText('Adds to Peas (Freezer · 1 kg): 1.5 kg after saving.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 4 items' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.id === 's1', i.name, i.location, i.quantity]).sort()).toEqual([
      [false, 'Bread', 'freezer', 5],
      [false, 'Ham', 'freezer', 300],
      [false, 'Peas', 'freezer', 1.5],
      [true, 'Soup', 'freezer', 2],
    ])
  })

  it('Freeze stopped between the freezer and the fridge: trying again only removes the fridge entry', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'f1', name: 'Bread', quantity: 1, unit: 'loaf', location: 'fridge' },
        { id: 'z1', name: 'Bread', quantity: 2, unit: 'loaf', location: 'freezer' },
      ],
    })
    fake.state.aiItems = [[proposedItem({ name: 'Bread', canonicalName: 'bread', matchId: 'f1', quantity: 1, unit: 'loaf', couldFreeze: true })]]
    const remove = vi.spyOn(fake.services.inventory, 'remove').mockRejectedValueOnce(new ServiceError('network'))
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Freeze instead: Bread' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(fake.state.items.map((i) => [i.location, i.quantity])).toEqual([['fridge', 1], ['freezer', 3]])
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(fake.state.items.map((i) => [i.location, i.quantity])).toEqual([['freezer', 3]]))
    expect(remove).toHaveBeenCalledTimes(2)
  })

  it('a different answer never overwrites the item the AI matched', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm1', name: 'Milk', quantity: 2, unit: 'L' }] })
    fake.state.aiItems = [
      [proposedItem({ name: 'Milk', canonicalName: 'milk', matchId: 'm1', quantity: 1, unit: 'L', confidence: 0.4, question: 'Is this milk?', choices: ['Milk', 'Cream'] })],
    ]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    fireEvent.click(within(await screen.findByRole('group', { name: 'Is this milk?' })).getByRole('button', { name: 'Cream' }))
    expect(screen.queryByText(/Already in inventory/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.quantity])).toEqual([
      ['Milk', 2],
      ['Cream', 1],
    ])
  })

  it('keeps what was read when one request of a scan fails', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' })], new ServiceError('ai_busy')]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 6 }, photo) } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 6 photos' }))
    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('1 photo could not be read.')
    expect(screen.getByRole('checkbox', { name: 'Eggs' })).toBeChecked()
  })

  it('a save that stops partway is not saved twice on retry', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' }), proposedItem({ name: 'Butter', canonicalName: 'butter' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fake.state.writesBeforeFailure = 1
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 items' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Eggs' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => i.name)).toEqual(['Eggs', 'Butter'])
  })

  it('food seen again with nothing new to say: confirming writes nothing', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'eggs', name: 'Eggs', canonicalName: 'egg', quantity: 6 }] })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg', quantity: null, unit: null, matchId: 'eggs' })]]
    const update = vi.spyOn(fake.services.inventory, 'update')
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(update).not.toHaveBeenCalled()
  })

  it('two entries saved as one item, then the save stops: neither is saved again', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[
      proposedItem({ name: 'Bread', canonicalName: 'bread', location: 'fridge', quantity: 1, unit: 'loaf', couldFreeze: true }),
      proposedItem({ name: 'Bread', canonicalName: 'bread', location: 'freezer', quantity: 2, unit: 'loaf' }),
      proposedItem({ name: 'Butter', canonicalName: 'butter' }),
    ]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(screen.getByRole('button', { name: 'Freeze instead: Bread' }))
    fake.state.writesBeforeFailure = 1
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 items' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.quantity])).toEqual([['Bread', 3], ['Butter', null]])
  })

  it('leaving an unfinished review and coming back shows it again, with what was fixed', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' }), proposedItem({ name: 'Butter', canonicalName: 'butter' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Eggs' }))
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Home' }))
    fireEvent.click(await screen.findByRole('link', { name: /^Inventory/ }))
    fireEvent.click((await screen.findAllByRole('link', { name: /Scan/ }))[0])
    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Eggs' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => i.name)).toEqual(['Butter'])
    expect(fake.state.aiPhotoCalls).toHaveLength(1)
  })

  it('a groceries save that stops partway still ticks the list for what was saved', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const line = (id: string, name: string) => ({ id, name, quantity: null, recipeTitle: null, checked: false, createdAt: `2026-12-18T00:00:0${id}Z` })
    fake.state.shoppingItems = [line('1', 'Eggs'), line('2', 'Butter')]
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg', bought: true }), proposedItem({ name: 'Butter', canonicalName: 'butter', bought: true })]]
    renderApp(fake.services, '/scan?in=groceries')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fake.state.writesBeforeFailure = 1
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 items' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.checked)).toEqual([true, false]))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.checked)).toEqual([true, true]))
    // Both lines are named, the one ticked before the failure too.
    expect(await screen.findByText('Ticked off on the shopping list (2): Eggs, Butter.')).toBeInTheDocument()
  })

  it('a photo can be removed before sending; at most 20 per scan; Retake starts over and frees the photos', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' })]]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 25 }, photo) } })
    const photos = screen.getByRole('list', { name: 'Photos to analyze' })
    expect(within(photos).getAllByRole('listitem')).toHaveLength(20)
    expect(screen.getByRole('button', { name: 'Choose photos' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo 3' }))
    expect(within(photos).getAllByRole('listitem')).toHaveLength(19)
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Choose photos' })).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: 'Analyze 19 photos' }))
    expect(await screen.findByRole('heading', { name: 'Detected items' }, { timeout: 5000 })).toBeInTheDocument()
    // What was found is only thrown away once confirmed.
    fireEvent.click(screen.getByRole('button', { name: 'Retake photos' }))
    expect(screen.getByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, start over' }))
    expect(await screen.findByRole('button', { name: 'Choose photos' })).toBeEnabled()
    expect(screen.queryByRole('list', { name: 'Photos to analyze' })).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(20)
  })

  it('sends each photo on its own, at most 4 requests at a time', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 6 }, photo) } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 6 photos' }))
    await screen.findByText(/No food was found/)
    expect(fake.state.aiPhotoCalls.map((c) => c.length)).toEqual([1, 1, 1, 1, 1, 1])
    expect(fake.state.aiPhotoMostAtOnce).toBeGreaterThan(1)
    expect(fake.state.aiPhotoMostAtOnce).toBeLessThanOrEqual(4)
  })

  it('stops sending photos once the household limit is reached, and says so', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    const limit = new ServiceError('household_limit')
    fake.state.aiItems = [[proposedItem({ name: 'Eggs', canonicalName: 'egg' })], limit, limit, limit]
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('gallery-input'), { target: { files: Array.from({ length: 8 }, photo) } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 8 photos' }))
    expect(await screen.findByRole('heading', { name: 'Detected items' })).toBeInTheDocument()
    // Photos not yet sent when the limit was reached are never sent.
    expect(fake.state.aiPhotoCalls.length).toBeLessThan(8)
    expect(screen.getByRole('alert')).toHaveTextContent(/[4-7] photos could not be read\./)
    expect(screen.getByRole('checkbox', { name: 'Eggs' })).toBeChecked()
  })

  it('explains AI limits and offers manual entry', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiError = new ServiceError('household_limit')
    renderApp(fake.services, '/scan')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your household has used today’s AI requests.')
    expect(within(alert).getByRole('link', { name: 'Add an item by hand instead' })).toHaveAttribute('href', '/inventory/new')
  })

  it('tells users photos are not kept, in French too', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/scan')
    expect(await screen.findByText(/elle n’est jamais enregistrée/)).toBeInTheDocument()
  })

  it('gives tips for photos the AI reads well, in both languages, also once photos are added', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/scan')
    const tips = await screen.findByRole('region', { name: 'Tips for good photos' })
    expect(within(tips).getAllByRole('listitem')).toHaveLength(4)
    expect(tips).toHaveTextContent('One shelf or one drawer per photo')
    expect(tips).toHaveTextContent('up to 20 photos per scan')
    fireEvent.change(screen.getByTestId('camera-input'), { target: { files: [photo()] } })
    expect(screen.getByRole('region', { name: 'Tips for good photos' })).toBeInTheDocument()

    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('region', { name: 'Conseils pour de bonnes photos' })).toHaveTextContent('Une tablette ou un tiroir par photo')
  })
})

describe('groceries (M6)', () => {
  it('from the shopping list: bought food tops up what is there, goes to its place, and freezable food asks fridge or freezer', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'm1', name: 'Milk 2%', quantity: 1, unit: 'L', location: 'fridge' },
        { id: 'e1', name: 'Eggs', quantity: 12, unit: 'pcs', location: 'fridge' },
      ],
    })
    fake.state.aiItems = [
      [
        proposedItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy', quantity: 2, unit: 'L', matchId: 'm1', couldFreeze: true, bought: true }),
        proposedItem({ name: 'Chicken breasts', canonicalName: 'chicken breast', category: 'meat', quantity: 600, unit: 'g', couldFreeze: true, bought: true }),
        proposedItem({ name: 'Apples', canonicalName: 'apple', category: 'produce', quantity: 6, unit: 'pcs', bought: true }),
        proposedItem({ name: 'Eggs', canonicalName: 'egg', quantity: 1, unit: 'kg', matchId: 'e1', bought: true }),
        proposedItem({ name: 'Rice', canonicalName: 'rice', quantity: 2, unit: 'kg', location: 'pantry', couldFreeze: true, bought: true }),
      ],
    ]
    const line = (id: string, name: string, checked = false) => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id}Z` })
    fake.state.shoppingItems = [line('1', 'Lait 2 % 4 L'), line('2', 'Chicken'), line('3', 'Cream cheese'), line('4', 'Bananas'), line('5', 'Rice', true)]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('link', { name: 'Back from the store? Scan your groceries' }))
    expect(await screen.findByRole('radio', { name: 'Groceries' })).toBeChecked()
    expect(screen.getByRole('region', { name: 'Tips for good photos' })).toHaveTextContent('spread what you bought on the counter')
    fireEvent.change(screen.getByTestId('camera-input'), { target: { files: [photo()] } })
    expect(screen.getByRole('img', { name: 'Photo 1, Groceries' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))

    await screen.findByRole('heading', { name: 'Detected items' })
    expect(fake.state.aiPhotoCalls).toEqual([[{ jpegBase64: 'AAAA', location: 'groceries' }]])
    expect(screen.getByText(/Check what you bought/)).toBeInTheDocument()
    expect(screen.getByText('Adds to Milk 2% (Fridge · 1 L): 3 L after saving.')).toBeInTheDocument()
    expect(screen.getByText('Saved as its own item: Eggs (Fridge · 12 pcs) uses another unit.')).toBeInTheDocument()
    // Fridge or freezer for bought food that freezes, kept in the cold; never for the pantry or apples.
    expect(screen.getAllByRole('radiogroup').map((g) => g.getAttribute('aria-label'))).toEqual(['Where to keep Milk 2%', 'Where to keep Chicken breasts'])
    expect(screen.queryByRole('button', { name: /^Freeze instead: / })).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Where to keep Chicken breasts' })).getByRole('radio', { name: 'Freezer' }))
    expect(fake.state.items).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Confirm 5 items' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.location, i.quantity, i.unit])).toEqual([
      ['Milk 2%', 'fridge', 3, 'L'],
      ['Eggs', 'fridge', 12, 'pcs'],
      ['Chicken breasts', 'freezer', 600, 'g'],
      ['Apples', 'fridge', 6, 'pcs'],
      ['Eggs', 'fridge', 1, 'kg'],
      ['Rice', 'pantry', 2, 'kg'],
    ])
    // The list lines for food just bought are ticked off ("Chicken" is in "Chicken breasts"), never a
    // more precise line ("Cream cheese"), one in another language ("Lait"), or one already ticked.
    expect(screen.getByText('Ticked off on the shopping list: Chicken.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => [i.name, i.checked])).toEqual([
      ['Lait 2 % 4 L', false],
      ['Chicken', true],
      ['Cream cheese', false],
      ['Bananas', false],
      ['Rice', true],
    ])
    fireEvent.click(screen.getByRole('link', { name: 'Open the shopping list' }))
    fireEvent.click(await screen.findByRole('button', { name: 'In the cart (2)' }))
    expect(screen.getByRole('checkbox', { name: /Chicken/ })).toBeChecked()
  })

  it('moving bought milk to the freezer adds it there, not to the fridge milk', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'm1', name: 'Milk 2%', quantity: 1, unit: 'L', location: 'fridge' },
        { id: 'm2', name: 'Milk 2%', quantity: 4, unit: 'L', location: 'freezer' },
      ],
    })
    fake.state.aiItems = [[proposedItem({ name: 'Milk 2%', canonicalName: 'milk', quantity: 2, unit: 'L', matchId: 'm1', couldFreeze: true, bought: true })]]
    renderApp(fake.services, '/scan?in=groceries')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer' }))
    expect(screen.getByText('Adds to Milk 2% (Freezer · 4 L): 6 L after saving.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.location, i.quantity])).toEqual([
      ['fridge', 1],
      ['freezer', 6],
    ])
  })

  it('answering a question on bought food tops up that food where it is', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'rice', name: 'Rice', quantity: 1, unit: 'kg', location: 'pantry' }] })
    fake.state.aiItems = [[proposedItem({ name: 'Bag', canonicalName: 'bag', quantity: 2, unit: 'kg', confidence: 0.4, question: 'What is in the bag?', choices: ['Rice', 'Sugar'], bought: true })]]
    renderApp(fake.services, '/scan?in=groceries')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    fireEvent.click(within(screen.getByRole('group', { name: 'What is in the bag?' })).getByRole('button', { name: 'Rice' }))
    expect(screen.getByText('Adds to Rice (Pantry · 1 kg): 3 kg after saving.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.location, i.quantity])).toEqual([['Rice', 'pantry', 3]])
  })

  it('speaks French: Épicerie, and the fridge or freezer question', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiItems = [[proposedItem({ name: 'Poulet', canonicalName: 'chicken', quantity: 1, unit: 'kg', couldFreeze: true, bought: true })]]
    renderApp(fake.services, '/scan')
    fireEvent.click(await screen.findByRole('radio', { name: 'Épicerie' }))
    fireEvent.change(screen.getByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyser 1 photo' }))
    await screen.findByRole('heading', { name: 'Aliments détectés' })
    expect(screen.getByText(/^Frigo ou congélateur/)).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Où ranger Poulet' })).toBeInTheDocument()
  })
})

describe('typed updates', () => {
  it('asks which chicken, then applies only after confirming', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'c1', name: 'Whole chicken', location: 'freezer' },
        { id: 'c2', name: 'Chicken thighs', location: 'fridge' },
      ],
    })
    fake.state.aiChanges = [proposedChange({ action: 'remove', name: 'chicken', candidateIds: ['c1', 'c2'], question: 'Which chicken do you mean?' })]
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: 'Tell the app' }))
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'We finished the chicken' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

    expect(await screen.findByText('Which chicken do you mean?')).toBeInTheDocument()
    expect(fake.state.aiTextCalls).toEqual(['We finished the chicken'])
    const confirm = screen.getByRole('button', { name: 'Confirm 1 change' })
    expect(confirm).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: /Chicken thighs · Fridge/ }))
    expect(screen.getByText('Remove Chicken thighs (finished)')).toBeInTheDocument()
    fireEvent.click(confirm)

    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => i.id)).toEqual(['c1'])
  })

  it('shows a change it cannot match and leaves it out', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', name: 'caviar', unmatched: true, question: '“caviar” is not in the inventory. Check the name.' }),
      proposedChange({ action: 'add', name: 'Milk', quantity: 2, unit: 'L', location: 'fridge', category: 'dairy' }),
    ]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'no more caviar, add 2 L milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('“caviar” is not in the inventory. Check the name.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Remove caviar (finished)' })).toBeDisabled()
    // Struck through: the row says what happens to it.
    const row = screen.getByRole('checkbox', { name: 'Remove caviar (finished)' }).closest('li')!
    expect(within(row).getByText('Left out')).toBeInTheDocument()
    expect(screen.getAllByText('Left out')).toHaveLength(1)
    expect(screen.getByText('Add Milk 2 L → Fridge')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items).toMatchObject([{ name: 'Milk', quantity: 2, unit: 'L', location: 'fridge' }])
  })

  it('names a change it cannot apply, with the reason, and leaves it out', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'c1', name: 'Chips', quantity: 1, unit: 'bag' }] })
    fake.state.aiChanges = [
      proposedChange({ action: 'add', name: 'chips', itemId: 'c1', quantity: 2, unit: 'cans' }),
      proposedChange({ action: 'add', name: 'Milk', quantity: 2, unit: 'L', location: 'fridge', category: 'dairy' }),
    ]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'two cans of chips and 2 L milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText(/These units don’t add up/)).toBeInTheDocument()
    const blocked = screen.getByRole('checkbox', { name: 'Add 2 cans to Chips' })
    expect(blocked).toBeDisabled()
    expect(blocked).not.toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.quantity, i.unit])).toEqual([
      ['Chips', 1, 'bag'],
      ['Milk', 2, 'L'],
    ])
  })

  it('a save that stops partway keeps only the changes not yet saved', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }] })
    fake.state.aiChanges = [
      proposedChange({ action: 'add', itemId: 'milk', name: 'milk', quantity: 2, unit: 'L' }),
      proposedChange({ action: 'add', name: 'Bread', category: 'bakery', location: 'pantry' }),
    ]
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText('What did you eat, throw out or buy?'), { target: { value: 'bought 2 L milk and bread' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: 'Confirm 2 changes' })
    fake.state.writesBeforeFailure = 1
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 changes' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.map((i) => [i.name, i.quantity])).toEqual([
      ['Milk', 3],
      ['Bread', null],
    ])
  })

  it('is unavailable offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/inventory/update')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled())
  })
})

describe('the old one is gone, in another unit', () => {
  it('offered even when the amounts don’t add up, and replaces amount, unit and date', async () => {
    const old = fakeItem({ id: 'beef', name: 'Ground beef', canonicalName: 'ground beef', category: 'meat', quantity: 1, unit: 'lb', expiresOn: '2020-01-05' })
    const fake = createFakeServices({ signedIn: true, household: true, items: [old] })
    fake.state.aiItems = [[proposedItem({ name: 'Ground beef', canonicalName: 'ground beef', category: 'meat', quantity: 450, unit: 'g', matchId: 'beef', bought: true })]]
    renderApp(fake.services, '/scan?in=groceries')
    fireEvent.change(await screen.findByTestId('camera-input'), { target: { files: [photo()] } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze 1 photo' }))
    await screen.findByRole('heading', { name: 'Detected items' })
    expect(screen.getByText(/^Saved as its own item: Ground beef/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'The old one is gone' }))
    expect(screen.queryByText(/^Saved as its own item/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 item' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ quantity: 450, unit: 'g' }))
    expect(fake.state.items).toHaveLength(1)
    expect(fake.state.items[0].expiresOn! > '2026').toBe(true)
  })
})
