// A receipt photographed in parts (owner request 2027-01-01): a line cut by the edge of one photo
// is often whole in the next part. This finds the cut lines another part really holds, so each is
// counted and listed once. Shared by the app (apps/web/src/lib/receiptCount.ts) and the AI eval, so
// both add up the same way. No imports: the app's build reads this file too.

export type Edge = 'top' | 'bottom'
/** A line as read on one photo: food (with its simple name) or a line that isn't food. */
export type ReceiptLine = { photo: number; name: string; canonicalName?: string; edge?: Edge }

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/œ/g, 'oe').trim()
const words = (s: string) => new Set(fold(s).replace(/[^\p{L}\p{N}%]+/gu, ' ').split(' ').filter(Boolean))
const within = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every((w) => b.has(w))

/** The same article: the same name or simple name, or one name's words all in the other's ("Juice", "Orange juice"). */
export function sameArticle(a: ReceiptLine, b: ReceiptLine): boolean {
  if (fold(a.name) === fold(b.name)) return true
  if (a.canonicalName && b.canonicalName && fold(a.canonicalName) === fold(b.canonicalName)) return true
  const [wa, wb] = [words(a.name), words(b.name)]
  return within(wa, wb) || within(wb, wa)
}

/**
 * The cut lines to leave out: a line cut by the photo's edge whose neighbouring part (the next photo
 * for a cut at the bottom, the one before for the top) is a receipt photo whose reading holds the
 * same article whole. When both halves are cut, the one at the bottom of the earlier photo stays. A
 * cut line nothing else holds always stays: a visible duplicate can be removed, a missing line can't.
 */
export function cutLinesHeldElsewhere<T extends ReceiptLine>(lines: readonly T[], receiptPhotos: ReadonlySet<number>): Set<T> {
  const left = new Set<T>()
  for (const line of lines) {
    if (!line.edge || !receiptPhotos.has(line.photo)) continue
    const next = line.edge === 'bottom' ? line.photo + 1 : line.photo - 1
    if (!receiptPhotos.has(next)) continue
    const facing: Edge = line.edge === 'bottom' ? 'top' : 'bottom'
    const twins = lines.filter((o) => o !== line && o.photo === next && !left.has(o) && sameArticle(line, o))
    if (twins.some((o) => o.edge !== facing) || (line.edge === 'top' && twins.length > 0)) left.add(line)
  }
  return left
}
