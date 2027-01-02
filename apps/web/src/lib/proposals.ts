import { pairReceiptLines } from '../../../../supabase/functions/_shared/ai/receiptLines'
import { countUnitKeys, todayIso } from './inventory'
import { twoLetters } from './letters'
import { sameAmount } from './noAnswer'
import { remember } from './remember'
import { expiryForNew, markPate, normalizeFoodName, packageDay } from './shelfLife'
import type { InventoryItem, ItemPatch, NewItem, ProposedChange, ProposedItem, RemovedAs, ServiceError } from '../services/types'

/** Lower case, no accents, œ as oe, trimmed: how names are compared. "Pâté" stays apart from "pâte" (dough). */
const folded = remember((s: string) => twoLetters(markPate(s)).trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, ''))
export const fold = (s: string | null | undefined) => folded(s ?? '')

/**
 * Merges results of several photo requests: the same product in the same place once. Compared
 * by name, not by the simple name, so "Milk 2%" and "Skim milk" both stay; across photos, a name
 * that only adds words to the other ("Mayonnaise", "Hellmann's mayonnaise") is the same object. An inventory item is
 * updated by one detected item at most: the others are added as new.
 *
 * `receiptPhotos` are the photos of one receipt taken in parts: the same line (name, amount and
 * price) in two of them is where the parts overlap, so it counts once. A line cut where two parts
 * meet, that the other part holds whole (receiptLines.ts), is its own row beside that line, never
 * added to it: the count takes the two once, and the person unticks the less complete one.
 * A cut line whose other half isn't read yet is its own row too, so that a second try can't add
 * that half beside a row already holding the cut reading. `apart`: the lines to keep as their own
 * rows, when the caller paired the lines itself (a second try).
 */
