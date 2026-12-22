import type { InventoryItem, ItemPatch, NewItem, ProposedChange, ProposedItem, RemovedAs } from '../services/types'

/** Lower case, no accents, trimmed: how names are compared. */
export const fold = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/**
 * Merges results of several photo requests: the same product in the same place once. Compared
 * by name, not by the simple name, so "Milk 2%" and "Skim milk" both stay; across photos, a name
 * that only adds words to the other ("Mayonnaise", "Hellmann's mayonnaise") is the same object. An inventory item is
 * updated by one detected item at most: the others are added as new.
 *
 * `receiptPhotos` are the photos of one receipt taken in parts: the same line (name, amount and
 * price) in two of them is where the parts overlap, so it counts once.
 */
export function mergeDetected(batches: ProposedItem[][], receiptPhotos: ReadonlySet<number> = new Set()): ProposedItem[] {
  const seen = new Map<string, ProposedItem>()
  for (const item of batches.flat()) {
    // Bought food stays apart from food seen in a place (one tops up, the other replaces).
    const key = `${fold(item.name)}|${item.location}|${item.bought ? 'bought' : ''}`
    const prev = seen.get(key)
    if (prev && item.bought) {
      if (prev.photo !== item.photo && receiptPhotos.has(prev.photo) && receiptPhotos.has(item.photo) && sameLine(prev, item)) continue
      // The same food in two groceries photos (two bags): the amounts add up, or both stay.
      const sum = addAmounts(prev, item)
      seen.set(sum ? key : `${key}|${seen.size}`, sum ? { ...prev, ...sum } : item)
      continue
    }
    // The same object seen again in another photo of that place, named a bit differently
    // ("Mayonnaise", then "Hellmann's mayonnaise"): one item, never two.
    const twin = prev ? key : item.bought ? undefined : [...seen.keys()].find((k) => sameObject(seen.get(k)!, item))
    if (!twin) {
      seen.set(key, item)
      continue
    }
    seen.set(twin, keepBetter(seen.get(twin)!, item))
  }
  const matched = new Set<string>()
  return [...seen.values()].map((item) => {
    if (!item.matchId) return item
    if (matched.has(item.matchId)) return { ...item, matchId: null }
    matched.add(item.matchId)
    return item
  })
}

const words = (name: string) => new Set(fold(name).replace(/[^\p{L}\p{N}%]+/gu, ' ').split(' ').filter(Boolean))
const within = (a: Set<string>, b: Set<string>) => [...a].every((w) => b.has(w))

/**
 * Two photos showing the same thing in the same place: the same simple name, and one name is
 * the other with words added ("Milk" and "Milk 2%"). "Skim milk" and "Milk 2%" stay two. Only
 * across photos: in one photo, two entries are two objects.
 */
function sameObject(a: ProposedItem, b: ProposedItem): boolean {
  if (a.bought || b.bought || a.photo === b.photo || a.location !== b.location) return false
  if (!a.canonicalName || fold(a.canonicalName) !== fold(b.canonicalName)) return false
  const [wa, wb] = [words(a.name), words(b.name)]
  return wa.size > 0 && wb.size > 0 && (within(wa, wb) || within(wb, wa))
}

/** Of two sightings of one object: the surer, then the more precise name; an amount read in only one is kept. */
function keepBetter(a: ProposedItem, b: ProposedItem): ProposedItem {
  const better = a.question && !b.question ? b : !a.question && b.question ? a : words(b.name).size > words(a.name).size ? b : a
  const other = better === a ? b : a
  // Seen in two photos: as sure as the surer sighting.
  const kept = { ...better, confidence: Math.max(a.confidence, b.confidence) }
  return kept.quantity === null && other.quantity !== null ? { ...kept, quantity: other.quantity, unit: other.unit } : kept
}

const sameLine = (a: ProposedItem, b: ProposedItem) => a.quantity === b.quantity && a.unit === b.unit && a.price?.amount === b.price?.amount

