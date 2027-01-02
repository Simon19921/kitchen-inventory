// Cooking temperatures in °C or °F (owner request 2027-01-01). Recipes from American sites give
// °F, the AI writes °C (Health Canada's safe temperatures are in °C): the card, cooking mode and
// the food-safety notes show them in the unit the person chose. Only what is shown changes: the
// saved recipe stays as written. The choice: state/temperature.ts.
import { twoLetters } from './letters'

export type TemperatureUnit = 'c' | 'f'

const NOT_LETTER = '(?![A-Za-zÀ-ÿ])'
/** Not the minutes of a time: "1 h 45 à 180 °C" is 45 minutes at 180 °C, not a range (French "à").
 *  Hours as cookTimers.ts reads them, in any case ("1H45", "une heure et 45", "1 h. 45", "1 hre 45"),
 *  "1:45", or the fraction of "1 h 1/2". */
const HOUR = String.raw`[hH](?:[rR][eE]?[sS]?|[oO][uU][rR][sS]?|[eE][uU][rR][eE][sS]?)?`
const NOT_AFTER_HOUR = String.raw`(?<!(?<![A-Za-zÀ-ÿ])${HOUR}\.?\s*(?:(?:et|and)\s+)?|\d\/|\d:)`
const JOIN = String.raw`(-|–|\/|to|à|or|ou|and|et)`
const NUMBER = String.raw`\d{1,3}(?:[.,]\d+)?`

const FAHRENHEIT = new RegExp(
  String.raw`(?<![\d.,])(?:(?:${NOT_AFTER_HOUR}|(?=\d{3}))(\d{2,3})\s*(?:°\s*F?)?\s*${JOIN}\s*)?(\d{3})\s*(?:°\s*|degrees?\s+|degrés?\s+)?F(?:ahrenheit)?${NOT_LETTER}`,
  'g',
)
/** Below 100, a temperature needs ° or "degrees" ("20 C" could be anything). A minus sign before
 *  it, or a long dash with no number before, is a freezer's: left as written. */
