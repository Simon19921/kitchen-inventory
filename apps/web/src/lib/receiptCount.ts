import { fold, receiptOverlaps } from './proposals'
import { cutLinesHeldElsewhere, type ReceiptLine } from '../../../../supabase/functions/_shared/ai/receiptLines'
import type { ProposedItem, ReceiptRead } from '../services/types'

/**
 * The items bought on a receipt, to compare with the count it prints (owner request 2026-12-31).
 * The list below shows each food once; this counts every article, a line "(2)" twice, and what
 * isn't food too, as the receipt's own count does.
 */
export type ReceiptTally = {
  /** Every article read: food and the rest. */
  total: number
  /** What isn't food, as read (a line cut where two parts meet once, from the part that has it whole): counted, never added to the inventory. */
  others: { name: string; units: number }[]
  /** The number of items the receipt prints, when a photo showed it. */
  printed: number | null
}

/** A receipt line that isn't food, with the photo it was read on. */
export type OtherLine = ReceiptLine & { units: number }

/** The lines that aren't food of every receipt photo read, each with its photo. */
export function othersOf(receipts: Record<number, ReceiptRead | undefined>): OtherLine[] {
  return Object.entries(receipts).flatMap(([n, r]) => (r?.others ?? []).map((o) => ({ ...o, photo: Number(n) })))
}

/**
 * What was read, less the receipt lines cut where two parts meet and held whole by the other part
 * (2027-01-01): they are not in the list, so the photo report and Look again don't name them.
 */
export function shownRead(read: ProposedItem[], receiptPhotos: ReadonlySet<number>, receipts: Record<number, ReceiptRead | undefined>): ProposedItem[] {
  if (receiptPhotos.size === 0) return read
  const others = othersOf(receipts)
  const cut = cutLinesHeldElsewhere<ReceiptLine>([...read.filter((i) => i.bought && receiptPhotos.has(i.photo)), ...others], receiptPhotos)
  return read.filter((i) => !cut.has(i))
}

/**
 * `read`: the items as the AI gave them, before any change on the review; `receipts`: what each
 * receipt photo said besides its food. A receipt taken in parts counts a line where they overlap
 * once, as the list does. Null when no photo is a receipt.
 */
export function receiptTally(read: ProposedItem[], receiptPhotos: ReadonlySet<number>, receipts: Record<number, ReceiptRead | undefined>): ReceiptTally | null {
  if (receiptPhotos.size === 0) return null
  const others = othersOf(receipts).filter((o) => receiptPhotos.has(o.photo))
  const overlaps = receiptOverlaps(read, receiptPhotos, others)
  const food = read.filter((i) => i.bought && receiptPhotos.has(i.photo) && !overlaps.has(i)).reduce((n, i) => n + (i.units ?? 1), 0)
  const cut = cutLinesHeldElsewhere<ReceiptLine>([...read.filter((i) => i.bought && receiptPhotos.has(i.photo)), ...others], receiptPhotos)
  // A whole line in two photos is where they overlap; each line stands for at most one line of every other photo.
  const kept: (OtherLine & { matched: Set<number> })[] = []
  for (const line of [...others].sort((a, b) => a.photo - b.photo)) {
    if (cut.has(line)) continue
    const twin = kept.find((o) => o.photo !== line.photo && !o.matched.has(line.photo) && fold(o.name) === fold(line.name) && o.units === line.units)
    if (twin) twin.matched.add(line.photo)
    else kept.push({ ...line, matched: new Set() })
  }
  let printed: number | null = null
  // Printed once, at the bottom: the last photo that shows it.
  for (const photo of [...receiptPhotos].sort((a, b) => a - b)) printed = receipts[photo]?.printed ?? printed
  const otherUnits = kept.reduce((n, o) => n + o.units, 0)
  return { total: food + otherUnits, others: kept.map(({ name, units }) => ({ name, units })), printed }
}
