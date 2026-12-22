// Small pure helpers for recipes, shared by the function and its tests. The app has a copy of
// titleKey and the search link (apps/web/src/lib/recipes.ts), tested with the same cases.

/** Lowercase, no accents, no punctuation, single spaces: "Pâté chinois!" → "pate chinois". */
export function titleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 200)
}

/** How food names are compared: like titleKey, and "Œufs" is "Oeufs" (owner report 2026-12-22).
 *  titleKey itself is saved in the database, so it can't change. */
export const foodKey = (name: string) => titleKey(name.replace(/œ/gi, 'oe').replace(/æ/gi, 'ae'))

export type RecipeSite = { name: string; domain: string }

/** The household site named in a chat sentence ("a recipe from Ricardo", "sur allrecipes.com"). */
export function findSite(text: string, sites: RecipeSite[]): RecipeSite | null {
  const t = ` ${titleKey(text)} `
  for (const s of sites) {
    const name = titleKey(s.name)
    const domain = titleKey(s.domain) // "ricardocuisine com"
    const bare = titleKey(s.domain.replace(/\.[a-z]+$/, '')) // "ricardocuisine"
    if ((name && t.includes(` ${name} `)) || t.includes(` ${domain} `) || (bare.length >= 5 && t.includes(` ${bare} `))) return s
  }
  return null
}

// Words that say what is wanted, not what to cook. Removed to make a search out of a sentence.
const FILLER = new Set(
  (
    'a an the some any me my i we us you please give find show want would like need recipe recipes idea ideas ' +
    'for from with on of in to and or make cook can could something tonight today site web ' +
    'un une des du de la le les l d mon ma mes moi je on nous vous svp stp donne donnez donnemoi trouve trouvez montre ' +
    'veux voudrais aimerais faut recette recettes idee idees pour avec sur dans et ou faire cuisiner quelque chose ' +
    'ce soir aujourd hui site'
  ).split(' '),
)

/** Search words from a chat sentence, without the site's name or filler words. */
export function searchWords(text: string, site?: RecipeSite | null): string {
  let t = ` ${titleKey(text)} `
  if (site) {
    for (const part of [titleKey(site.name), titleKey(site.domain), titleKey(site.domain.replace(/\.[a-z]+$/, ''))]) {
      if (part) t = t.split(` ${part} `).join(' ')
    }
  }
  return t
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .slice(0, 8)
    .join(' ')
}

/** A plain Google search link the user opens in the browser (no API, no limit). */
export function searchLink(words: string, domain?: string | null, recipeWord = 'recipe'): string {
  const q = [domain ? `site:${domain}` : '', words, domain ? '' : recipeWord].filter(Boolean).join(' ').trim()
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`
}
