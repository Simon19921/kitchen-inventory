// Accent colour chosen by the person, kept on this device (like the language). The whole UI
// reads the colour from CSS variables (index.css), so changing it only sets those variables.

import { ACCENTS, DEFAULT_ACCENT, ICON_SET } from './accents'
import { manifestFile, type ManifestLanguage } from './shortcuts'

export { ACCENTS, DEFAULT_ACCENT, type AccentId } from './accents'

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

/** The preset closest to any colour: app icons exist only for the presets. */
export function nearestPreset(hex: string): (typeof ACCENTS)[number] {
  const [r, g, b] = rgb(readableAccent(hex))
  const dist = (p: string) => {
    const [pr, pg, pb] = rgb(p)
    return (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
  }
  return ACCENTS.reduce((best, a) => (dist(a.hex) < dist(best.hex) ? a : best))
}

/** Where each preset's web manifest and icons are (vite.config.ts, scripts/color-icons.mjs). */
export function appIconFiles(hex: string, language: ManifestLanguage = 'en') {
  const { id, hex: preset } = nearestPreset(hex)
  return {
    manifest: `/${manifestFile(preset === DEFAULT_ACCENT ? '' : id, language)}`,
    appleTouchIcon: `/icons/${ICON_SET}/${id}/apple-touch-icon-180x180.png`,
  }
}

/** The browser-tab icon, drawn in the exact colour (same drawing as public/favicon.svg). */
export function faviconSvg(accent: string): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0F0F0F"/>' +
    `<g fill="none" stroke="${accent}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">` +
    '<path d="M20 38c-6 0-10-4.5-10-10s4.5-10 10-10c1 0 2 .1 2.9.4C24.6 13.4 28 10 32 10s7.4 3.4 9.1 8.4c.9-.3 1.9-.4 2.9-.4 5.5 0 10 4.5 10 10s-4 10-10 10"/>' +
    '<path d="M20 38v12a4 4 0 0 0 4 4h16a4 4 0 0 0 4-4V38"/><path d="M20 44h24"/></g></svg>'
  )
}

function setLink(rel: string, href: string, type?: string) {
  const link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]${type ? `[type="${type}"]` : ''}`)
  if (link && link.getAttribute('href') !== href) link.setAttribute('href', href)
}

/** The manifest of the colour, in the page's language (its shortcuts' names). */
export function linkManifest(hex = savedAccent()) {
  setLink('manifest', appIconFiles(hex, document.documentElement.lang.startsWith('fr') ? 'fr-CA' : 'en').manifest)
}

/**
 * Sets the theme variables and points the phone to the app icon of that colour: the web
 * manifest (Chrome on Android updates an installed app's icon from it, asking first when the
 * change is large), the iPhone Home Screen icon (used when the app is added), and the tab icon.
 * Call once before the first render, and on every change.
 */
export function applyAccent(hex: string) {
  const accent = readableAccent(hex)
  const root = document.documentElement.style
  root.setProperty('--color-accent', accent)
  root.setProperty('--color-accent-strong', lighten(accent, 0.15))
  root.setProperty('--color-on-accent', onAccent(accent))

  const files = appIconFiles(hex)
  linkManifest(hex)
  setLink('apple-touch-icon', files.appleTouchIcon)
  setLink('icon', `data:image/svg+xml,${encodeURIComponent(faviconSvg(accent))}`, 'image/svg+xml')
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
