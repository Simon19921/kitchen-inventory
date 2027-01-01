import { countReceipt } from '../../../../supabase/functions/_shared/ai/receiptLines'
import { receiptOverlaps } from './proposals'
import type { ProposedItem, ReceiptRead } from '../services/types'

/**
 * The items bought on a receipt, to compare with the count it prints (owner request 2026-12-31).
 * The list below shows each food once; this counts every article, a line "(2)" twice, and what
 * isn't food too, as the receipt's own count does.
 */
export type ReceiptTally = {
  /** Every article read: food and the rest. */
  total: number
  /** What isn't food, as read: counted, never added to the inventory. */
  others: { name: string; units: number }[]
  /** The number of items the receipt prints, when a photo showed it. */
  printed: number | null
  /** Food lines cut where two photos meet and read again whole: counted once, maybe listed twice. */
  cutTwice: string[]
}

/**
 * `read`: the items as the AI gave them, before any change on the review; `receipts`: what each
 * receipt photo said besides its food. A receipt taken in parts counts once a line read in two of
 * them, whole or cut where they meet (supabase/functions/_shared/ai/receiptLines.ts, shared with the
 * AI eval). The list itself keeps every line. Null when no photo is a receipt.
 */
export function receiptTally(read: ProposedItem[], receiptPhotos: ReadonlySet<number>, receipts: Record<number, ReceiptRead | undefined>): ReceiptTally | null {
  if (receiptPhotos.size === 0) return null
  const others = Object.entries(receipts).flatMap(([n, r]) => (r?.others ?? []).map((o) => ({ ...o, photo: Number(n) })))
  const bought = read.filter((i) => i.bought)
  const count = countReceipt(bought, others, receiptPhotos)
  // The list keeps both readings of a cut line, unless they were one whole line read twice.
  const notListed = receiptOverlaps(read, receiptPhotos)
  const listed = new Set<unknown>(bought.filter((i) => !notListed.has(i)))
  const cutTwice = [...count.held]
    .filter(([cut, whole]) => listed.has(cut) && listed.has(whole))
    .map(([cut, whole]) => (cut.name === whole.name ? whole.name : `${cut.name} / ${whole.name}`))
  let printed: number | null = null
  // Printed once, at the bottom: the last photo that shows it.
  for (const photo of [...receiptPhotos].sort((a, b) => a - b)) printed = receipts[photo]?.printed ?? printed
  return { total: count.total, others: count.others.map(({ name, units }) => ({ name, units })), printed, cutTwice }
}
