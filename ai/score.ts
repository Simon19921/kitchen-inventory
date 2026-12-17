// Scoring rules for the AI eval (M3 "Done when"). Pure functions, unit-tested in score.test.ts.
import type { ProposedChange, ProposedItem } from '../supabase/functions/_shared/ai/normalize.ts'
import type { Action, Location } from '../supabase/functions/_shared/ai/schemas.ts'

/** One expected change for a typed sentence. */
export type ExpectedChange = {
  action: Action
  /** The inventory item it must point to (remove, move, update, or add to an existing item). */
  item?: string
  /** The app must ask which one of these is meant. */
  ask?: string[]
  /** For a new item: any of these words in its name (accents and case ignored). */
  name?: string[]
  location?: Location
  quantity?: number
  unit?: string
}

export type TextCase = { id: string; language: 'en' | 'fr-CA'; text: string; expect: ExpectedChange[] }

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
  if (want.location && got.location !== want.location) return `place ${got.location ?? '-'}, wanted ${want.location}`
  if (want.quantity !== undefined && got.quantity !== want.quantity) return `quantity ${got.quantity ?? '-'}, wanted ${want.quantity}`
  if (want.unit && !sameUnit(got.unit, want.unit)) return `unit ${got.unit ?? '-'}, wanted ${want.unit}`
  return null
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
  photos: { file: string; location: Location }[]
  items: { name: string[]; quantity?: number }[]
}

export type PhotoScore = {
  correct: number
  flagged: number
  wrong: number
  missed: number
  /** (correct + flagged) / (everything proposed + everything missed). */
  score: number
  details: string[]
}

/**
 * Each proposed item is correct when it names an expected food (each expected food counts
 * once), flagged when it is not but the app asks a question about it, and wrong otherwise.
 * Expected food that nothing names is missed.
 */
export function scorePhotos(expected: PhotoCase['items'], got: ProposedItem[]): PhotoScore {
  const open = expected.map((e) => ({ ...e, found: false }))
  const s: PhotoScore = { correct: 0, flagged: 0, wrong: 0, missed: 0, score: 0, details: [] }
  for (const g of got) {
    const hit = open.find((e) => !e.found && nameMatches(e.name, g.name, g.canonicalName, ...g.choices))
    if (hit && (!g.question || nameMatches(hit.name, g.name, g.canonicalName))) {
      hit.found = true
      s.correct++
      s.details.push(`✓ ${g.name}`)
    } else if (g.question) {
      if (hit) hit.found = true
      s.flagged++
      s.details.push(`? ${g.name} — ${g.question}`)
    } else {
      s.wrong++
      s.details.push(`✗ ${g.name}`)
    }
  }
  for (const e of open.filter((x) => !x.found)) {
    s.missed++
    s.details.push(`missed ${e.name[0]}`)
  }
  const total = got.length + s.missed
  s.score = total === 0 ? 1 : (s.correct + s.flagged) / total
  return s
}
