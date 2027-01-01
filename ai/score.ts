// Scoring rules for the AI eval (M3 "Done when"). Pure functions, unit-tested in score.test.ts.
import type { ProposedChange, ProposedItem } from '../supabase/functions/_shared/ai/normalize.ts'
import type { Action, Location, PhotoSource, RecipeWish, RemovedAs } from '../supabase/functions/_shared/ai/schemas.ts'

/** One expected change for a typed sentence. */
export type ExpectedChange = {
  action: Action
  /** The inventory item it must point to (remove, move, update, or add to an existing item). */
  item?: string
  /** The app must ask which one of these is meant. */
  ask?: string[]
  /** For a new item: any of these words in its name (accents and case ignored). */
  name?: string[]
  /** Any of these words in the name shown to people (not the English key): the household's language. */
  shown?: string[]
  location?: Location
  quantity?: number
  unit?: string
  /** remove: eaten or used up, or thrown out (2026-12-20). */
  as?: RemovedAs
  /** update or add: opened this many days ago (0: today); left out when nothing was opened (2026-12-23). */
  opened?: number
}

/** A recipe asked for in the sentence: any of these words in the dish, and whether to save it. */
export type ExpectedRecipe = { dish: string[]; save?: boolean }

/** language: the person's; foodLanguage: the household's (default: the same). `recipe`: the
 *  recipe the sentence asks for; without it, the sentence asks for none. */
export type TextCase = {
  id: string
  language: 'en' | 'fr-CA'
  foodLanguage?: 'en' | 'fr-CA'
  text: string
  expect: ExpectedChange[]
  recipe?: ExpectedRecipe
  /** Dishes cooked at home (2026-12-21): each is a list of words, any of which names it. */
  cooked?: string[][]
}

const fold = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const sameUnit = (a: string | null, b: string) => fold(a).replace(/\.$/, '') === fold(b)

/** Accents, case and plural s ignored: “Pommes de terre” names “pomme de terre”. */
const singular = (s: string | null | undefined) => fold(s).replace(/(\p{L})s\b/gu, '$1')

export function nameMatches(words: string[], ...names: (string | null | undefined)[]): boolean {
  return words.some((w) => names.some((n) => singular(n).includes(singular(w))))
}

/** Why the proposed change does not satisfy the expected one, or null when it does. */
export function changeMismatch(want: ExpectedChange, got: ProposedChange): string | null {
  if (got.action !== want.action) return `action ${got.action}, wanted ${want.action}`
  if (want.ask) {
    const asked = new Set(got.candidateIds)
    if (got.itemId || asked.size !== want.ask.length || want.ask.some((id) => !asked.has(id))) {
      return `should ask between ${want.ask.join(', ')}; got item ${got.itemId ?? '-'} candidates [${got.candidateIds.join(', ')}]`
    }
  } else if (want.item) {
    if (got.itemId !== want.item) return `item ${got.itemId ?? '-'}, wanted ${want.item}`
  } else if (want.action === 'add' && got.itemId) {
    return `added to existing item ${got.itemId}, wanted a new item`
  }
  if (want.name && !nameMatches(want.name, got.name, got.canonicalName)) return `name “${got.name}”, wanted ${want.name.join(' / ')}`
  if (want.shown && !nameMatches(want.shown, got.name)) return `name “${got.name}”, wanted it in the household’s language: ${want.shown.join(' / ')}`
  if (want.location && got.location !== want.location) return `place ${got.location ?? '-'}, wanted ${want.location}`
  if (want.quantity !== undefined && got.quantity !== want.quantity) return `quantity ${got.quantity ?? '-'}, wanted ${want.quantity}`
  if (want.unit && !sameUnit(got.unit, want.unit)) return `unit ${got.unit ?? '-'}, wanted ${want.unit}`
  if ((want.opened ?? null) !== (got.openedDaysAgo ?? null)) return `opened ${got.openedDaysAgo ?? '-'} days ago, wanted ${want.opened ?? '-'}`
  if (want.as && got.removedAs !== want.as) return `removed as ${got.removedAs ?? '-'}, wanted ${want.as}`
  return null
}

