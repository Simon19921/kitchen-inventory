// The scan report (owner request 2026-12-23): what was found in each photo, and food the person
// adds because they can see it in a photo and the AI didn't list it.
import type { Category, InventoryItem, ItemLocation, PhotoSource, ProposedItem } from '../services/types'
import { guessCategory } from './guessCategory'
import { changeReviewed, fold, type ReviewItem } from './proposals'

/** One food in a photo: its name now, and whether it is still ticked in the list below. */
export type FoundFood = { name: string; ticked: boolean }

/**
 * What was found in photo `n`: every food read there, under the name it has now in the review. A
 * food seen in two photos is one row of the list, but shows under both.
 */
export function foundIn(n: number, read: ProposedItem[], rows: ReviewItem[]): FoundFood[] {
  const found = new Map<string, FoundFood>()
  const add = (f: FoundFood) => {
    if (!found.has(fold(f.name))) found.set(fold(f.name), f)
  }
  for (const item of read.filter((i) => i.photo === n)) {
    const same = rows.filter((r) => r.readAs && fold(r.readAs) === fold(item.name))
    const row = same.find((r) => r.photo === n) ?? same[0]
    add(row ? { name: row.name, ticked: row.include } : { name: item.name, ticked: true })
  }
  for (const r of rows) if (r.added === 'hand' && r.photo === n) add({ name: r.name, ticked: r.include })
  return [...found.values()]
}

/** The names to tell the AI when it looks at photo `n` again: as it read them, and as they are now. */
export function listedIn(n: number, read: ProposedItem[], rows: ReviewItem[]): string[] {
  const names = [...read.filter((i) => i.photo === n).map((i) => i.name), ...foundIn(n, read, rows).map((f) => f.name)]
  return [...new Map(names.filter((x) => x.trim()).map((x) => [fold(x), x.trim().slice(0, 120)])).values()].slice(0, 100)
}

const PANTRY = new Set<Category>(['grains', 'canned', 'condiments', 'snacks', 'bakery'])

/**
 * Food typed for photo `n`. Already in the list, in that place: that row is ticked again instead of
 * a second one. New: a row that needs no answer, which updates the same food in the inventory.
 */
export function addByHand(rows: ReviewItem[], name: string, n: number, source: PhotoSource, inventory: InventoryItem[], key: string): { items: ReviewItem[]; added: boolean } {
  const category = guessCategory(name) ?? 'other'
  const bought = source === 'groceries' || source === 'receipt'
  const location: ItemLocation = !bought ? source : category === 'frozen' ? 'freezer' : PANTRY.has(category) ? 'pantry' : 'fridge'
  const there = rows.find((r) => fold(r.name) === fold(name) && r.location === location)
  if (there) return { items: rows.map((r) => (r === there ? { ...r, include: true, answered: true } : r)), added: false }
  const blank: ReviewItem = {
    key, name: '', canonicalName: name.toLowerCase(), category, quantity: null, unit: null, location, confidence: 1, couldFreeze: false,
    question: null, choices: [], matchId: null, photo: n, include: true, answered: true, added: 'hand', ...(bought ? { bought: true } : {}),
  }
  const taken = new Set(rows.flatMap((r) => (r.include && r.matchId ? [r.matchId] : [])))
  // Named like a rename, so that it finds the inventory's own item.
  return { items: [...rows, changeReviewed(blank, { name }, inventory, taken)], added: true }
}