/** A detected item as the user edits it on the review screen. */
export type ReviewItem = ProposedItem & {
  key: string
  include: boolean
  /** The question was answered (a choice picked, or the item edited by hand). */
  answered: boolean
  /**
   * "Freeze" was pressed: the food goes from the fridge to the freezer. `from` is its entry in the
   * fridge, if it has one. It joins the same food in the freezer, else that entry moves there
   * (owner decision 2026-12-22): never a second entry.
   */
  freezing?: { from: string | null }
}

/**
 * Below this, a food the AI listed without a question is still checked by hand ("Check this":
 * It's right, Fix it or Skip) before saving (owner request 2026-12-19: the AI once listed 6
 * sausages that weren't there). The AI asks a question itself below 0.6.
 */
export const CHECK_BELOW = 0.8

/** Listed without a question, but not sure enough: checked by hand. */
export const toCheck = (i: ProposedItem) => i.question === null && i.confidence < CHECK_BELOW

export const needsAnswer = (i: ReviewItem) => i.include && (i.question !== null || toCheck(i)) && !i.answered

/** A typed change as the user reviews it. */
export type ReviewChange = ProposedChange & { key: string; include: boolean }

export const needsChoice = (c: ReviewChange) => c.include && !c.itemId && c.action !== 'add'

/** The item's simple name, to compare with a typed one. The key all leftovers share names no dish. */
const simpleName = (i: InventoryItem) => (i.canonicalName && fold(i.canonicalName) !== 'leftovers' ? fold(i.canonicalName) : null)

/**
 * The existing item a reviewed item updates after the user renamed it or changed its place: the
 * one item in that place with that name, or none. `taken` are items other reviewed items update.
 */
export function rematch(item: Pick<ReviewItem, 'location'>, name: string, inventory: InventoryItem[], taken: ReadonlySet<string> = new Set()): string | null {
  const n = fold(name)
  const same = inventory.filter(
    (i) => !taken.has(i.id) && i.location === item.location && (fold(i.name) === n || simpleName(i) === n),
  )
  return same.length === 1 ? same[0].id : null
}

/**
 * "Freeze" on a reviewed item: the same food in the freezer, which it joins, else its own entry in
 * the fridge, which moves. Also after a rename, with `from` found again under the new name.
 */
export function freeze(item: ReviewItem, inventory: InventoryItem[], taken: ReadonlySet<string>, from = item.matchId): ReviewItem {
  const there = rematch({ location: 'freezer' }, item.name, inventory, taken)
  return { ...item, location: 'freezer', freezing: { from }, matchId: there ?? from }
}

/** The reviewed item with a change made by the user. `taken` are items other reviewed items update. */
export function changeReviewed(item: ReviewItem, patch: Partial<ReviewItem>, inventory: InventoryItem[], taken: ReadonlySet<string>): ReviewItem {
  const next = { ...item, ...patch }
  const renamed = patch.name !== undefined && patch.name !== item.name
  const moved = patch.location !== undefined && patch.location !== item.location
  if (!renamed && !moved) return next
  if (item.freezing && !moved) return freeze(next, inventory, taken, rematch({ location: 'fridge' }, next.name, inventory, taken))
  // Not frozen after all: back to its entry in the fridge.
  const back = item.freezing && !renamed && next.location === 'fridge' ? item.freezing.from : null
  delete next.freezing
  // Renamed bought food may top up the same food in another place; a place the user picks stays.
  if (next.bought && !moved) return { ...next, ...rematchBought(next, next.name, inventory, taken) }
  return { ...next, matchId: back ?? rematch(next, next.name, inventory, taken) }
}

/** The inventory items a reviewed item changes. */
export const itemsUsed = (i: ReviewItem) => [i.matchId, i.freezing?.from].filter((id): id is string => Boolean(id))

/**
 * The same for bought food after a rename: the food in that place first, else the one item with
 * that name in any place (the purchase tops it up there), as the server matches groceries.
 */