/** The recipe wish: asked for only when the sentence asks, naming the dish, saved when asked. */
export function recipeMismatch(want: ExpectedRecipe | undefined, got: RecipeWish | null): string | null {
  if (!want) return got ? `extra recipe “${got.dish}”` : null
  if (!got) return `missing recipe ${want.dish[0]}`
  if (!nameMatches(want.dish, got.dish)) return `recipe “${got.dish}”, wanted ${want.dish.join(' / ')}`
  if ((want.save ?? false) !== got.save) return `recipe save ${got.save}, wanted ${want.save ?? false}`
  return null
}

/** Each cooked dish named once, and no other (2026-12-21). */
export function cookedMismatch(want: string[][] | undefined, got: string[]): string | null {
  const left = [...got]
  const problems: string[] = []
  for (const words of want ?? []) {
    const i = left.findIndex((d) => nameMatches(words, d))
    if (i >= 0) left.splice(i, 1)
    else problems.push(`missing cooked ${words[0]}`)
  }
  for (const extra of left) problems.push(`extra cooked “${extra}”`)
  return problems.length ? problems.join('; ') : null
}

/** A sentence passes when every expected change is proposed and nothing else is. */
export function scoreText(expect: ExpectedChange[], got: ProposedChange[]): { pass: boolean; problems: string[] } {
  const left = [...got]
  const problems: string[] = []
  for (const want of expect) {
    const i = left.findIndex((g) => changeMismatch(want, g) === null)
    if (i >= 0) {
      left.splice(i, 1)
      continue
    }
    const closest = Math.max(0, left.findIndex((g) => g.action === want.action))
    const [near] = left.splice(closest, 1)
    problems.push(near ? changeMismatch(want, near)! : `missing ${want.action} ${want.item ?? want.name?.[0] ?? ''}`.trim())
  }
  for (const extra of left) problems.push(`extra ${extra.action} “${extra.name}”`)
  return { pass: problems.length === 0, problems }
}

/** A photo case: up to 4 photos sent together, and the food a person sees in them. */
export type PhotoCase = {
  id: string
  photos: { file: string; location: PhotoSource }[]
  /** location: where the food should go (groceries photos); a wrong place is reported as misplaced.
   *  Empty for a case that only checks a receipt's count: its names are not scored. */
  items: { name: string[]; quantity?: number; location?: Location }[]
  /** Receipts (owner request 2026-12-31): the number of items the receipt prints, which the app's
   *  count must reach (every article, food or not, a line "(2)" counting 2). */
  count?: number
}

export type PhotoScore = {
  correct: number
  flagged: number
  wrong: number
  missed: number
  /** (correct + flagged) / (everything proposed + everything missed). */
  score: number
  /** Of what the AI proposed, the share that is correct or flagged with a question. */
  precision: number
  /** Of the expected food, the share the AI named or asked about. */
  found: number
  /** Correct items put in another place than the expected one (groceries). */
  misplaced: number
  details: string[]
}

/**
 * Pairs proposed items with expected food so that as many as possible are paired (each
 * expected food once). A plain first-come pairing is unfair: “Peanut butter” could take the
 * “trail mix, nut” entry and leave the real trail mix with nothing to match.
 */
function pairUp(edges: number[][], expectedCount: number): (number | null)[] {
  const owner: (number | null)[] = Array(expectedCount).fill(null)
  const tryAssign = (g: number, seen: boolean[]): boolean => {
    for (const e of edges[g]) {
      if (seen[e]) continue
      seen[e] = true
      if (owner[e] === null || tryAssign(owner[e]!, seen)) {
        owner[e] = g
        return true
      }
    }
    return false
  }
  edges.forEach((_, g) => tryAssign(g, Array(expectedCount).fill(false)))
  const pairOf: (number | null)[] = edges.map(() => null)
  owner.forEach((g, e) => {
    if (g !== null) pairOf[g] = e
  })
  return pairOf
}

/**
 * Each proposed item is correct when it names an expected food (each expected food counts
 * once), flagged when it is not but the app asks a question about it, and wrong otherwise.
 * Expected food that nothing names is missed.
 */
