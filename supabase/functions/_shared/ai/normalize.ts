// Turns raw model output into what the app shows on the review screen. The model's ids are
// never trusted: every id must exist in the household's inventory. Low confidence always
// produces a question (Development Plan section 5: below 0.6).
import type { InventoryContextItem } from './provider.ts'
import type { Action, Category, ChangeOut, DetectedItemOut, Language, Location } from './schemas.ts'

export const QUESTION_BELOW = 0.6

export type ProposedItem = {
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: Location
  confidence: number
  couldFreeze: boolean
  /** Set when the user must answer before saving. */
  question: string | null
  choices: string[]
  /** Existing item this updates instead of adding a duplicate. */
  matchId: string | null
  photo: number
}

export type ProposedChange = {
  action: Action
  itemId: string | null
  /** Several items could match: the user picks one. */
  candidateIds: string[]
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: Location | null
  confidence: number
  question: string | null
  /** remove/move/update that matches nothing in the inventory. */
  unmatched: boolean
}

const FALLBACK: Record<Language, { isThis: (n: string) => string; which: (n: string) => string; notFound: (n: string) => string }> = {
  en: {
    isThis: (n) => `Is this “${n}”?`,
    which: (n) => `Which “${n}” do you mean?`,
    notFound: (n) => `“${n}” is not in the inventory. Check the name.`,
  },
  'fr-CA': {
    isThis: (n) => `Est-ce bien « ${n} »?`,
    which: (n) => `De quel « ${n} » s’agit-il?`,
    notFound: (n) => `« ${n} » n’est pas dans l’inventaire. Vérifiez le nom.`,
  },
}

const key = (s: string | null | undefined) => (s ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/** Inventory items that are the same food: same canonical key, or same name. */
function sameFood(inventory: InventoryContextItem[], canonical: string, name: string): InventoryContextItem[] {
  const c = key(canonical)
  const n = key(name)
  return inventory.filter((i) => (i.canonicalName && key(i.canonicalName) === c) || key(i.name) === n)
}

export function normalizeDetected(raw: DetectedItemOut[], inventory: InventoryContextItem[], language: Language, photoCount: number): ProposedItem[] {
  const byId = new Map(inventory.map((i) => [i.id, i]))
  const seen = new Set<string>()
  // An inventory item is updated by one detected item at most; the others are added as new.
  const matched = new Set<string>()
  const out: ProposedItem[] = []
  for (const r of raw) {
    // Same product named twice (from two photos): keep one. Different products with the same
    // simple name ("Milk 2%", "Skim milk") both stay.
    const dedupe = `${key(r.name)}|${r.location}`
    if (seen.has(dedupe)) continue
    seen.add(dedupe)

    let matchId = r.match_id && byId.get(r.match_id)?.location === r.location && !matched.has(r.match_id) ? r.match_id : null
    if (!matchId) {
      const same = sameFood(inventory, r.canonical_name, r.name).filter((i) => i.location === r.location)
      if (same.length === 1 && !matched.has(same[0].id)) matchId = same[0].id
    }
    if (matchId) matched.add(matchId)
    const choices = r.choices.filter((c, i, all) => all.indexOf(c) === i).slice(0, 4)
    const unsure = r.confidence < QUESTION_BELOW
    out.push({
      name: r.name,
      canonicalName: key(r.canonical_name),
      category: r.category,
      quantity: r.quantity ?? null,
      unit: r.unit ?? null,
      location: r.location,
      confidence: r.confidence,
      couldFreeze: r.could_freeze,
      question: r.question ?? (unsure ? FALLBACK[language].isThis(r.name) : null),
      choices: unsure && choices.length === 0 ? [r.name] : choices,
      matchId,
      photo: Math.min(r.photo, Math.max(0, photoCount - 1)),
    })
  }
  return out
}

export function normalizeChanges(raw: ChangeOut[], inventory: InventoryContextItem[], language: Language): ProposedChange[] {
  const ids = new Set(inventory.map((i) => i.id))
  return raw.map((r) => {
    let itemId = r.item_id && ids.has(r.item_id) ? r.item_id : null
    let candidateIds = r.candidate_ids.filter((id, i, all) => ids.has(id) && all.indexOf(id) === i)
    let question = r.question ?? null
    let unmatched = false
    const needsItem = r.action !== 'add'

    if (!itemId && candidateIds.length === 1) {
      itemId = candidateIds[0]
      candidateIds = []
    }
    if (!itemId && candidateIds.length === 0) {
      const same = sameFood(inventory, r.canonical_name, r.name)
      if (same.length === 1 && (needsItem || same[0].location === (r.location ?? same[0].location))) itemId = same[0].id
      else if (same.length > 1 && needsItem) candidateIds = same.map((i) => i.id)
    }
    if (itemId) candidateIds = []
    if (needsItem && !itemId && candidateIds.length === 0) {
      unmatched = true
      question = question ?? FALLBACK[language].notFound(r.name)
    }
    if (candidateIds.length > 1) question = question ?? FALLBACK[language].which(r.name)
    if (!question && r.confidence < QUESTION_BELOW) question = FALLBACK[language].isThis(r.name)
    // A question the user has nothing to answer about is noise once the item is resolved.
    if (itemId && r.confidence >= QUESTION_BELOW) question = null

    return {
      action: r.action,
      itemId,
      candidateIds,
      name: r.name,
      canonicalName: key(r.canonical_name),
      category: r.category,
      quantity: r.quantity ?? null,
      unit: r.unit ?? null,
      location: r.location ?? null,
      confidence: r.confidence,
      question,
      unmatched,
    }
  })
}
