import type { InventoryItem, ItemPatch, NewItem, ProposedChange, ProposedItem } from '../services/types'

/** Lower case, no accents, trimmed: how names are compared. */
export const fold = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/**
 * Merges results of several photo requests: the same product in the same place once. Compared
 * by name, not by the simple name, so "Milk 2%" and "Skim milk" both stay.
 */
export function mergeDetected(batches: ProposedItem[][]): ProposedItem[] {
  const seen = new Map<string, ProposedItem>()
  for (const item of batches.flat()) {
    const key = `${fold(item.name)}|${item.location}`
    const prev = seen.get(key)
    // Keep the surer one.
    if (!prev || (prev.question && !item.question)) seen.set(key, item)
  }
  return [...seen.values()]
}

/** A detected item as the user edits it on the review screen. */
export type ReviewItem = ProposedItem & {
  key: string
  include: boolean
  /** The question was answered (a choice picked, or the item edited by hand). */
  answered: boolean
}

export const needsAnswer = (i: ReviewItem) => i.include && i.question !== null && !i.answered

/** A typed change as the user reviews it. */
export type ReviewChange = ProposedChange & { key: string; include: boolean }

export const needsChoice = (c: ReviewChange) => c.include && !c.itemId && c.action !== 'add'

/**
 * The existing item a reviewed item updates after the user renamed it (answered a question or
 * edited the name): the one item in the same place with that name, or none.
 */
export function rematch(item: Pick<ReviewItem, 'location'>, name: string, inventory: InventoryItem[]): string | null {
  const n = fold(name)
  const same = inventory.filter((i) => i.location === item.location && (fold(i.name) === n || (i.canonicalName && fold(i.canonicalName) === n)))
  return same.length === 1 ? same[0].id : null
}

/** One save, with the review entry it comes from (to drop it once saved). */
export type Operation =
  | { kind: 'add'; source: string; item: NewItem }
  | { kind: 'update'; source: string; id: string; patch: ItemPatch }
  | { kind: 'remove'; source: string; id: string }

/**
 * What saving the reviewed photo items does: a seen item updates its match, others are added.
 * An update never erases an amount the AI did not read.
 */
export function photoOperations(items: ReviewItem[]): Operation[] {
  return items
    .filter((i) => i.include)
    .map((i): Operation =>
      i.matchId
        ? {
            kind: 'update',
            source: i.key,
            id: i.matchId,
            patch: { location: i.location, ...(i.quantity !== null ? { quantity: i.quantity, unit: i.unit } : {}) },
          }
        : {
            kind: 'add',
            source: i.key,
            item: { name: i.name, canonicalName: i.canonicalName, category: i.category, quantity: i.quantity, unit: i.unit, location: i.location, expiresOn: null },
          },
    )
}

/** Units that convert into each other, as a factor of the smallest one. */
const UNIT_FACTORS: Record<string, { base: string; factor: number }> = {
  g: { base: 'g', factor: 1 },
  kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  oz: { base: 'oz', factor: 1 },
  lb: { base: 'oz', factor: 16 },
}
const unitKey = (u: string | null) => fold(u).replace(/\.$/, '').replace(/^(liters?|litres?)$/, 'l').replace(/^lbs$/, 'lb')

/** The amount expressed in another unit, when the units are the same or convert; otherwise null. */
export function convertQuantity(quantity: number, from: string | null, to: string | null): number | null {
  if (!from || !to || unitKey(from) === unitKey(to)) return quantity
  const a = UNIT_FACTORS[unitKey(from)]
  const b = UNIT_FACTORS[unitKey(to)]
  if (!a || !b || a.base !== b.base) return null
  return Math.round(((quantity * a.factor) / b.factor) * 1000) / 1000
}

/** What saving the reviewed typed changes does. Adding to an existing item sums compatible quantities. */
export function textOperations(changes: ReviewChange[], inventory: InventoryItem[]): Operation[] {
  const byId = new Map(inventory.map((i) => [i.id, i]))
  const ops: Operation[] = []
  for (const c of changes) {
    if (!c.include) continue
    const existing = c.itemId ? byId.get(c.itemId) : undefined
    if (c.action === 'add') {
      if (existing) {
        // Adds to what is there, in the stored unit ("500 mL" on "1 L" gives 1.5 L). Amounts in
        // units that do not convert (bags, cans…) leave the stored amount as it is.
        if (c.quantity === null) continue
        if (existing.quantity === null) {
          ops.push({ kind: 'update', source: c.key, id: existing.id, patch: { quantity: c.quantity, unit: c.unit ?? existing.unit } })
          continue
        }
        const added = convertQuantity(c.quantity, c.unit, existing.unit)
        if (added === null) continue
        ops.push({ kind: 'update', source: c.key, id: existing.id, patch: { quantity: existing.quantity + added, unit: existing.unit ?? c.unit } })
      } else {
        ops.push({
          kind: 'add',
          source: c.key,
          item: {
            name: c.name,
            canonicalName: c.canonicalName,
            category: c.category,
            quantity: c.quantity,
            unit: c.unit,
            location: c.location ?? 'fridge',
            expiresOn: null,
          },
        })
      }
    } else if (existing) {
      if (c.action === 'remove') ops.push({ kind: 'remove', source: c.key, id: existing.id })
      else if (c.action === 'move' && c.location) ops.push({ kind: 'update', source: c.key, id: existing.id, patch: { location: c.location } })
      else if (c.action === 'update') ops.push({ kind: 'update', source: c.key, id: existing.id, patch: { quantity: c.quantity, ...(c.unit ? { unit: c.unit } : {}) } })
    }
  }
  return ops
}