export function scorePhotos(expected: PhotoCase['items'], got: ProposedItem[]): PhotoScore {
  // Items without a question are paired first, so a question never takes food a plain answer named.
  const order = got.map((_, i) => i).sort((a, b) => Number(!!got[a].question) - Number(!!got[b].question))
  const edges = order.map((i) => {
    const g = got[i]
    // Plain names first: an entry named outright is preferred to one only in the choices.
    const named = expected.flatMap((e, k) => (nameMatches(e.name, g.name, g.canonicalName) ? [k] : []))
    const chosen = expected.flatMap((e, k) => (!named.includes(k) && nameMatches(e.name, ...g.choices) ? [k] : []))
    return [...named, ...chosen]
  })
  const pairs = pairUp(edges, expected.length)
  const pairOf = new Map(order.map((i, n) => [i, pairs[n]]))
  const s: PhotoScore = { correct: 0, flagged: 0, wrong: 0, missed: 0, score: 0, precision: 0, found: 0, misplaced: 0, details: [] }
  const found = new Set<number>()
  got.forEach((g, i) => {
    const e = pairOf.get(i) ?? null
    if (e !== null) found.add(e)
    if (e !== null && (!g.question || nameMatches(expected[e].name, g.name, g.canonicalName))) {
      s.correct++
      const want = expected[e].location
      if (want && g.location !== want) {
        s.misplaced++
        s.details.push(`✓ ${g.name} (place ${g.location}, wanted ${want})`)
      } else s.details.push(`✓ ${g.name}`)
    } else if (g.question) {
      s.flagged++
      s.details.push(`? ${g.name} — ${g.question}`)
    } else {
      s.wrong++
      s.details.push(`✗ ${g.name}`)
    }
  })
  expected.forEach((e, k) => {
    if (found.has(k)) return
    s.missed++
    s.details.push(`missed ${e.name[0]}`)
  })
  const total = got.length + s.missed
  s.score = total === 0 ? 1 : (s.correct + s.flagged) / total
  s.precision = got.length === 0 ? 1 : (s.correct + s.flagged) / got.length
  s.found = expected.length === 0 ? 1 : found.size / expected.length
  return s
}

/** Ask about the recipe (2026-12-19): the answer names one of `any` (accents and case ignored),
 *  none of `none`, is in the asked language, short, and plain text. */
export type AskCase = { id: string; language: 'en' | 'fr-CA'; recipe: string; question: string; diet?: string; expect: { any: string[]; none?: string[] } }

const FRENCH = /\b(vous|votre|vos|le|la|les|des|est|avec|pour)\b/
const ENGLISH = /\b(you|your|the|with|for|is|and)\b/
export const ASK_MAX_CHARS = 800

/** True when `phrase` appears in `text` other than right after a negation: "do not use the sour
 *  cream" does not say to use it (both already folded). */
export function says(text: string, phrase: string): boolean {
  const negated = /(\bnot|n['’]t|\bnever|\bno|\bpas|\bjamais|\bni)\s+$/
  for (let at = text.indexOf(phrase); at >= 0; at = text.indexOf(phrase, at + 1)) {
    if (!negated.test(text.slice(Math.max(0, at - 12), at))) return true
  }
  return false
}

export function scoreAnswer(expect: AskCase['expect'], language: AskCase['language'], answer: string): string[] {
  const text = fold(answer)
  const problems: string[] = []
  if (!expect.any.some((w) => text.includes(fold(w)))) problems.push(`names none of ${expect.any.join(', ')}`)
  const bad = (expect.none ?? []).filter((w) => says(text, fold(w)))
  if (bad.length) problems.push(`says ${bad.join(', ')}`)
  if (!(language === 'fr-CA' ? FRENCH : ENGLISH).test(text)) problems.push(`not in ${language}`)
  if (answer.length > ASK_MAX_CHARS) problems.push(`too long (${answer.length} characters)`)
  if (/\*\*|^#|`/m.test(answer)) problems.push('Markdown')
  return problems
}
