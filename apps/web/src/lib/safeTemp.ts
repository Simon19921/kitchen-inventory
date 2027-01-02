import type { Recipe } from '../services/types'
import { fold } from './proposals'
import { degrees, type TemperatureUnit } from './temperature'

/** Health Canada's safe inside temperatures ("Safe cooking temperatures", canada.ca, read
 *  2026-12-23), for the meats where other countries' recipes give less: 63 °C (145 °F) for pork is
 *  the American one. Whole cuts of beef and fish are left out: how done is a matter of taste. */
export type CheckedMeat = 'poultry' | 'pork' | 'ground'
export const SAFE_TEMP: Record<CheckedMeat, number> = { poultry: 74, pork: 71, ground: 71 }

/** Health Canada's temperature for the meat, the unit chosen first: "74 °C (165 °F)". */
export function safeTemperature(meat: CheckedMeat, unit: TemperatureUnit): string {
  return degrees(SAFE_TEMP[meat], unit)
}

const IS: [CheckedMeat, RegExp][] = [
  ['poultry', /\b(chicken|turkey|poultry|duck|poulet|dinde|dindon|volaille|canard)/],
  ['ground', /\b(ground (beef|veal|lamb|pork|meat)|minced|mince|burgers?|meatballs?|meatloaf|hache|hachee|boulettes?)\b/],
  ['pork', /\b(pork|porc)\b/],
]
/** The step speaks of the meat's own temperature, not of the oven, the oil or a water bath. */
const INSIDE = /\b(internal|inside|interne|interieur|a coeur|reach|reache[sd]|registers?|atteigne|atteint|atteigne?nt|thermomet)/
const TEMPERATURE = /(\d{2,3})\s*(?:°|degrees?|degres?)?\s*([cf])\b/g

const meatIn = (text: string) => IS.find(([, re]) => re.test(text))?.[0] ?? null

/** Per step, the meat whose temperature is given below the safe one, or null. */
export function lowTemperatures(recipe: Pick<Recipe, 'steps' | 'ingredients'>): (CheckedMeat | null)[] {
  // A step that says "the meat" is about the recipe's meat, when it has only one kind.
  const kinds = new Set(recipe.ingredients.flatMap((g) => meatIn(fold(g.name)) ?? []))
  const only = kinds.size === 1 ? [...kinds][0] : null
  return recipe.steps.map((step) => {
    const text = fold(step)
    if (!INSIDE.test(text)) return null
    const meat = meatIn(text) ?? only
    if (!meat) return null
    const given = [...text.matchAll(TEMPERATURE)]
      .map(([, n, unit]) => (unit === 'f' ? ((Number(n) - 32) * 5) / 9 : Number(n)))
      // Below, a marinade or a dough; above, an oven.
      .filter((c) => c >= 50 && c <= 90)
    // "71 °C (160 °F)": within a degree is the same one. A range is as safe as its highest.
    return given.length && Math.max(...given) < SAFE_TEMP[meat] - 1 ? meat : null
  })
}
