// Cooking temperatures in °C or °F (owner request 2027-01-01). Recipes from American sites give
// °F, the AI writes °C (Health Canada's safe temperatures are in °C): the card, cooking mode and
// the food-safety notes show them in the unit the person chose. Only what is shown changes: the
// saved recipe stays as written. The choice: state/temperature.ts.
export type TemperatureUnit = 'c' | 'f'

const NOT_LETTER = '(?![A-Za-zÀ-ÿ])'

const FAHRENHEIT = new RegExp(String.raw`(?<![\d.,])(?:(\d{3})\s*(?:°\s*F?)?\s*(-|–|to|à|or|ou)\s*)?(\d{3})\s*(?:°\s*|degrees?\s+|degrés?\s+)?F${NOT_LETTER}`, 'g')
/** Two digits are a temperature only with ° or "degrees" ("20 C" could be anything). */
const CELSIUS = new RegExp(
  String.raw`(?<![\d.,\-−])(?:(\d{2,3})\s*(?:°\s*C?)?\s*(-|–|to|à|or|ou)\s*)?(\d{2,3})\s*(°\s*|degrees?\s+|degrés?\s+)?C${NOT_LETTER}`,
  'g',
)
/** "180 °C (350 °F)" or "350 °F (180 °C)": the other unit is already there. */
const C_NEXT = /^\s*[(/]\s*[\d\s–-]+\s*°\s*C(?![A-Za-zÀ-ÿ])/i
const C_BEFORE = /°\s*C\s*[(/]\s*$/i
const F_NEXT = /^\s*[(/]\s*[\d\s–-]+\s*°\s*F(?![A-Za-zÀ-ÿ])/i
const F_BEFORE = /°\s*F\s*[(/]\s*$/i
/** Amounts in metric next to a temperature ("1 cup (250 mL)") stay the business of metric.ts. */
const METRIC_NEXT = /^\s*[(/]\s*[\d.,½¼¾⅓⅔⅛\s-]+\s*(?:g|kg|ml|cl|dl|l)(?![A-Za-zÀ-ÿ])/i

function joined(shown: number[], sep: string | undefined, unit: '°C' | '°F'): string {
  if (shown.length === 1 || shown[0] === shown[1]) return `${shown[shown.length - 1]} ${unit}`
  return `${shown[0]}${sep && /[-–]/.test(sep) ? sep : ` ${sep} `}${shown[1]} ${unit}`
}

/** °F as °C. Oven temperatures to the nearest 10; below 200 °F it is food safety: the exact degree. */
export function celsiusText(text: string): string {
  return text.replace(FAHRENHEIT, (match, low: string | undefined, sep: string | undefined, high: string, offset: number, whole: string) => {
    const degrees = [...(low ? [low] : []), high].map(Number)
    const after = whole.slice(offset + match.length)
    if (degrees.some((d) => d < 100 || d > 550) || C_NEXT.test(after) || METRIC_NEXT.test(after) || C_BEFORE.test(whole.slice(0, offset))) return match
    const shown = degrees.map((d) => ((d - 32) * 5) / 9).map((c, i) => (degrees[i] >= 200 ? Math.round(c / 10) * 10 : Math.round(c)))
    return joined(shown, sep, '°C')
  })
}

/** One °C as °F: an oven's (over 100 °C) to the nearest 25 °F, as American ovens are set; water
 *  and food safety to the exact degree (74 °C is 165 °F, 63 °C is 145 °F). */
export function toFahrenheit(c: number): number {
  const f = (c * 9) / 5 + 32
  return c > 100 ? Math.round(f / 25) * 25 : Math.round(f)
}

/** °C as °F. Text that has none is returned as is. */
export function fahrenheitText(text: string): string {
  return text.replace(CELSIUS, (match, low: string | undefined, sep: string | undefined, high: string, mark: string | undefined, offset: number, whole: string) => {
    const degrees = [...(low ? [low] : []), high].map(Number)
    if (!mark && degrees.some((d) => d < 100)) return match
    if (degrees.some((d) => d < 10 || d > 300) || F_NEXT.test(whole.slice(offset + match.length)) || F_BEFORE.test(whole.slice(0, offset))) return match
    return joined(degrees.map(toFahrenheit), sep, '°F')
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
