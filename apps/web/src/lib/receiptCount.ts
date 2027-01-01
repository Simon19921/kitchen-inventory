import { cutAtJoin, fold, receiptOverlaps } from './proposals'
import type { ProposedItem, ReceiptRead } from '../services/types'

/**
 * The items bought on a receipt, to compare with the count it prints (owner request 2026-12-31).
 * The list below shows each food once; this counts every article, a line "(2)" twice, and what
 * isn't food (diapers) too, as the receipt's own count does.
 */
export type ReceiptTally = {
  /** Every article read: food and the rest. */
  total: number
  /** What isn't food, as read (a line cut where two parts meet once, from the part that has it whole): counted, never added to the inventory. */
  others: { name: string; units: number }[]
  /** The number of items the receipt prints, when a photo showed it. */
  printed: number | null
}

/**
 * `read`: the items as the AI gave them, before any change on the review; `receipts`: what each
 * receipt photo said besides its food. A receipt taken in parts counts a line where they overlap
 * once, as the list does. Null when no photo is a receipt.
 */
export function receiptTally(read: ProposedItem[], receiptPhotos: ReadonlySet<number>, receipts: Record<number, ReceiptRead | undefined>): ReceiptTally | null {
  if (receiptPhotos.size === 0) return null
  const overlaps = receiptOverlaps(read, receiptPhotos)
  const food = read.filter((i) => i.bought && receiptPhotos.has(i.photo) && !overlaps.has(i)).reduce((n, i) => n + (i.units ?? 1), 0)
  // The same line in two photos is where they overlap; each line stands for at most one line of every other photo.
  const others: (ReceiptRead['others'][number] & { photo: number; matched: Set<number> })[] = []
  let printed: number | null = null
  for (const photo of [...receiptPhotos].sort((a, b) => a - b)) {
    const r = receipts[photo]
    if (!r) continue
    // Printed once, at the bottom: the last photo that shows it.
    printed = r.printed ?? printed
    for (const line of r.others) {
      if (cutAtJoin({ ...line, photo }, receiptPhotos)) continue
      const twin = others.find((o) => o.photo !== photo && !o.matched.has(photo) && fold(o.name) === fold(line.name) && o.units === line.units)
      if (twin) twin.matched.add(photo)
      else others.push({ ...line, photo, matched: new Set() })
    }
  }
  const otherUnits = others.reduce((n, o) => n + o.units, 0)
  return { total: food + otherUnits, others: others.map(({ name, units }) => ({ name, units })), printed }
}
