import { titleKey } from './recipes'

/** The most foods kept and sent to the AI (the same as MAX_DISLIKED in
 *  supabase/functions/_shared/recipes/handler.ts). */
export const MAX_DISLIKED = 40
export const DISLIKED_NAME_MAX = 60

/** "Mushrooms, olives" typed at once is two foods; the ones already there are left out. */
export function newDisliked(typed: string, there: readonly { name: string }[]): string[] {
  const seen = new Set(there.map((d) => titleKey(d.name)))
  const out: string[] = []
  for (const part of typed.split(/[,;\n]/)) {
    const name = part.trim().replace(/\s+/g, ' ').slice(0, DISLIKED_NAME_MAX).trim()
    const key = titleKey(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out.slice(0, Math.max(0, MAX_DISLIKED - there.length))
}
