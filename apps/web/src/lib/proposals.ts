import type { InventoryItem, ItemPatch, NewItem, ProposedChange, ProposedItem } from '../services/types'

/** Merges results of several photo requests: the same food in the same place once. */
export function mergeDetected(batches: ProposedItem[][]): ProposedItem[] {
  const seen = new Map<string, ProposedItem>()
  for (const item of batches.flat()) {
    const key = `${item.canonicalName.toLowerCase()}|${item.location}`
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

export type Operation =
  | { kind: 'add'; item: NewItem }
  | { kind: 'update'; id: string; patch: ItemPatch }
  | { kind: 'remove'; id: string }

/** What saving the reviewed photo items does: a seen item updates its match, others are added. */
export function photoOperations(items: ReviewItem[]): Operation[] {
  return items
    .filter((i) => i.include)
    .map((i): Operation =>
      i.matchId
        ? { kind: 'update', id: i.matchId, patch: { quantity: i.quantity, unit: i.unit, location: i.location } }
        : {
            kind: 'add',
            item: { name: i.name, canonicalName: i.canonicalName, category: i.category, quantity: i.quantity, unit: i.unit, location: i.location, expiresOn: null },
          },
    )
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
        const sameUnit = !c.unit || !existing.unit || c.unit.toLowerCase() === existing.unit.toLowerCase()
        const quantity = c.quantity !== null && existing.quantity !== null && sameUnit ? existing.quantity + c.quantity : (c.quantity ?? existing.quantity)
        ops.push({ kind: 'update', id: existing.id, patch: { quantity, unit: existing.unit ?? c.unit } })
      } else {
        ops.push({
          kind: 'add',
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
      if (c.action === 'remove') ops.push({ kind: 'remove', id: existing.id })
      else if (c.action === 'move' && c.location) ops.push({ kind: 'update', id: existing.id, patch: { location: c.location } })
      else if (c.action === 'update') ops.push({ kind: 'update', id: existing.id, patch: { quantity: c.quantity, ...(c.unit ? { unit: c.unit } : {}) } })
    }
  }
  return ops
}
