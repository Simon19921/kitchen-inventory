// How many items a receipt photographed in parts holds (owner requests 2026-12-31 and 2027-01-01),
// to compare with the count it prints. Shared by the app (apps/web/src/lib/receiptCount.ts) and the
// AI eval, so both add up the same way. No imports: the app's build reads this file too.
//
// Only the count uses it: the review list keeps every line, so no food read is ever left out of the
// inventory (a line counted once here can show twice in the list, and the person unticks one).

export type Edge = 'top' | 'bottom'
/** A food line as read on one photo, in reading order. */
export type FoodLine = {
  photo: number
  name: string
  canonicalName?: string
  edge?: Edge
  units?: number
  location?: string
  quantity?: number | null
  unit?: string | null
  price?: { amount: number }
}
/** A line that isn't food, as read on one photo, in reading order. */
export type OtherLine = { photo: number; name: string; units: number; edge?: Edge }

/** Only the lines this close to the join can be the other half of a cut line. */
const NEAR_JOIN = 3

/** The app's pâté mark (apps/web/src/lib/shelfLife.ts markPate, copied: this file has no imports),
 *  so that "Pâté" is never "Pâte" (dough) or "Pâtes" (pasta). A test checks that the two agree. */
export const markPate = (s: string) => s.normalize('NFC').replace(/(p[âa]t)é/gi, '$1ee').replace(/\bpate\s*$/i, 'patee')
const fold = (s: string) => markPate(s).toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim()
const words = (s: string) => new Set(fold(s).replace(/[^\p{L}\p{N}%]+/gu, ' ').split(' ').filter(Boolean))
const within = (a: Set<string>, b: Set<string>) => a.size > 0 && [...a].every((w) => b.has(w))

/**
 * Two food lines are the same article when their names are the same, or when they share the simple
 * name and one name's words are all in the other's ("Juice", "Orange juice"), as two sightings of one
 * object are matched elsewhere in the app. Different simple names ("beef", "ground beef"), or two
 * prices that differ, are two articles.
 */
export function sameFood(a: FoodLine, b: FoodLine): boolean {
  if (a.price && b.price && a.price.amount !== b.price.amount) return false
  if (a.canonicalName && b.canonicalName && fold(a.canonicalName) !== fold(b.canonicalName)) return false
  if (fold(a.name) === fold(b.name)) return true
  if (!a.canonicalName || !b.canonicalName) return false
  const [wa, wb] = [words(a.name), words(b.name)]
  return within(wa, wb) || within(wb, wa)
}

/** A cut line that isn't food and a line: the same name, or a food line whose name holds all its words (a drink read as not food: "Juice" in "Orange juice"). */
function sameOther(o: OtherLine, b: Line): boolean {
  if (fold(o.name) === fold(b.name)) return true
  return b.kind === 'food' && within(words(o.name), words(b.name))
}

type Line = ({ kind: 'food' } & FoodLine) | ({ kind: 'other' } & OtherLine)

/** The lines of photo `photo` nearest its top or bottom edge, food and the rest counted apart. */
function nearEdge(lines: Line[], photo: number, edge: Edge): Line[] {
  return (['food', 'other'] as const).flatMap((kind) => {
    const here = lines.filter((l) => l.photo === photo && l.kind === kind)
    return edge === 'top' ? here.slice(0, NEAR_JOIN) : here.slice(-NEAR_JOIN)
  })
}

/**
 * The cut lines that another part holds whole, each with the line that holds it. A cut line's other
 * half is looked for among the lines nearest the join in the neighbouring receipt photo; each line
 * holds one cut line at most. A cut food line is held only by a food line; a cut line that isn't food
 * by either (a drink read as not food), and a cut line read both ways goes with its food reading.
 * When both halves are cut, the earlier photo's stands.
 */
