// Metric or as written (2026-12-19, plan 6d): recipes from American sites give cups, spoons,
// ounces, pounds and °F. For a person whose units are metric, the card shows them in millilitres,
// grams and °C with the equivalents Canadian cookbooks use (1 cup = 250 mL, ⅓ cup = 75 mL,
// 1 tbsp = 15 mL, 350 °F = 180 °C). Only what is shown changes: the saved recipe stays as written.
// Volume is never turned into weight (a cup of flour and a cup of sugar don't weigh the same).
import type { Recipe } from '../services/types'
import { NUMBER, readNumber } from './scale'
import { celsiusText, temperatureTexts, type TemperatureUnit } from './temperature'

type Unit = 'cup' | 'tbsp' | 'tsp' | 'floz' | 'oz' | 'lb' | 'pint' | 'quart' | 'gallon'

const UNIT_WORDS: [Unit, string][] = [
  ['floz', String.raw`fl\.?\s?oz\.?|fluid\s+ounces?|onces?\s+liquides?`],
  ['cup', String.raw`cups?|tasses?`],
  ['tbsp', String.raw`tablespoons?|tbsps?\.?|tbs\.?|c\.\s?à\s?(?:soupe|table|s\.)|cuill[eè]res?\s+à\s+(?:soupe|table)`],
  ['tsp', String.raw`teaspoons?|tsps?\.?|c\.\s?à\s?(?:th[ée]|caf[ée]|t\.)|cuill[eè]res?\s+à\s+(?:th[ée]|caf[ée])`],
  ['lb', String.raw`pounds?|lbs?\.?|livres?`],
  ['oz', String.raw`ounces?|oz\.?|onces?`],
  ['pint', String.raw`pints?`],
  ['quart', String.raw`quarts?|qts?\.?`],
  ['gallon', String.raw`gallons?`],
]
const NOT_LETTER = '(?![A-Za-zÀ-ÿ])'
const AMOUNT = new RegExp(
  String.raw`(?<![\dA-Za-zÀ-ÿ/.,])(${NUMBER})(?:(\s*(?:-|–|to|à|or|ou)\s*)(${NUMBER}))?\s*(?:${UNIT_WORDS.map(([u, w]) => `(?<${u}>${w})`).join('|')})${NOT_LETTER}`,
  'gi',
)
/** "1 cup (250 mL)": the metric amount is already there. */
const METRIC_NEXT = /^\s*[(/]\s*[\d.,½¼¾⅓⅔⅛\s-]+\s*(?:g|kg|ml|cl|dl|l|°\s*C)(?![A-Za-zÀ-ÿ])/i
/** "250 mL (1 cup)": the metric amount came first. */
const METRIC_BEFORE = /(?:\d\s*(?:g|kg|ml|cl|dl|l)|°\s*C)\s*[(/]\s*$/i
const ANY_METRIC = /\d\s*(?:g|kg|ml|cl|dl|l)(?![A-Za-zÀ-ÿ])|°\s*C(?![A-Za-zÀ-ÿ])/i

// Canadian kitchen equivalents for the usual parts of a cup and of a teaspoon.
const CUP_PARTS: [number, number][] = [[0, 0], [1 / 8, 30], [1 / 4, 60], [1 / 3, 75], [1 / 2, 125], [2 / 3, 150], [3 / 4, 175]]
const TSP_PARTS: [number, number][] = [[0, 0], [1 / 8, 0.5], [1 / 4, 1], [1 / 2, 2], [3 / 4, 4]]

function withParts(v: number, perOne: number, parts: [number, number][]): number {
  const whole = Math.floor(v)
  const part = parts.find(([p]) => Math.abs(v - whole - p) < 0.02)
  return part ? whole * perOne + part[1] : v * perOne
}

function round(v: number): number {
  if (v >= 250) return Math.round(v / 25) * 25
  if (v >= 50) return Math.round(v / 5) * 5
  if (v >= 10) return Math.round(v)
  return Math.max(0.5, Math.round(v * 2) / 2)
}

/** Millilitres or grams for `v` of `unit`. */
function amount(v: number, unit: Unit): { value: number; kind: 'ml' | 'g' } {
  switch (unit) {
    case 'cup': return { value: withParts(v, 250, CUP_PARTS), kind: 'ml' }
    case 'tsp': return { value: withParts(v, 5, TSP_PARTS), kind: 'ml' }
    case 'tbsp': return { value: round(v * 15), kind: 'ml' }
    // 8 fl oz is a cup.
    case 'floz': return { value: withParts(v / 8, 250, CUP_PARTS), kind: 'ml' }
    case 'pint': return { value: round(v * 500), kind: 'ml' }
    case 'quart': return { value: round(v * 1000), kind: 'ml' }
    case 'gallon': return { value: round(v * 4000), kind: 'ml' }
    case 'oz': return { value: round(v * 28.35), kind: 'g' }
    case 'lb': return { value: round(v * 453.6), kind: 'g' }
  }
}

export type MetricLanguage = 'en' | 'fr'

function number(v: number, lang: MetricLanguage): string {
  const s = String(Math.round(v * 10) / 10)
  return lang === 'fr' ? s.replace('.', ',') : s
}

/** Litres and kilograms from 1000 on; the same big unit for both ends of a range. */
function show(values: number[], kind: 'ml' | 'g', lang: MetricLanguage): string {
  const big = values.every((v) => v >= 1000)
  const unit = kind === 'ml' ? (big ? 'L' : lang === 'fr' ? 'ml' : 'mL') : big ? 'kg' : 'g'
  return `${values.map((v) => number(big ? v / 1000 : v, lang)).join('-')} ${unit}`
}

/** The text with American amounts and °F in metric; `temperatures` false leaves °F as written
 *  (a person who cooks in °F, 2027-01-01). Text that has none is returned as is. */
export function metricText(text: string, lang: MetricLanguage, temperatures = true): string {
  const amounts = text.replace(AMOUNT, (match, first: string, _sep: string | undefined, second: string | undefined, ...rest) => {
    // After the numbered captures: the offset, the whole text, then the named groups.
    const at = rest.findIndex((x) => typeof x === 'number')
    const offset = rest[at] as number
    const groups = rest[at + 2] as Record<Unit, string | undefined>
    const after = text.slice(offset + match.length)
    if (METRIC_NEXT.test(after) || METRIC_BEFORE.test(text.slice(0, offset))) return match
    const unit = (Object.keys(groups) as Unit[]).find((u) => groups[u])
    if (!unit) return match
    const lead = first.match(/^\s*/)![0]
    const ends = [first, ...(second ? [second] : [])].map((n) => amount(readNumber(n), unit))
    return lead + show(ends.map((e) => e.value), ends[0].kind, lang)
  })
  return temperatures ? celsiusText(amounts) : amounts
}

/** An ingredient's quantity in metric; one that already gives a metric amount stays as is. */
export function metricQuantity(text: string | null, lang: MetricLanguage, temperatures = true): string | null {
  if (!text || ANY_METRIC.test(text)) return text
  return metricText(text, lang, temperatures)
}

/** The recipe with its quantities and steps in metric. */
export function toMetric(recipe: Recipe, lang: MetricLanguage): Recipe {
  return {
    ...recipe,
    ingredients: recipe.ingredients.map((g) => ({ ...g, quantity: metricQuantity(g.quantity, lang) })),
    steps: recipe.steps.map((s) => metricText(s, lang)),
  }
}

/** Whether showing it in metric would change anything. */
export function hasImperial(recipe: Recipe): boolean {
  const changed = toMetric(recipe, 'en')
  return changed.ingredients.some((g, i) => g.quantity !== recipe.ingredients[i].quantity) || changed.steps.some((s, i) => s !== recipe.steps[i])
}

/** The recipe as the card shows it: amounts in metric when `metric` gives the language (null:
 *  as written), the steps' cooking temperatures in `temperature` (null: as written). Amounts don't
 *  follow the temperature choice: they go to the shared shopping list, where a line already there
 *  is known by its text, the same from the week plan (toMetric) and from every phone. */
export function inUnits(recipe: Recipe, metric: MetricLanguage | null, temperature: TemperatureUnit | null): Recipe {
  // The steps and Chef Popote's tip together: one "180°" with no unit leaves them all as written.
  const steps = metric ? recipe.steps.map((s) => metricText(s, metric, false)) : recipe.steps
  // The household's note stays in their words, but a "180" in it is checked too: it sits beside the steps.
  const texts = temperatureTexts(recipe.tip ? [...steps, recipe.tip] : steps, temperature, recipe.note ? [recipe.note] : [])
  return {
    ...recipe,
    ingredients: metric ? recipe.ingredients.map((g) => ({ ...g, quantity: metricQuantity(g.quantity, metric) })) : recipe.ingredients,
    steps: texts.slice(0, steps.length),
    ...(recipe.tip ? { tip: texts[steps.length] } : {}),
  }
}

/** Whether the two show the same quantities, steps and tip. */
export function sameText(a: Recipe, b: Recipe): boolean {
  return a.ingredients.every((g, i) => g.quantity === b.ingredients[i]?.quantity) && a.steps.every((s, i) => s === b.steps[i]) && a.tip === b.tip
}
