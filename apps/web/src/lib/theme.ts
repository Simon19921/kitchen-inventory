// Accent colour chosen by the person, kept on this device (like the language). The whole UI
// reads the colour from CSS variables (index.css), so changing it only sets those variables.

export const ACCENTS = [
  { id: 'orange', hex: '#ff7a00' },
  { id: 'red', hex: '#ff4d4f' },
  { id: 'pink', hex: '#ff5fa2' },
  { id: 'purple', hex: '#a78bfa' },
  { id: 'blue', hex: '#4da3ff' },
  { id: 'teal', hex: '#2dd4bf' },
  { id: 'green', hex: '#4ade80' },
  { id: 'yellow', hex: '#facc15' },
] as const

export type AccentId = (typeof ACCENTS)[number]['id']
export const DEFAULT_ACCENT = ACCENTS[0].hex
const KEY = 'theme:accent'

/** Card colour from index.css: accent text sits on cards, so it must stay readable there. */
const CARD = '#1a1a1a'
const DARK_TEXT = '#0f0f0f'
const LIGHT_TEXT = '#ffffff'
/** WCAG AA for normal text. */
export const MIN_CONTRAST = 4.5

const HEX = /^#[0-9a-f]{6}$/

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex([r, g, b]: number[]): string {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** Mixes the colour with white: amount 0 keeps it, 1 gives white. */
function lighten(hex: string, amount: number): string {
  return toHex(rgb(hex).map((c) => c + (255 - c) * amount))
}

/** The colour, lightened just enough to stay readable on the dark cards. */
export function readableAccent(hex: string): string {
  let out = hex
  for (let step = 1; contrast(out, CARD) < MIN_CONTRAST && step <= 20; step++) out = lighten(hex, step * 0.05)
  return out
}

/** Text colour on top of the accent (buttons, active chips). */
export function onAccent(hex: string): string {
  return contrast(hex, DARK_TEXT) >= contrast(hex, LIGHT_TEXT) ? DARK_TEXT : LIGHT_TEXT
}

export function savedAccent(): string {
  try {
    const v = localStorage.getItem(KEY)?.toLowerCase()
    return v && HEX.test(v) ? v : DEFAULT_ACCENT
  } catch {
    return DEFAULT_ACCENT
  }
}

/** Sets the theme variables. Call once before the first render, and on every change. */
export function applyAccent(hex: string) {
  const accent = readableAccent(hex)
  const root = document.documentElement.style
  root.setProperty('--color-accent', accent)
  root.setProperty('--color-accent-strong', lighten(accent, 0.15))
  root.setProperty('--color-on-accent', onAccent(accent))
}

export function saveAccent(hex: string) {
  const v = hex.toLowerCase()
  if (!HEX.test(v)) return
  try {
    if (v === DEFAULT_ACCENT) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch {
    // Private mode: the colour still applies until the app is closed.
  }
  applyAccent(v)
}
