// Scaling a recipe to another number of servings (owner idea, 2026-12-18): the amounts at the
// start of each ingredient's quantity are multiplied; the words after them stay as they are.
// Kitchen measures and counts are shown as fractions a cook can measure (½, ⅓, ¼…); grams and
// millilitres are rounded to a sensible step.
import type { Recipe } from '../services/types'

export const MIN_SERVINGS = 1
export const MAX_SERVINGS = 24

const GLYPH: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 }
const NICE: [number, string][] = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [1, ''],
]

/** A number at the start of the text: "1 1/2", "1-1/2" (a mixed number, not a range), "1/2", "1½", "½", "1.5", "1,5", "200". */
export const NUMBER = String.raw`(?:\d+(?:\s+|-)\d+\/\d+|\d+\/\d+|(?:\d+-|\d*\s?)[½¼¾⅓⅔⅛]|\d+(?:[.,]\d+)?)`
const LEADING = new RegExp(String.raw`^(${NUMBER})(\s*(?:-|–|to|à|a|or|ou)\s*(${NUMBER}))?`)

export function readNumber(s: string): number {
  const t = s.trim()
  let m: RegExpMatchArray | null
  if ((m = t.match(/^(\d+)(?:\s+|-)(\d+)\/(\d+)$/))) return Number(m[1]) + Number(m[2]) / Number(m[3])
  if ((m = t.match(/^(\d+)\/(\d+)$/))) return Number(m[1]) / Number(m[2])
  if ((m = t.match(/^(\d*)[\s-]?([½¼¾⅓⅔⅛])$/))) return Number(m[1] || 0) + GLYPH[m[2]]
  return Number(t.replace(',', '.'))
}

/** Grams, millilitres and the like: measured on a scale or a jug, so a rounded number reads best. */
const METRIC = /^\s*(g|gr|grams?|grammes?|kg|ml|millilit(er|re)s?|cl|dl|l|lit(er|re)s?|lbs?|oz)\b/i

function fraction(v: number): string {
  const whole = Math.floor(v)
  let best = NICE[0]
  for (const n of NICE) if (Math.abs(v - whole - n[0]) < Math.abs(v - whole - best[0])) best = n
  const w = best[0] === 1 ? whole + 1 : whole
  if (w === 0 && !best[1]) return '⅛'
  return [w ? String(w) : '', best[1]].filter(Boolean).join(' ')
}

function decimal(v: number, comma: boolean): string {
  const r = v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : Math.round(v * 10) / 10
  const s = String(r)
  return comma ? s.replace('.', ',') : s
}

/**
 * The quantity text for `factor` times the amount ("1/2 cup" × 3 → "1 ½ cup", "200 g" × 1.5 →
 * "300 g", "2-3 carrots" × 2 → "4-6 carrots"). A quantity with no number ("to taste") is unchanged.
 */
export function scaleQuantity(text: string | null, factor: number): string | null {
  if (!text || factor === 1) return text
  const m = text.match(LEADING)
  if (!m) return text
  const rest = text.slice(m[0].length)
  const metric = METRIC.test(rest)
  const comma = /\d,\d/.test(m[0])
  const show = (raw: string) => {
    const v = readNumber(raw) * factor
    // Whole numbers stay whole; other amounts become fractions, or a rounded number for g and ml.
    return metric || v >= 10 ? decimal(v, comma) : fraction(v)
  }
  const first = show(m[1])
  const range = m[2] ? m[2].replace(m[3], show(m[3])) : ''
  return first + range + rest
}

/** The recipe for `servings` servings: amounts scaled, everything else the same. */
export function scaleRecipe(recipe: Recipe, servings: number): Recipe {
  if (!recipe.servings || servings === recipe.servings) return recipe
  const factor = servings / recipe.servings
  const scale = <T extends { quantity: string | null }>(g: T): T => ({ ...g, quantity: scaleQuantity(g.quantity, factor) })
  return {
    ...recipe,
    servings,
    ingredients: recipe.ingredients.map(scale),
  }
}

/** The recipe as the household usually cooks it (its usual portions, owner request 2026-12-19);
 *  as written when the household has none or the recipe doesn't say how many it serves. */
export function forHousehold(recipe: Recipe, defaultServings: number | null | undefined): Recipe {
  return defaultServings ? scaleRecipe(recipe, defaultServings) : recipe
}