export function rematchBought(
  item: Pick<ReviewItem, 'location'>,
  name: string,
  inventory: InventoryItem[],
  taken: ReadonlySet<string> = new Set(),
): { matchId: string | null; location: ReviewItem['location'] } {
  const n = fold(name)
  const same = inventory.filter((i) => !taken.has(i.id) && (fold(i.name) === n || simpleName(i) === n))
  const here = same.filter((i) => i.location === item.location)
  const pick = here.length === 1 ? here[0] : here.length === 0 && same.length === 1 ? same[0] : undefined
  return pick ? { matchId: pick.id, location: pick.location } : { matchId: null, location: item.location }
}

/** One save, with the review entry it comes from (to drop it once saved). */
export type Operation =
  | { kind: 'add'; source: string; item: NewItem }
  | { kind: 'update'; source: string; id: string; patch: ItemPatch }
  /** `as`: why, when it is known (cooking uses the food up). */
  | { kind: 'remove'; source: string; id: string; as?: RemovedAs }

type Amount = { quantity: number | null; unit: string | null }

/**
 * An existing amount topped up with another one, in the stored unit ("500 mL" on "1 L" gives
 * 1.5 L). An unknown amount on either side keeps the other. null when the units don't convert.
 */
export function addAmounts(existing: Amount, added: Amount): Amount | null {
  if (added.quantity === null) return { quantity: existing.quantity, unit: existing.unit }
  // A count never adds to a weight or a volume ("2" chicken breasts on "600 g").
  if (existing.quantity !== null && !existing.unit !== !added.unit && isMeasure(existing.unit ?? added.unit)) return null
  if (existing.quantity === null) return { quantity: added.quantity, unit: added.unit ?? existing.unit }
  const converted = convertQuantity(added.quantity, added.unit, existing.unit)
  if (converted === null) return null
  return { quantity: Math.round((existing.quantity + converted) * 1000) / 1000, unit: existing.unit ?? added.unit }
}

/**
 * The existing item a reviewed photo item updates, and the amount it will have: what the AI saw
 * replaces the amount, and bought groceries add to it. null when it is saved as its own item (no
 * match, the item is gone, or bought in a unit that does not convert). Frozen food (see `freezing`)
 * adds to the same food in the freezer and leaves the fridge (`leaves`), or its entry `moves`.
 */
export function matchedUpdate(
  item: ReviewItem,
  inventory: InventoryItem[],
): { existing: InventoryItem; next: Amount; moves?: boolean; leaves?: string } | null {
  const existing = item.matchId ? inventory.find((i) => i.id === item.matchId) : undefined
  if (item.freezing) {
    const from = inventory.find((i) => i.id === item.freezing!.from)
    // An amount the AI did not read: the one its entry in the fridge has.
    const amount: Amount = item.quantity !== null || !from ? item : from
    const sum = existing && existing !== from ? addAmounts(existing, amount) : null
    if (existing && sum) return { existing, next: sum, ...(from ? { leaves: from.id } : {}) }
    return from ? { existing: from, next: { quantity: amount.quantity, unit: amount.unit }, moves: true } : null
  }
  if (!existing) return null
  if (!item.bought) return { existing, next: item.quantity !== null ? { quantity: item.quantity, unit: item.unit } : existing }
  const next = addAmounts(existing, item)
  return next ? { existing, next } : null
}

/**
 * What saving the reviewed photo items does: a seen item updates its match, others are added.
 * An update never erases an amount the AI did not read, and one item is updated once at most.
 * Bought groceries add to the amount already there.
 */
