// After a groceries photo (owner idea, 2026-12-18): the shopping list lines that name food just
// bought, to tick them off. A line matches when every word of it (amounts and units aside) is in
// the bought food's name: "Milk" or "Lait 2 %" match "Milk 2%" bought, but "Cream cheese" on the
// list doesn't match "Cheese" bought. The AI's English name is checked too.
import type { ShoppingItem } from '../services/types'
import { normalizeFoodName } from './shelfLife'

const UNIT = /^(\d.*|l|ml|g|kg|lb|lbs|oz|x|pack|paquet|dozen|douzaine|format|de|of|d|du|des|la|le|the|a)$/

function core(name: string): string[] {
  return normalizeFoodName(name)
    .split(' ')
    .filter((w) => w && !UNIT.test(w))
}

/** The unchecked lines that the bought food covers. */
export function boughtLines(list: readonly ShoppingItem[], bought: readonly { name: string; canonicalName?: string | null }[]): ShoppingItem[] {
  const names = bought.flatMap((b) => [b.name, b.canonicalName ?? '']).filter(Boolean).map((n) => new Set(core(n)))
  return list.filter((line) => {
    if (line.checked) return false
    const words = core(line.name)
    return words.length > 0 && names.some((n) => words.every((w) => n.has(w)))
  })
}
