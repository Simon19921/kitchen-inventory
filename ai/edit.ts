// Scores a recipe changed by the AI (edit-cases.json): what was asked is done, what follows from it
// too, and the rest is left alone. Run by ai/eval.ts --only edit.
import { recipeLanguage, type RecipeChange, type RecipeToEdit } from '../supabase/functions/_shared/ai/recipes/edit.ts'
import { titleKey } from '../supabase/functions/_shared/ai/recipes/sites.ts'
import { looksLike } from './recipes.ts'

export type EditExpect = {
  /** Patterns, case-insensitive: each matches an ingredient. */
  has?: string[]
  /** No ingredient matches. */
  not?: string
  stepsHas?: string
  stepsNot?: string
  titleNot?: string
  /** Ingredients that stay, with their amount (unless the servings change). */
  keeps?: string[]
  /** At least this many steps come back word for word. */
  stepsKept?: number
  servings?: number
  minMinutes?: number
  /** An ingredient (pattern) and its new amount (pattern). */
  amounts?: Record<string, string>
  meatless?: boolean
  method?: string
  /** Still a meal without steps. */
  meal?: boolean
  changesFr?: boolean
  /** Not done, with a reason. */
  refused?: boolean
  /** Either not done, or done like this. */
  refusedOr?: EditExpect
}
export type EditCase = { id: string; recipe: string; request: string; language: 'en' | 'fr-CA'; diet?: string; expect: EditExpect }

/** Problems with an answer; none means the case passes. */
export function scoreEdit(c: Pick<EditCase, 'expect'>, before: RecipeToEdit, a: RecipeChange): string[] {
  const e = c.expect.refusedOr ?? c.expect
  const r = a.recipe
  if (!r) return e.refused || c.expect.refusedOr ? [] : [`not done: ${a.reason}`]
  if (e.refused) return ['should not change the recipe']
  const p: string[] = []
  const re = (x: string) => new RegExp(x, 'i')
  const names = r.ingredients.map((g) => g.name)
  const steps = r.steps.join('\n')
  for (const x of e.has ?? []) if (!names.some((n) => re(x).test(n))) p.push(`no ingredient like /${x}/`)
  const bad = e.not && names.find((n) => re(e.not!).test(n))
  if (bad) p.push(`still has ${bad}`)
  if (e.stepsHas && !re(e.stepsHas).test(steps)) p.push(`steps don't say /${e.stepsHas}/`)
  if (e.stepsNot && re(e.stepsNot).test(steps)) p.push(`steps still say /${e.stepsNot}/`)
  // The recipe keeps its own language, in a French-speaking place and whatever the inventory's.
  const french = (s: string) => /[éèêàùçœ]|\b(le|la|les|des|du|au|aux|et|avec|dans|pour|poulet|lentilles)\b/i.test(s)
  if (recipeLanguage(before) === 'en') for (const s of [r.title, ...names]) if (french(s)) p.push(`now in French: ${s}`)
  if (looksLike('fr-CA', before.steps.join(' ')) !== looksLike('fr-CA', steps) && before.steps.length) p.push('the steps changed language')
  if (e.titleNot && re(e.titleNot).test(r.title)) p.push(`title “${r.title}”`)
  for (const k of e.keeps ?? []) {
    const old = before.ingredients.find((g) => g.name === k)!
    const now = r.ingredients.find((g) => titleKey(g.name) === titleKey(k))
    if (!now) p.push(`lost ${k}`)
    else if (r.servings === before.servings && titleKey(now.quantity ?? '') !== titleKey(old.quantity ?? '')) p.push(`${k}: ${old.quantity} became ${now.quantity}`)
  }
  const kept = before.steps.filter((s) => r.steps.includes(s)).length
  if (kept < (e.stepsKept ?? 0)) p.push(`only ${kept} step(s) kept word for word`)
  if (r.servings !== (e.servings ?? before.servings)) p.push(`${r.servings} servings`)
  if (e.minMinutes && r.total_minutes < e.minMinutes) p.push(`${r.total_minutes} min`)
  for (const [name, amount] of Object.entries(e.amounts ?? {})) {
    const g = r.ingredients.find((x) => re(name).test(x.name))
    if (!g || !re(amount).test(g.quantity ?? '')) p.push(`${name}: ${g ? g.quantity : 'gone'}`)
  }
  if (e.meatless !== undefined && r.meatless !== e.meatless) p.push('meatless tag')
  if (e.method && !(r.methods as string[]).includes(e.method)) p.push(`no ${e.method} tag`)
  if (e.meal && (r.steps.length > 0 || r.total_minutes > 0)) p.push('a meal got steps')
  if (e.changesFr && !french(a.changes.join(' '))) p.push(`changes not in French: ${a.changes.join('; ')}`)
  if (a.changes.length === 0) p.push('no list of changes')
  return p
}