export function mergeDetected(batches: ProposedItem[][], receiptPhotos: ReadonlySet<number> = new Set(), apart?: ReadonlySet<ProposedItem>): ProposedItem[] {
  const seen = new Map<string, ProposedItem>()
  const all = batches.flat()
  const pairs = receiptPairs(all, receiptPhotos)
  const overlaps = pairs.overlaps
  const cut: ReadonlySet<ProposedItem> = apart ?? ownRows(all, receiptPhotos, pairs)
  // The lines added up into a row.
  const parts = new Map<ProposedItem, ProposedItem[]>()
  for (const item of all) {
    if (overlaps.has(item)) continue
    if (cut.has(item)) {
      seen.set(`cut|${seen.size}`, item)
      continue
    }
    // Bought food stays apart from food seen in a place (one tops up, the other replaces), and a sure
    // reading from one to check: skipping or correcting that one would take both.
    const key = `${fold(item.name)}|${item.location}|${item.bought ? (isDoubtful(item) ? 'check' : 'bought') : ''}`
    const prev = seen.get(key)
    if (prev && item.bought) {
      // The same food in two groceries photos (two bags): the amounts add up, or both stay.
      const sum = addAmounts(prev, item)
      if (!sum) {
        seen.set(`${key}|${seen.size}`, item)
        continue
      }
      const lines = [...(parts.get(prev) ?? [prev]), item]
      const row = { ...lessSure(prev, item), ...sum, price: onePrice(lines) }
      parts.set(row, lines)
      seen.set(key, row)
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
  const rows = [...seen.values()]
  // The first one has the inventory item, or the first sure one: a row to check may be skipped. Food seen
  // where it is kept wins over food just bought, whatever the order of the photos: the old carton with
  // 1 L left is the item at home, the new jug is new food.
  const owner = new Map<string, ProposedItem>()
  for (const item of rows) {
    const has = item.matchId ? owner.get(item.matchId) : undefined
    // A whole line, too, over a cut reading of it: unticking the cut row keeps the top-up.
    const better = has && !isDoubtful(item) && (isDoubtful(has) || (has.bought && !item.bought) || (cut.has(has) && !cut.has(item)))
    if (item.matchId && (!has || better)) owner.set(item.matchId, item)
  }
  return rows.map((item) => (item.matchId && owner.get(item.matchId) !== item ? { ...item, matchId: null } : item))
}

/**
 * The price of lines added up: none when they differ, or when a line without one is another size
 * than those with one (a 1 L price is not the price of a 4 L; one can and two cans are the same size).
 */
function onePrice(lines: ProposedItem[]): ProposedItem['price'] {
  const priced = lines.filter((l) => l.price)
  const price = priced[0]?.price
  const same = priced.every((l) => l.price!.amount === price!.amount && l.price!.per === price!.per)
  const sizes = lines.every((l) => l.price || priced.some((p) => p.unit === l.unit && (p.quantity === l.quantity || !isMeasure(l.unit))))
  return same && sizes ? price : undefined
}

/**
 * The lines of a receipt read twice, where its parts overlap or cut a line: the shared rule of the
 * list, the count and the AI eval (supabase/functions/_shared/ai/receiptLines.ts).
 */
export const receiptPairs = (items: ProposedItem[], receiptPhotos: ReadonlySet<number>) => pairReceiptLines(items.filter((i) => i.bought), receiptPhotos)

/**
 * The receipt lines that are rows of their own, never added to another line of the same name: a cut
 * line another part holds but reads differently, and a cut line facing another receipt photo that
 * nothing holds yet (its other half may come on a second try or Look again). A cut line identical
 * to its holder is one line read twice, and adds up as any line.
 */
function ownRows(items: ProposedItem[], receiptPhotos: ReadonlySet<number>, pairs: ReturnType<typeof receiptPairs>): Set<ProposedItem> {
  const facing = (i: ProposedItem) => i.edge !== undefined && receiptPhotos.has(i.photo) && receiptPhotos.has(i.edge === 'bottom' ? i.photo + 1 : i.photo - 1)
  return new Set(items.filter((i) => i.bought && !pairs.overlaps.has(i) && (pairs.apart.has(i) || (facing(i) && !pairs.held.has(i)))))
}

/**
 * The rows a second try at unread photos adds to a review (`read`: what was read before). Rows
 * already there stay as the person left them: food found again, by the name it was read or has
 * now, is not added, and neither is a receipt line already read.
 */
export function foundByRetry(rows: ReviewItem[], read: ProposedItem[], again: ProposedItem[], receiptPhotos: ReadonlySet<number> = new Set()): ProposedItem[] {
  // Paired with what was read before, so that a cut line gets its own row here too.
  const pairs = receiptPairs([...read, ...again], receiptPhotos)
  const fresh = again.filter((i) => !pairs.overlaps.has(i))
  const apart = ownRows(fresh, receiptPhotos, pairs)
  const known = [...read, ...rows]
  // Bought food is another bag or line, not the same object seen twice; except in a photo already
  // read (Look again), where the same name in the same place is the same food named again.
  const readPhotos = new Set(read.map((i) => i.photo))
  const namedAgain = (n: ProposedItem) =>
    n.bought && readPhotos.has(n.photo) && known.some((o) => o.bought && o.photo === n.photo && o.location === n.location && sameName(o, n))
  const added = mergeDetected(fresh.filter((i) => !namedAgain(i)).map((i) => [i]), new Set(), apart).filter(
    (n) => n.bought || !known.some((o) => !o.bought && ((fold(o.name) === fold(n.name) && o.location === n.location) || sameObject(o, n))),
  )
  const taken = new Set(rows.flatMap((r) => r.matchId ?? []))
  return added.map((n) => (n.matchId && taken.has(n.matchId) ? { ...n, matchId: null } : n))
}

/** The same name but for accents, capitals and plurals, and no two different foods ("pâte" is dough, "pâtes" is pasta). */
const sameName = (a: ProposedItem, b: ProposedItem) =>
  fold(a.name) === fold(b.name) ||
  (normalizeFoodName(a.name) === normalizeFoodName(b.name) && (!a.canonicalName || !b.canonicalName || normalizeFoodName(a.canonicalName) === normalizeFoodName(b.canonicalName)))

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

/** Of two sightings of one object: the surer, then the more precise name; an amount seen in only one is kept, estimated or read. */
function keepBetter(a: ProposedItem, b: ProposedItem): ProposedItem {
  const better = a.question && !b.question ? b : !a.question && b.question ? a : words(b.name).size > words(a.name).size ? b : a
  const other = better === a ? b : a
  // Seen in two photos: as sure as the surer sighting.
  const kept = { ...better, confidence: Math.max(a.confidence, b.confidence) }
  return kept.quantity === null && other.quantity !== null ? { ...kept, quantity: other.quantity, unit: other.unit, amountRead: other.amountRead } : kept
}

/** Two readings added up: the total is only as sure as the less sure one, with its question and picture. */
function lessSure(a: ProposedItem, b: ProposedItem): ProposedItem {
  const doubt = Boolean(a.question) !== Boolean(b.question) ? (b.question ? b : a) : b.confidence < a.confidence ? b : a
  const amountRead = a.amountRead === false || b.amountRead === false ? false : a.amountRead
  return { ...a, question: doubt.question, choices: doubt.choices, photo: doubt.photo, box: doubt.box, confidence: Math.min(a.confidence, b.confidence), amountRead }
}

/** A detected item as the user edits it on the review screen. */
export type ReviewItem = ProposedItem & {
  key: string
  include: boolean
  /** The name as the AI read it, whatever it is called now. */
  readAs?: string
  /** Added from the photo report: a second look by the AI, or typed by the person. */
  added?: 'look' | 'hand'
  /** Where it was before a new name matched food kept elsewhere: where it goes if the name changes again. */
  placeBefore?: ProposedItem['location']
  /** The person picked the place: a new name doesn't move it. */
  placePicked?: boolean
  /** The question was answered (a choice picked, or the item edited by hand). */
  answered: boolean
  /** What was typed in the amount box when it isn't a number: Confirm waits for it. */
  badAmount?: string
  /**
   * "Freeze" was pressed: the food goes from the fridge (its entry there is `matchId`, if any) to
   * the freezer. It joins the same food there, else its entry moves (owner decision 2026-12-22):
   * never a second entry.
   */
  freezing?: boolean
  /** The item (its id) whose old food is gone: this food replaces it, with a new date. */
  replaces?: string
  /** Its food is in the freezer already, but saving stopped there: only its fridge entry is left to remove. */
  joined?: boolean
  tried?: Tried[]
}

/**
 * Below this, a food the AI listed without a question is still checked by hand ("Check this":
 * It's right, Fix it or Skip) before saving (owner request 2026-12-19: the AI once listed 6
 * sausages that weren't there). The AI asks a question itself below 0.6.
 */
export const CHECK_BELOW = 0.8

/** Listed without a question, but not sure enough: checked by hand. */
export const toCheck = (i: ProposedItem) => i.question === null && i.confidence < CHECK_BELOW

const isDoubtful = (i: ProposedItem) => i.question !== null || toCheck(i)

export const needsAnswer = (i: ReviewItem) => i.include && (i.question !== null || toCheck(i)) && !i.answered

/** A typed change as the user reviews it. */
export type ReviewChange = ProposedChange & {
  key: string
  include: boolean
  /** As for a scanned item: the old food is gone, this one replaces it. */
  replaces?: string
  /** Not bought: the opened one of several packages still to add, leftovers, a part put elsewhere. */
  taken?: boolean
  /** Its simple name and its dates, exactly as in the try that failed. */
  own?: Pick<NewItem, 'canonicalName' | 'openedOn' | 'expiresOn' | 'expiryEstimated'>
  tried?: Tried[]
}

/** A try to add to an item that got no answer: the amount before, and the amount sent. */
export type Tried = { id: string; base: number | null; sent: number | null }

/**
 * An item as it was before this entry was added to it. When its amount is the one a failed try
 * sent, that try was saved and only its answer got lost: adding to it again would count it twice.
 */
export function beforeTry<T extends { id: string; quantity: number | null }>(item: T, tried: Tried[]): T {
  const saved = tried.filter((x) => x.id === item.id && sameAmount(x.sent, item.quantity)).at(-1)
  return saved ? { ...item, quantity: saved.base } : item
}

/** The inventory as it was before the tries of these entries that turn out to be saved. */
const beforeTries = (inventory: InventoryItem[], entries: { tried?: Tried[] }[]) => {
  const tried = entries.flatMap((e) => e.tried ?? [])
  return tried.length > 0 ? inventory.map((i) => beforeTry(i, tried)) : inventory
}

/** Notes on the entry whose saving got no answer what was sent, for the next try. */
export function noteTried<T extends { key: string; tried?: Tried[] }>(entries: T[], { failed, reason }: { failed: Operation; reason: ServiceError }): T[] {
  if (!reason.unsure || failed.kind !== 'update' || failed.base === undefined || failed.patch.quantity === undefined) return entries
  const tried = { id: failed.id, base: failed.base, sent: failed.patch.quantity }
  return entries.map((e) => (e.key === failed.source ? { ...e, tried: [...(e.tried ?? []), tried] } : e))
}

export const needsChoice = (c: ReviewChange) => c.include && !c.itemId && c.action !== 'add'

/** What matching and adding up need to know of an item. */
type Stock = Pick<InventoryItem, 'id' | 'name' | 'canonicalName' | 'location' | 'quantity' | 'unit'>

/** The item's simple name, to compare with a typed one. The key all leftovers share names no dish. */
const simpleName = (i: Stock) => (i.canonicalName && fold(i.canonicalName) !== 'leftovers' ? fold(i.canonicalName) : null)

/**
 * The existing item a reviewed item updates after the user renamed it or changed its place: the
 * one item in that place with that name, or none. `taken` are items other reviewed items update.
 */
export function rematch(item: Pick<ReviewItem, 'location'>, name: string, inventory: Stock[], taken: ReadonlySet<string> = new Set()): string | null {
  const n = fold(name)
  const same = inventory.filter(
    (i) => !taken.has(i.id) && i.location === item.location && (fold(i.name) === n || simpleName(i) === n),
  )
  return same.length === 1 ? same[0].id : null
}

/** The reviewed item with a change made by the user. `taken` are items other reviewed items update. */
export function changeReviewed(item: ReviewItem, patch: Partial<ReviewItem>, inventory: InventoryItem[], taken: ReadonlySet<string>): ReviewItem {
  const next = { ...item, ...patch }
  // "Freeze": still the same food, with the same entry in the fridge.
  if (patch.freezing) return next
  const renamed = patch.name !== undefined && patch.name !== item.name
  const moved = patch.location !== undefined && patch.location !== item.location
  if (!renamed && !moved) return next
  if (item.freezing && !moved) return { ...next, matchId: rematch({ location: 'fridge' }, next.name, inventory, taken) }
  delete next.freezing
  // Not frozen after all: its entry in the fridge again.
  if (item.freezing && !renamed && next.location === 'fridge') return next
  // Renamed bought food may top up the same food in another place; a place the user picks stays.
  // Names are typed letter by letter ("Poulet", then "Poulet rôti"): a match on the way moves nothing for good.
  if (next.bought && !moved && !item.placePicked) {
    const place = item.placeBefore ?? item.location
    const match = rematchBought({ location: place }, next.name, inventory, taken)
    return { ...next, ...match, placeBefore: match.location === place ? undefined : place }
  }
  delete next.placeBefore
  if (moved) next.placePicked = true
  return { ...next, matchId: rematch(next, next.name, inventory, taken) }
}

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
  /** `also`: other review entries saved by it (the same food, frozen). */
  | { kind: 'add'; source: string; item: NewItem; also?: string[] }
  /** `base`: for an amount added to the item, the amount it was added to. */
  | { kind: 'update'; source: string; id: string; patch: ItemPatch; base?: number | null }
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
 * The same food in the freezer: by name, else the one with the same simple name whose name only
 * adds words or a plural ("Chicken breasts", "Chicken breast, boneless"). "Rye bread" isn't "White bread".
 */
function inFreezer(item: ReviewItem, stock: Stock[]): Stock | undefined {
  const byName = rematch({ location: 'freezer' }, item.name, stock)
  if (byName) return stock.find((i) => i.id === byName)
  const simple = fold(item.canonicalName)
  if (!simple || simple === 'leftovers') return undefined
  const mine = words(normalizeFoodName(item.name))
  const same = stock.filter((i) => {
    const theirs = words(normalizeFoodName(i.name))
    return i.location === 'freezer' && simpleName(i) === simple && (within(mine, theirs) || within(theirs, mine))
  })
  return same.length === 1 ? same[0] : undefined
}

/** The date of new food that takes an item's place: estimated from today, not opened unless said. */
function newDate({ name, canonicalName, category, quantity, unit, location }: InventoryItem, openedOn: string | null = null, today?: Date): ItemPatch {
  return { openedOn, ...expiryForNew({ name, canonicalName, category, quantity, unit, location, openedOn }, today) }
}

/**
 * One package opened out of several: its own item. Opening never makes food keep longer, so its
 * date is the packages' own when that comes first. It keeps the day they were counted from, or
 * "Not opened", a corrected day or a new name would count again from today.
 */
export function openedOne(from: InventoryItem, openedOn: string, today: Date = new Date()): NewItem {
  const { name, canonicalName, category, unit, location, expiresOn, expiryEstimated } = from
  const [y, m, d] = packageDay(from, today).split('-').map(Number)
  const item: NewItem = { name, canonicalName, category, quantity: 1, unit, location, openedOn, addedAt: new Date(y, m - 1, d, 12).toISOString() }
  const own = expiryForNew(item, today).expiresOn
  return expiresOn && (!own || expiresOn < own) ? { ...item, expiresOn, expiryEstimated } : item
}

/** What saving does with an existing item: its new amount; `moves` to the freezer, or `leaves` (the
 *  fridge entry to remove) when its food joins this one; `fresh` when it replaces what was there. */
export type MatchedUpdate = { existing: Stock; next: Amount; moves?: boolean; leaves?: string; fresh?: boolean }

/**
 * The existing item a reviewed photo item updates, and the amount it will have: what the AI saw
 * replaces the amount, and bought groceries add to it. null when it is saved as its own item (no
 * match, the item is gone, or bought in a unit that does not convert). Frozen food adds to the
 * same food in the freezer, else its entry in the fridge moves.
 */
function matchedUpdate(item: ReviewItem, stock: Stock[]): MatchedUpdate | null {
  const existing = item.matchId ? stock.find((i) => i.id === item.matchId) : undefined
  if (item.freezing) {
    // An amount the AI did not read: the one its entry in the fridge has.
    const amount: Amount = item.quantity !== null || !existing ? item : existing
    // Never itself: moved already by a try whose answer got lost, it would be doubled, then removed.
    const there = inFreezer(item, stock.filter((i) => i !== existing))
    const sum = there && addAmounts(there, amount)
    if (there && sum) return { existing: there, next: sum, ...(existing ? { leaves: existing.id } : {}) }
    return existing ? { existing, next: { quantity: amount.quantity, unit: amount.unit }, moves: true } : null
  }
  if (!existing) return null
  const fresh = item.replaces === existing.id
  // An amount read without its unit keeps the stored one: "2" of the flour in kg is 2 kg.
  if (fresh && item.bought) return { existing, next: { quantity: item.quantity, unit: item.unit ?? (item.quantity !== null ? existing.unit : null) }, fresh }
  if (!item.bought) return { ...(fresh ? { fresh } : {}), existing, next: item.quantity !== null ? { quantity: item.quantity, unit: item.unit ?? existing.unit } : existing }
  const next = addAmounts(existing, item)
  return next ? { existing, next } : null
}

/**
 * What saving the reviewed photo items does (`ops`), and for each one the existing item it updates
 * (`updates`, shown before saving). A seen item updates its match, others are added. An update
 * never erases an amount the AI did not read, and one item is updated once at most. Bought
 * groceries add to the amount already there. Frozen food comes last: it adds to what the other
 * photos show in the freezer, an item this review adds included.
 */
export function planPhotos(items: ReviewItem[], inventory: InventoryItem[]): { ops: Operation[]; updates: Map<string, MatchedUpdate> } {
  const updated = new Set<string>()
  const updates = new Map<string, MatchedUpdate>()
  const ops: Operation[] = []
  // The items as the entries before leave them. One this review adds has its key for id.
  const included = items.filter((i) => i.include)
  let stock: Stock[] = beforeTries(inventory, included)
  for (const i of included.filter((x) => x.joined)) {
    if (stock.some((s) => s.id === i.matchId)) ops.push({ kind: 'remove', source: i.key, id: i.matchId! })
    stock = stock.filter((s) => s.id !== i.matchId)
  }
  for (const i of [...included.filter((x) => !x.freezing), ...included.filter((x) => x.freezing && !x.joined)]) {
    const m = i.matchId && updated.has(i.matchId) ? null : matchedUpdate(i, stock)
    if (!m) {
      const item = { name: i.name, canonicalName: i.canonicalName, category: i.category, quantity: i.quantity, unit: i.unit, location: i.location }
      ops.push({ kind: 'add', source: i.key, item })
      stock = [...stock, { ...item, id: i.key }]
      continue
    }
    const { existing, next, moves, leaves, fresh } = m
    updates.set(i.key, m)
    updated.add(existing.id)
    const amount = { quantity: next.quantity, unit: next.unit }
    stock = stock.flatMap((s) => (s.id === leaves ? [] : [s.id === existing.id ? { ...s, ...amount, ...(moves ? { location: 'freezer' as const } : {}) } : s]))
    const added = ops.find((op) => op.kind === 'add' && op.source === existing.id)
    if (added?.kind === 'add') {
      added.item = { ...added.item, ...amount }
      added.also = [...(added.also ?? []), i.key]
    } else {
      // The place is left alone unless frozen: a match is always in the item's own place, so another
      // one here means it was moved on another phone during the review.
      const old = fresh ? inventory.find((s) => s.id === existing.id) : undefined
      const patch: ItemPatch = old ? { ...amount, ...newDate(old) } : moves ? { location: 'freezer' as const, ...amount } : i.freezing || i.bought || i.quantity !== null ? amount : {}
      ops.push({ kind: 'update', source: i.key, id: existing.id, patch, ...(!fresh && !moves && (i.bought || i.freezing) ? { base: existing.quantity } : {}) })
    }
    // In the freezer first, then out of the fridge: stopped between the two, no food is lost.
    if (leaves) {
      updated.add(leaves)
      ops.push({ kind: 'remove', source: i.key, id: leaves })
    }
  }
  return { ops, updates }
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

/** The same unit, however a count is written ("cans", "boîtes"). A can is still not a bag. */
function sameUnit(a: string, b: string): boolean {
  const [x, y] = [unitKey(a), unitKey(b)]
  return x === y || countUnitKeys(x).some((k) => countUnitKeys(y).includes(k))
}

/** The amount expressed in another unit, when the units are the same or convert; otherwise null. */
export function convertQuantity(quantity: number, from: string | null, to: string | null): number | null {
  if (!from || !to || sameUnit(from, to)) return quantity
  const a = UNIT_FACTORS[unitKey(from)]
  const b = UNIT_FACTORS[unitKey(to)]
  if (!a || !b || a.base !== b.base) return null
  return Math.round(((quantity * a.factor) / b.factor) * 1000) / 1000
}

/** Why a reviewed typed change cannot be saved as it is. */
export type ChangeProblem = 'noAmount' | 'units' | 'noPlace' | 'gone' | 'opened'

/**
 * Food the sentence adds without buying it, so the shopping list keeps its line: leftovers, and the
 * part of a food put somewhere else ("I froze 2 of the 4 chicken breasts" is less here, and some there).
 */
export function notBought(c: ProposedChange, changes: ProposedChange[], inventory: InventoryItem[]): boolean {
  if (c.action !== 'add') return false
  if (c.category === 'leftovers') return true
  return !c.itemId && changes.some((o) => {
    const from = o.action === 'update' && o.itemId ? inventory.find((i) => i.id === o.itemId) : undefined
    if (!from || !c.location || from.location === c.location || o.quantity === null) return false
    if (fold(from.name) !== fold(c.name) && fold(o.canonicalName) !== fold(c.canonicalName)) return false
    // What left is what was put there: "3 left in the freezer, and I bought 6 fresh" is not a part moved.
    if (from.quantity === null || c.quantity === null) return true
    const there = convertQuantity(c.quantity, c.unit, from.unit)
    return there !== null && Math.abs(from.quantity - (convertQuantity(o.quantity, o.unit, from.unit) ?? o.quantity) - there) < 0.01
  })
}

/** The day a package was opened, from how many days ago. */
export function openedDate(daysAgo: number, today: Date = new Date()): string {
  return todayIso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo))
}

/** Several closed packages (3 cans): opening means one of them. Pieces (6 eggs, 8 slices) are one food. */
export function opensOne(item: { quantity: number | null; unit: string | null }): boolean {
  const { quantity, unit } = item
  if (quantity === null || quantity < 2 || !Number.isInteger(quantity) || !unit) return false
  const keys = countUnitKeys(unit)
  return keys.length > 0 && !keys.some((k) => ['pc', 'dozen', 'portion', 'slice', 'bunch', 'head'].includes(k))
}

/**
 * What saving the reviewed typed changes does, change by change in order, and the changes that
 * cannot be saved (shown with a reason before Confirm, never dropped without a word). Adding to an
 * existing item sums compatible quantities, and two changes to one item build on each other.
 */
export function planText(changes: ReviewChange[], inventory: InventoryItem[], today: Date = new Date()): { ops: Operation[]; problems: Map<string, ChangeProblem> } {
  // The items as the earlier changes of this sentence leave them.
  const state = new Map(beforeTries(inventory, changes.filter((c) => c.include)).map((i) => [i.id, { quantity: i.quantity, unit: i.unit }]))
  const ops: Operation[] = []
  const problems = new Map<string, ChangeProblem>()
  for (const c of changes) {
    if (!c.include) continue
    // A change still waiting for its item is held by needsChoice, not here.
    if (!c.itemId && c.action !== 'add') continue
    const existing = c.itemId ? state.get(c.itemId) : undefined
    const opened = c.openedDaysAgo == null ? {} : { openedOn: openedDate(c.openedDaysAgo, today) }
    if (c.itemId && !existing && c.action !== 'add') {
      problems.set(c.key, 'gone')
      continue
    }
    const old = c.action === 'add' && existing && c.replaces === c.itemId ? inventory.find((i) => i.id === c.itemId) : undefined
    if (old) {
      const next = { quantity: c.quantity, unit: c.unit }
      state.set(old.id, next)
      ops.push({ kind: 'update', source: c.key, id: old.id, patch: { ...next, ...newDate(old, opened.openedOn, today) } })
    } else if (c.action === 'add' && c.itemId && existing) {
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
      ops.push({ kind: 'update', source: c.key, id: c.itemId, patch: next, base: existing.quantity })
    } else if (c.action === 'add') {
      ops.push({
        kind: 'add',
        source: c.key,
        item: { name: c.name, canonicalName: c.canonicalName, category: c.category, quantity: c.quantity, unit: c.unit, location: c.location ?? 'fridge', ...(c.own ?? opened) },
      })
    } else if (c.action === 'remove') {
      state.delete(c.itemId!)
      ops.push({ kind: 'remove', source: c.key, id: c.itemId!, ...(c.removedAs ? { as: c.removedAs } : {}) })
    } else if (c.action === 'move') {
      if (!c.location) problems.set(c.key, 'noPlace')
      else ops.push({ kind: 'update', source: c.key, id: c.itemId!, patch: { location: c.location } })
    } else {
      const item = inventory.find((i) => i.id === c.itemId)
      // Opened already: said again, it doesn't get a later date. A correction is made on its page.
      const known = Boolean(item?.openedOn && opened.openedOn && opened.openedOn > item.openedOn)
      if (known && c.quantity === null) {
        problems.set(c.key, 'opened')
        continue
      }
      if (c.openedDaysAgo != null && c.quantity === null && item && opensOne({ ...item, ...existing! })) {
        // One of several cans: the others stay closed, with their date.
        const left = { quantity: existing!.quantity! - 1, unit: existing!.unit }
        state.set(c.itemId!, left)
        ops.push({ kind: 'update', source: c.key, id: item.id, patch: { quantity: left.quantity }, base: existing!.quantity })
        ops.push({ kind: 'add', source: c.key, item: openedOne({ ...item, unit: existing!.unit }, opened.openedOn!, today) })
        continue
      }
      // An amount that was not read never erases the stored one.
      if (c.quantity === null) {
        if (c.openedDaysAgo == null) problems.set(c.key, 'noAmount')
        else ops.push({ kind: 'update', source: c.key, id: c.itemId!, patch: opened })
        continue
      }
      const next = { quantity: c.quantity, unit: c.unit ?? existing!.unit }
      state.set(c.itemId!, next)
      ops.push({ kind: 'update', source: c.key, id: c.itemId!, patch: { ...(c.unit ? next : { quantity: c.quantity }), ...(known ? {} : opened) } })
    }
  }
  return { ops, problems }
}
