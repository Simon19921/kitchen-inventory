// The preset accent colours (Settings → Color). No browser code here: the build config and
// the icon generator (scripts/color-icons.mjs) import this list too.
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

/**
 * Folder of this drawing of the app icons (public/icons/<ICON_SET>/<id>/). Chrome treats an
 * installed app's icon addresses as never changing (Chrome 144 and later): a new drawing must
 * go to a new folder, or phones keep the old picture.
 */
export const ICON_SET = 'v2'