export function heldCutLines(food: readonly FoodLine[], others: readonly OtherLine[], receiptPhotos: ReadonlySet<number>): Map<FoodLine | OtherLine, FoodLine | OtherLine> {
  const lines: Line[] = [...food.map((f) => ({ ...f, kind: 'food' as const, of: f })), ...others.map((o) => ({ ...o, kind: 'other' as const, of: o }))]
  const source = new Map<Line, FoodLine | OtherLine>(lines.map((l) => [l, (l as Line & { of: FoodLine | OtherLine }).of]))
  const held = new Map<Line, Line>()
  const holders = new Set<Line>()
  // Food first, so that a whole food line goes to the cut food line before a line that isn't food.
  for (const line of [...lines].sort((a, b) => Number(a.kind === 'other') - Number(b.kind === 'other'))) {
    if (!line.edge || !receiptPhotos.has(line.photo) || held.has(line)) continue
    // One cut line read both as food and as not food: held with the food line, by the same holder.
    const asFood = line.kind === 'other' && [...held].find(([c]) => c.kind === 'food' && c.photo === line.photo && c.edge === line.edge && fold(c.name) === fold(line.name))
    if (asFood) {
      held.set(line, asFood[1])
      continue
    }
    const next = line.edge === 'bottom' ? line.photo + 1 : line.photo - 1
    if (!receiptPhotos.has(next)) continue
    const facing: Edge = line.edge === 'bottom' ? 'top' : 'bottom'
    const fits = (o: Line) =>
      !holders.has(o) && !held.has(o) && (line.kind === 'food' ? o.kind === 'food' && sameFood(line, o) : sameOther(line, o))
    const near = nearEdge(lines, next, facing).filter(fits)
    // A whole line holds it; a line cut at the same join holds it only from the later photo's side.
    const holder = near.find((o) => !o.edge) ?? (line.edge === 'top' ? near.find((o) => o.edge === facing) : undefined)
    if (!holder) continue
    held.set(line, holder)
    holders.add(holder)
  }
  return new Map([...held].map(([c, h]) => [source.get(c)!, source.get(h)!]))
}

/**
 * The items on a receipt: food and the rest, each line for its units. A cut line another part holds
 * counts once; a whole line read in two photos where they overlap (same name, place, amount and price)
 * counts once, and a line that holds a cut line can't also stand for another line of that photo.
 */
export function countReceipt(food: readonly FoodLine[], others: readonly OtherLine[], receiptPhotos: ReadonlySet<number>): { total: number; food: number; others: OtherLine[]; held: Map<FoodLine | OtherLine, FoodLine | OtherLine> } {
  const onReceipt = food.filter((f) => receiptPhotos.has(f.photo))
  const other = others.filter((o) => receiptPhotos.has(o.photo))
  const held = heldCutLines(onReceipt, other, receiptPhotos)
  // The photo each holder already stands for a line of.
  const standsFor = new Map<FoodLine | OtherLine, number>([...held].map(([cut, holder]) => [holder, cut.photo]))
  const once = <T extends FoodLine | OtherLine>(lines: T[], same: (a: T, b: T) => boolean): T[] => {
    const kept: { line: T; matched: Set<number> }[] = []
    for (const line of [...lines].sort((a, b) => a.photo - b.photo)) {
      if (held.has(line)) continue
      const twin = kept.find(
        (k) => k.line.photo !== line.photo && !k.matched.has(line.photo) && standsFor.get(line) !== k.line.photo && standsFor.get(k.line) !== line.photo && fold(k.line.name) === fold(line.name) && same(k.line, line),
      )
      if (twin) twin.matched.add(line.photo)
      else kept.push({ line, matched: new Set() })
    }
    return kept.map((k) => k.line)
  }
  const keptFood = once(onReceipt, (a, b) => a.location === b.location && (a.quantity ?? null) === (b.quantity ?? null) && (a.unit ?? null) === (b.unit ?? null) && a.price?.amount === b.price?.amount)
  const keptOthers = once(other, (a, b) => a.units === b.units)
  const foodUnits = keptFood.reduce((n, f) => n + (f.units ?? 1), 0)
  return { total: foodUnits + keptOthers.reduce((n, o) => n + o.units, 0), food: foodUnits, others: keptOthers, held }
}
