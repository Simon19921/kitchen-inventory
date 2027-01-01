// Cooking temperatures in °C or °F (owner request 2027-01-01). Recipes from American sites give
// °F, the AI writes °C (Health Canada's safe temperatures are in °C): the card, cooking mode and
// the food-safety notes show them in the unit the person chose. Only what is shown changes: the
// saved recipe stays as written. The choice: state/temperature.ts.
export type TemperatureUnit = 'c' | 'f'

const NOT_LETTER = '(?![A-Za-zÀ-ÿ])'
/** Not the minutes of a time: "1 h 45 à 180 °C" is 45 minutes at 180 °C, not a range (French "à").
 *  Hours as cookTimers.ts reads them, in any case ("1H45", "1 Heure et 45", "1 h. 45"), or "1:45". */
const HOUR = String.raw`[hH](?:[rR][sS]?|[oO][uU][rR][sS]?|[eE][uU][rR][eE][sS]?)?`
const NOT_AFTER_HOUR = String.raw`(?<!\d\s*${HOUR}\.?\s*(?:(?:et|and)\s+)?|\d:)`
const JOIN = String.raw`(-|–|\/|to|à|or|ou|and|et)`
const NUMBER = String.raw`\d{1,3}(?:[.,]\d+)?`

const FAHRENHEIT = new RegExp(
  String.raw`(?<![\d.,])(?:${NOT_AFTER_HOUR}(\d{2,3})\s*(?:°\s*F?)?\s*${JOIN}\s*)?(\d{3})\s*(?:°\s*|degrees?\s+|degrés?\s+)?F(?:ahrenheit)?${NOT_LETTER}`,
  'g',
)
/** Below 100, a temperature needs ° or "degrees" ("20 C" could be anything). A minus sign before
 *  it, or a long dash with no number before, is a freezer's: left as written. */
const CELSIUS = new RegExp(
  String.raw`(?<![\d.,\-−–])(?:${NOT_AFTER_HOUR}(${NUMBER})\s*(?:°\s*C?)?\s*${JOIN}\s*)?(${NUMBER})\s*(°\s*|degrees?\s+|degrés?\s+)?C(?:elsius)?${NOT_LETTER}`,
  'g',
)
/** "180 °C (350 °F)" or "350 °F (180 °C)": the other unit is already there. */
const C_NEXT = /^\s*[(/]\s*[\d\s–-]+\s*°\s*C(?![A-Za-zÀ-ÿ])/i
const C_BEFORE = /°\s*C\s*[(/]\s*$/i
const F_NEXT = /^\s*[(/]\s*[\d\s–-]+\s*°\s*F(?![A-Za-zÀ-ÿ])/i
const F_BEFORE = /°\s*F\s*[(/]\s*$/i
/** Amounts in metric next to a temperature ("1 cup (250 mL)") stay the business of metric.ts. */
const METRIC_NEXT = /^\s*[(/]\s*[\d.,½¼¾⅓⅔⅛\s-]+\s*(?:g|kg|ml|cl|dl|l)(?![A-Za-zÀ-ÿ])/i
/** The step is about an oven (or an air fryer), set in steps of 25 °F in the US. Not "baking dish"
 *  or the English "four": a fudge step can say both. */
const OVEN = /\b(ovens?|bake[sd]?|roast(?:s|ed|ing)?|broil\w*|pre-?heat\w*|air[- ]?fryer|(?:au|le|du|un|en|grille|pierre) fours?|enfourn\w*|prechauff\w*|rotir|gratin\w*|friteuse a air)\b/
/** Below this, a thermometer's temperature (jam, syrup, candy), not an oven's: the exact degree. */
const OVEN_FROM = 135

const folded = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
const read = (n: string) => Number(n.replace(',', '.'))

function joined(shown: number[], sep: string | undefined, unit: '°C' | '°F'): string {
  if (shown.length === 1 || shown[0] === shown[1]) return `${shown[shown.length - 1]} ${unit}`
  return `${shown[0]}${sep && /^[-–/]$/.test(sep) ? sep : ` ${sep} `}${shown[1]} ${unit}`
}

/** A first number with no ° under 100, far below the second, is not the start of a range ("45 à
 *  350 °F" is minutes, then a temperature): it stays as written and only the second is converted.
 *  Two oven temperatures ("from 500 °F to 325 °F", "de 240 à 150 °C") are both converted. */
function convert(match: string, low: string | undefined, sep: string | undefined, high: string, farBelow: number, unit: '°C' | '°F', one: (d: number) => number): string {
  if (low && !/^[\d.,]+\s*°/.test(match) && read(low) < 100 && read(high) - read(low) > farBelow) {
    return `${match.slice(0, match.lastIndexOf(high))}${joined([one(read(high))], undefined, unit)}`
  }
  return joined([...(low ? [low] : []), high].map((d) => one(read(d))), sep, unit)
}

/** °F as °C. Oven temperatures to the nearest 10; below 200 °F it is food safety: the exact degree. */
export function celsiusText(text: string): string {
  return text.replace(FAHRENHEIT, (match, low: string | undefined, sep: string | undefined, high: string, offset: number, whole: string) => {
    const after = whole.slice(offset + match.length)
    if (read(high) < 100 || read(high) > 550 || C_NEXT.test(after) || METRIC_NEXT.test(after) || C_BEFORE.test(whole.slice(0, offset))) return match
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
    if (degrees.some((d) => d > 300) || F_NEXT.test(whole.slice(offset + match.length)) || F_BEFORE.test(whole.slice(0, offset))) return match
    return convert(match, low, sep, high, 80, '°F', (c) => toFahrenheit(c, oven))
  })
}

/** The text with its cooking temperatures in the unit; null leaves them as written. */
export function temperatureText(text: string, unit: TemperatureUnit | null): string {
  return unit === 'c' ? celsiusText(text) : unit === 'f' ? fahrenheitText(text) : text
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
