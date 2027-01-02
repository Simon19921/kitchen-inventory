// Which lines of a receipt photographed in parts are the same line read twice (owner requests
// 2026-12-31 and 2027-01-01): the review list (apps/web/src/lib/proposals.ts), the count beside it
// (receiptCount.ts) and the AI eval all pair lines here, the same way. No imports: the app's build
// reads this file too.
//
// A whole line read in two photos where they overlap is one line. A line cut where two photos meet,
// that the other photo holds, counts once too, but the list keeps it as its own row unless the two
// readings are the same (name, place, amount and price): no food read is left out of the inventory,
// and the person unticks the less complete one.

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
  // Food first, so that a whole food line goes to the cut food line before a line that isn't food;
  // then photo by photo, whatever order the photos were read in (a second try comes last), so that
  // the earlier photo's half of a line cut in both stands. A line that holds one isn't held itself.
  for (const line of [...lines].sort((a, b) => Number(a.kind === 'other') - Number(b.kind === 'other') || a.photo - b.photo)) {
    if (!line.edge || !receiptPhotos.has(line.photo) || held.has(line) || holders.has(line)) continue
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

/** The same line read twice: the same name, place, amount and price. */
function sameLine(a: FoodLine, b: FoodLine): boolean {
  return fold(a.name) === fold(b.name) && a.location === b.location && (a.quantity ?? null) === (b.quantity ?? null) && (a.unit ?? null) === (b.unit ?? null) && a.price?.amount === b.price?.amount
}

/**
 * The food lines of a receipt read twice. `overlaps`: a line that another line already stands for
 * (left out of the list and the count); `apart`: a cut line that another part holds but that reads
 * differently (its own row in the list, left out of the count); `held`: each cut line with its holder.
 * A line stands for at most one line of every other photo, and a line that holds a cut line can't
 * also stand for another line of that photo. Of two identical readings, the later one in `food` is
 * left out, so that a second try never drops a row already listed. Lines in reading order.
 */
export function pairReceiptLines<T extends FoodLine>(food: readonly T[], receiptPhotos: ReadonlySet<number>): { overlaps: Set<T>; apart: Set<T>; held: Map<T, T> } {
  const lines = food.filter((f) => receiptPhotos.has(f.photo))
  const held = heldCutLines(lines, [], receiptPhotos) as Map<T, T>
  const overlaps = new Set<T>()
  const apart = new Set<T>()
  // The photo each line already stands for a line of.
  const standsFor = new Map<T, number>()
  for (const [cut, holder] of held) {
    if (sameLine(cut, holder)) {
      const [keep, drop] = lines.indexOf(cut) < lines.indexOf(holder) ? [cut, holder] : [holder, cut]
      overlaps.add(drop)
      standsFor.set(keep, drop.photo)
    } else {
      apart.add(cut)
      standsFor.set(holder, cut.photo)
    }
  }
  const kept: { line: T; matched: Set<number> }[] = []
  for (const line of lines) {
    if (overlaps.has(line) || apart.has(line)) continue
    const twin = kept.find(
      (k) => k.line.photo !== line.photo && !k.matched.has(line.photo) && standsFor.get(k.line) !== line.photo && standsFor.get(line) !== k.line.photo && sameLine(k.line, line),
    )
    if (twin) {
      twin.matched.add(line.photo)
      overlaps.add(line)
    } else kept.push({ line, matched: new Set(standsFor.has(line) ? [standsFor.get(line)!] : []) })
  }
  return { overlaps, apart, held }
}

/**
 * The items on a receipt: food and the rest, each line for its units, with the lines read twice
 * counted once (`pairReceiptLines` for food; for the rest, a cut line held elsewhere, or the same
 * name and units in two photos).
 */
export function countReceipt(food: readonly FoodLine[], others: readonly OtherLine[], receiptPhotos: ReadonlySet<number>): { total: number; food: number; others: OtherLine[]; held: Map<FoodLine | OtherLine, FoodLine | OtherLine> } {
  const onReceipt = food.filter((f) => receiptPhotos.has(f.photo))
  const other = others.filter((o) => receiptPhotos.has(o.photo))
  const held = heldCutLines(onReceipt, other, receiptPhotos)
  const pairs = pairReceiptLines(onReceipt, receiptPhotos)
  const foodUnits = onReceipt.filter((f) => !pairs.overlaps.has(f) && !pairs.apart.has(f)).reduce((n, f) => n + (f.units ?? 1), 0)
  const kept: { line: OtherLine; matched: Set<number> }[] = []
  for (const line of [...other].sort((a, b) => a.photo - b.photo)) {
    if (held.has(line)) continue
    const twin = kept.find((k) => k.line.photo !== line.photo && !k.matched.has(line.photo) && fold(k.line.name) === fold(line.name) && k.line.units === line.units)
    if (twin) twin.matched.add(line.photo)
    else kept.push({ line, matched: new Set() })
  }
  const keptOthers = kept.map((k) => k.line)
  return { total: foodUnits + keptOthers.reduce((n, o) => n + o.units, 0), food: foodUnits, others: keptOthers, held }
}