const CELSIUS = new RegExp(
  String.raw`(?<![\d.,\-−–])(?:(?:${NOT_AFTER_HOUR}|(?=\d{3}))(${NUMBER})\s*(?:°\s*C?)?\s*${JOIN}\s*)?(${NUMBER})\s*(°\s*|degrees?\s+|degrés?\s+)?C(?:elsius)?${NOT_LETTER}`,
  'g',
)
/** "180 °C (350 °F)" or "350 °F (180 °C)": the other unit is already there. */
const C_NEXT = /^\s*[(/]\s*[\d\s.,–-]+\s*°\s*C(?![A-Za-zÀ-ÿ])/i
const C_BEFORE = /°\s*C\s*[(/]\s*$/i
const F_NEXT = /^\s*[(/]\s*[\d\s.,–-]+\s*°\s*F(?![A-Za-zÀ-ÿ])/i
const F_BEFORE = /°\s*F\s*[(/]\s*$/i
/** Amounts in metric next to a temperature ("1 cup (250 mL)", "250 mL (110 °F)") stay the business of metric.ts. */
const METRIC_BEFORE = /\d\s*(?:g|kg|ml|cl|dl|l)\s*[(/]\s*$/i
const METRIC_NEXT = /^\s*[(/]\s*[\d.,½¼¾⅓⅔⅛\s-]+\s*(?:g|kg|ml|cl|dl|l)(?![A-Za-zÀ-ÿ])/i
/** The step is about an oven (or an air fryer), set in steps of 25 °F in the US. Not "baking dish"
 *  or the English "four": a fudge step can say both. */
const OVEN = /\b(ovens?|bake[sd]?|roast(?:s|ed|ing)?|broil\w*|pre-?heat\w*|air[- ]?fryer|(?:au|le|du|un|en|grille|pierre) fours?|enfourn\w*|prechauff\w*|rotir|gratin\w*|friteuse a air)\b/
/** Below this, a thermometer's temperature (jam, syrup, candy), not an oven's: the exact degree. */
const OVEN_FROM = 135

/** A temperature written with no unit: "baisser à 180°", "180 degrés", "74°" in a line about an
 *  oven or the inside of the meat, or "baisser à 180" with no sign at all. Not the start of a range
 *  that gives its unit ("180° à 200 °C"), and not an angle ("rotate the pan 180°"). A false alarm
 *  only leaves the recipe as written, which is safe. */
const RANGE_WITH_UNIT = String.raw`(?:-|–|\/|to|à|or|ou|and|et)\s*\d{1,3}(?:[.,]\d+)?\s*(?:°\s*|º\s*|degrees?\s+|degrés?\s+)?(?:C|F)(?![A-Za-zÀ-ÿ])`
const NO_UNIT_AFTER = String.raw`(?!\s*(?:[CF](?![A-Za-zÀ-ÿ])|Celsius|Fahrenheit|${RANGE_WITH_UNIT}))`
const BARE = new RegExp(String.raw`(?<![\d.,])(\d{2,3})\s*(?:°|º|degr[eé]s?(?![A-Za-zÀ-ÿ])|degrees?(?![A-Za-zÀ-ÿ]))${NO_UNIT_AFTER}`, 'g')
/** What shows that a number is not a temperature with no unit: a unit of temperature itself, or of
 *  amount, length, time or power ("200 g", "120 minutes"). A unit word ends at a space or a
 *  punctuation mark, not at an apostrophe ("180 s’il brunit" is not 180 seconds), and the
 *  ordinary words "in" and "s" are not units. */
const UNIT_END = String.raw`(?![A-Za-zÀ-ÿ'’])`
const TEMPERATURE_UNIT = String.raw`(?:[°º]|(?:degr[eé]s?|degrees?|c|f|celsius|fahrenheit)${UNIT_END})`
const OTHER_UNIT = String.raw`(?:g|gr|grammes?|grams?|kg|mg|ml|cl|dl|l|litres?|liters?|millilitres?|milliliters?|cm|mm|po|inch(?:es)?|min|mins|minutes?|h|hrs?|heures?|hours?|secs?|secondes?|seconds?|w|watts?|lb|lbs|oz|tasses?|cups?|%)${UNIT_END}`
const JOINED = String.raw`(?:-|–|\/|to|à|or|ou|and|et)\s*`
/** A whole number from 100 with no unit ("baisser à 180 durant 1 h", "then 180 for 1 h"): read as
 *  an oven's temperature, unless what follows shows it is something else, or the low end of a
 *  range that does: any number before a temperature unit, three digits before another unit
 *  ("120-150 minutes" is a range, "180 - 45 min" is a temperature and then a time). */
const BARE_NUMBER = new RegExp(
  String.raw`(?<!\d|\d[.,]|[A-Za-zÀ-ÿ])(\d{3})(?!\d|[.,]\d)(?!\s*(?:${TEMPERATURE_UNIT}|${OTHER_UNIT}|${JOINED}\d{1,3}(?:[.,]\d+)?\s*${TEMPERATURE_UNIT}|${JOINED}\d{3}(?:[.,]\d+)?\s*${OTHER_UNIT}))`,
  'gi',
)
/** "180 - 120 min": a "range" going down is a temperature, then a time. Compared in code. */
const FALLING = new RegExp(String.raw`(?<!\d|\d[.,]|[A-Za-zÀ-ÿ])(\d{3})\s*${JOINED}(\d{3})(?:[.,]\d+)?\s*${OTHER_UNIT}`, 'gi')
/** The inside of the meat, as in safeTemp.ts. */
const INSIDE = /\b(internal|inside|interne|interieur|a coeur|reach|reache[sd]|registers?|atteigne|atteint|atteignent|thermomet)/
/** An angle: "rotate" or "pivot" before the number, with no "to", "at", "down" or "à" between. */
const ANGLE = /\b(?:rotat\w*|pivot\w*)\b([^.,;:!?()–—\n]*)$/i
/** "moins 18 °C", "minus 18 °C": a freezer's, below zero. Not "au moins 74 °C" (at least). */
const BELOW_ZERO = /(?<!\bau\s+)\b(?:moins|minus)\s*$/i

const folded = (s: string) => twoLetters(s).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const read = (n: string) => Number(n.replace(',', '.'))

function joined(shown: number[], sep: string | undefined, unit: '°C' | '°F'): string {
  if (shown.length === 1 || shown[0] === shown[1]) return `${shown[shown.length - 1]} ${unit}`
  return `${shown[0]}${sep && /^[-–/]$/.test(sep) ? sep : ` ${sep} `}${shown[1]} ${unit}`
}

/** A first number with no ° under 100, far below the second, is not the start of a range ("45 à
 *  350 °F" is minutes, then a temperature): it stays as written and only the second is converted.
 *  Two oven temperatures ("from 500 °F to 325 °F", "de 240 à 150 °C") are both converted. */
function convert(match: string, low: string | undefined, sep: string | undefined, high: string, farBelow: number, unit: '°C' | '°F', one: (d: number) => number): string {
  // "180°/350 °F": the same temperature in both units, already given. Left as written.
  if (low && sep === '/' && Math.abs(unit === '°C' ? toFahrenheit(read(low)) - read(high) : read(low) - toFahrenheit(read(high))) <= 15) return match
  if (low && !/^[\d.,]+\s*°/.test(match) && read(low) < 100 && read(high) - read(low) > farBelow) {
    return `${match.slice(0, match.lastIndexOf(high))}${joined([one(read(high))], undefined, unit)}`
  }
  return joined([...(low ? [low] : []), high].map((d) => one(read(d))), sep, unit)
}

/** °F as °C. Oven temperatures to the nearest 10; below 200 °F it is food safety: the exact degree. */
export function celsiusText(text: string): string {
  return text.replace(FAHRENHEIT, (match, low: string | undefined, sep: string | undefined, high: string, offset: number, whole: string) => {
    const after = whole.slice(offset + match.length)
    if (read(high) < 100 || read(high) > 550 || C_NEXT.test(after) || METRIC_NEXT.test(after) || C_BEFORE.test(whole.slice(0, offset)) || METRIC_BEFORE.test(whole.slice(0, offset))) return match
    const c = (f: number) => ((f - 32) * 5) / 9
    return convert(match, low, sep, high, 150, '°C', (f) => (f >= 200 ? Math.round(c(f) / 10) * 10 : Math.round(c(f))))
  })
}

/** One °C as °F, to the exact degree (74 °C is 165 °F, 114 °C for a syrup is 237 °F); `oven`: from
 *  135 °C to the nearest 25 °F, as American ovens are set (180 °C is 350 °F). */
export function toFahrenheit(c: number, oven = false): number {
  const f = (c * 9) / 5 + 32
  return oven && c >= OVEN_FROM ? Math.round(f / 25) * 25 : Math.round(f)
}

/** °C as °F, each line on its own (an answer can speak of the oven on one line, a syrup on the
 *  next). Text that has none is returned as is. */
export function fahrenheitText(text: string): string {
  return text.split('\n').map(lineInFahrenheit).join('\n')
}

function lineInFahrenheit(text: string): string {
  const oven = OVEN.test(folded(text))
  return text.replace(CELSIUS, (match, low: string | undefined, sep: string | undefined, high: string, mark: string | undefined, offset: number, whole: string) => {
    const degrees = [...(low ? [low] : []), high].map(read)
    if (!mark && read(high) < 100) return match
    if (BELOW_ZERO.test(whole.slice(0, offset))) return match
    if (degrees.some((d) => d > 300) || F_NEXT.test(whole.slice(offset + match.length)) || F_BEFORE.test(whole.slice(0, offset))) return match
    return convert(match, low, sep, high, 80, '°F', (c) => toFahrenheit(c, oven))
  })
}

/** Whether a text gives a temperature with no unit ("puis baisser à 180°"). Its unit is the one of
 *  the temperatures around it: converting those would make it read as the other unit (180° next to
 *  425 °F reads as 180 °F, an oven 100 °C too cool). */
export function hasBareTemperature(text: string, unit: TemperatureUnit = 'f', heat = isAboutHeat(text)): boolean {
  const angle = (at: number) => {
    const m = ANGLE.exec(text.slice(0, at))
    // "Rotate it, then 180° for 1 h": a comma or a word that starts another action ends the angle.
    return !!m && !/\b(?:to|at|down|then|and|puis|et)\b|(?:^|\s)à\s|\s-\s/i.test(m[1])
  }
  const withSign = [...text.matchAll(BARE)].some((m) => {
    const d = Number(m[1])
    return (d >= 100 ? d <= 550 : d >= 50 && heat) && !angle(m.index)
  })
  // With no sign at all, only towards °F: a °C oven left beside °F ones reads as far too cool, the
  // unsafe side. Towards °C it reads as far too hot (350 beside 180 °C), and a recipe's "makes 100"
  // would keep every °F as written.
  const oven = (n: string) => Number(n) >= 100 && Number(n) <= 550
  const noSign = [...text.matchAll(BARE_NUMBER)].some((m) => oven(m[1])) || [...text.matchAll(FALLING)].some((m) => oven(m[1]) && Number(m[2]) <= Number(m[1]))
  return withSign || (unit === 'f' && noSign)
}

/** Whether a text speaks of an oven or of the inside of the meat. */
function isAboutHeat(text: string): boolean {
  const line = folded(text)
  return OVEN.test(line) || INSIDE.test(line)
}

/** The texts' cooking temperatures in the unit; null leaves them as written. They are left as
 *  written, all together, when one of them, or of `alsoCheck` (shown beside them but never
 *  converted, like the household's note), gives a temperature with no unit. Whether a two-digit
 *  "74°" is about heat is decided over all the texts: the oven is often in another step. */
export function temperatureTexts(texts: string[], unit: TemperatureUnit | null, alsoCheck: string[] = []): string[] {
  const all = [...texts, ...alsoCheck]
  const heat = all.some(isAboutHeat)
  if (!unit || all.some((t) => hasBareTemperature(t, unit, heat))) return texts
  return texts.map((t) => (unit === 'c' ? celsiusText(t) : fahrenheitText(t)))
}

/** The text with its cooking temperatures in the unit; null leaves them as written. */
export function temperatureText(text: string, unit: TemperatureUnit | null): string {
  return temperatureTexts([text], unit)[0]
}

/** A temperature given in °C, in the unit: "74 °C" or "165 °F" (no line break before the unit). */
export function inUnit(c: number, unit: TemperatureUnit): string {
  return unit === 'f' ? `${toFahrenheit(c)}\u00a0°F` : `${c}\u00a0°C`
}

/** A food-safety temperature given in °C, the chosen unit first with the other in brackets. */
export function degrees(c: number, unit: TemperatureUnit): string {
  const other: TemperatureUnit = unit === 'f' ? 'c' : 'f'
  return `${inUnit(c, unit)} (${inUnit(c, other)})`
}
