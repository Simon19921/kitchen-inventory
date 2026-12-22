// After a groceries photo (owner idea, 2026-12-18): the shopping list lines that name food just
// bought, to tick them off. A line matches when every word of it (amounts and units aside) is in
// the bought food's name: "Milk" or "Lait 2 %" match "Milk 2%" bought, but "Cream cheese" on the
// list doesn't match "Cheese" bought. The AI's English name is checked too. Two names the food table
// knows as different foods don't match ("Butter" isn't "Peanut butter"), but a cut is still its meat.
import type { ShoppingItem } from '../services/types'
import { findFood, normalizeFoodName } from './shelfLife'

const UNIT = /^(\d.*|l|ml|g|kg|lb|lbs|oz|x|pack|paquet|dozen|douzaine|format|de|of|d|du|des|la|le|the|a)$/

function core(name: string): string[] {
  return normalizeFoodName(name)
    .split(' ')
    .filter((w) => w && !UNIT.test(w))
}

type Food = NonNullable<ReturnType<typeof findFood>>

/** Foods the table keeps apart for their dates, though one is just a more precise name for the other. */
const FAMILIES = [
  ['cheese', 'shredded cheese'],
  ['coffee cream', 'whipping cream'],
  ['juice', 'orange juice'],
  ['tomato', 'cherry tomato'],
]
const sameKind = (a: Food, b: Food) =>
  a === b || (a.aisle === 'meat' && b.aisle === 'meat') || FAMILIES.some((f) => f.includes(a.names[0]) && f.includes(b.names[0]))

/** The unchecked lines that the bought food covers. */
export function boughtLines(list: readonly ShoppingItem[], bought: readonly { name: string; canonicalName?: string | null }[]): ShoppingItem[] {
  const items = bought.map((b) => {
    const names = [b.name, b.canonicalName ?? ''].filter(Boolean)
    // Either name may tell the food: in "Yogourts à la vanille" the table reads vanilla, in the English name yogurt.
    return { words: names.map((n) => new Set(core(n))), foods: names.map((n) => findFood(n)).filter((f) => f !== null) }
  })
  return list.filter((line) => {
    if (line.checked) return false
    const words = core(line.name)
    const food = findFood(line.name)
    return words.length > 0 && items.some((i) => i.words.some((n) => words.every((w) => n.has(w))) && !(food && i.foods.length && !i.foods.some((f) => sameKind(f, food))))
  })
}