export function photoOperations(items: ReviewItem[], inventory: InventoryItem[]): Operation[] {
  const updated = new Set<string>()
  return items
    .filter((i) => i.include)
    .flatMap((i): Operation[] => {
      const m = itemsUsed(i).some((id) => updated.has(id)) ? null : matchedUpdate(i, inventory)
      if (m) {
        updated.add(m.existing.id)
        if (m.moves) return [{ kind: 'update', source: i.key, id: m.existing.id, patch: { location: 'freezer', ...m.next } }]
        if (i.freezing) {
          // In the freezer first, then out of the fridge: stopped between the two, no food is lost.
          const join: Operation = { kind: 'update', source: i.key, id: m.existing.id, patch: m.next }
          if (!m.leaves) return [join]
          updated.add(m.leaves)
          return [join, { kind: 'remove', source: i.key, id: m.leaves }]
        }
        const amount = i.bought ? m.next : i.quantity !== null ? { quantity: i.quantity, unit: i.unit } : {}
        // The place is left alone: a match is always in the item's own place, so another one here
        // means it was moved on another phone during the review.
        return [{ kind: 'update', source: i.key, id: m.existing.id, patch: amount }]
      }
      return [
        {
          kind: 'add',
          source: i.key,
          item: { name: i.name, canonicalName: i.canonicalName, category: i.category, quantity: i.quantity, unit: i.unit, location: i.location },
        },
      ]
    })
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

const isMeasure = (u: string | null) => UNIT_FACTORS[unitKey(u)] !== undefined

/** The amount expressed in another unit, when the units are the same or convert; otherwise null. */
export function convertQuantity(quantity: number, from: string | null, to: string | null): number | null {
  if (!from || !to || unitKey(from) === unitKey(to)) return quantity
  const a = UNIT_FACTORS[unitKey(from)]
  const b = UNIT_FACTORS[unitKey(to)]
  if (!a || !b || a.base !== b.base) return null
  return Math.round(((quantity * a.factor) / b.factor) * 1000) / 1000
}

/** Why a reviewed typed change cannot be saved as it is. */
export type ChangeProblem = 'noAmount' | 'units' | 'noPlace' | 'gone'

/**
 * What saving the reviewed typed changes does, change by change in order, and the changes that
 * cannot be saved (shown with a reason before Confirm, never dropped without a word). Adding to an
 * existing item sums compatible quantities, and two changes to one item build on each other.
 */
export function planText(changes: ReviewChange[], inventory: InventoryItem[]): { ops: Operation[]; problems: Map<string, ChangeProblem> } {
  // The items as the earlier changes of this sentence leave them.
  const state = new Map(inventory.map((i) => [i.id, { quantity: i.quantity, unit: i.unit }]))
  const ops: Operation[] = []
  const problems = new Map<string, ChangeProblem>()
  for (const c of changes) {
    if (!c.include) continue
    // A change still waiting for its item is held by needsChoice, not here.
    if (!c.itemId && c.action !== 'add') continue
    const existing = c.itemId ? state.get(c.itemId) : undefined
    if (c.itemId && !existing && c.action !== 'add') {
      problems.set(c.key, 'gone')
      continue
    }
    if (c.action === 'add' && c.itemId && existing) {
      // Adds to what is there, in the stored unit ("500 mL" on "1 L" gives 1.5 L).
      if (c.quantity === null) {
        problems.set(c.key, 'noAmount')
        continue
      }
      const next = addAmounts(existing, c)
      if (!next) {
        problems.set(c.key, 'units')
        continue
      }
      state.set(c.itemId, next)
      ops.push({ kind: 'update', source: c.key, id: c.itemId, patch: next })
    } else if (c.action === 'add') {
      ops.push({
        kind: 'add',
        source: c.key,
        item: { name: c.name, canonicalName: c.canonicalName, category: c.category, quantity: c.quantity, unit: c.unit, location: c.location ?? 'fridge' },
      })
    } else if (c.action === 'remove') {
      state.delete(c.itemId!)
      ops.push({ kind: 'remove', source: c.key, id: c.itemId!, ...(c.removedAs ? { as: c.removedAs } : {}) })
    } else if (c.action === 'move') {
      if (!c.location) problems.set(c.key, 'noPlace')
      else ops.push({ kind: 'update', source: c.key, id: c.itemId!, patch: { location: c.location } })
    } else {
      // An amount that was not read never erases the stored one.
      if (c.quantity === null) {
        problems.set(c.key, 'noAmount')
        continue
      }
      const next = { quantity: c.quantity, unit: c.unit ?? existing!.unit }
      state.set(c.itemId!, next)
      ops.push({ kind: 'update', source: c.key, id: c.itemId!, patch: c.unit ? next : { quantity: c.quantity } })
    }
  }
  return { ops, problems }
}

export const textOperations = (changes: ReviewChange[], inventory: InventoryItem[]) => planText(changes, inventory).ops
