// Notification texts, English and Québec French (the app's i18n files are not available to the
// functions). Push notifications are drawn by the phone: a title, a short body and the screen to
// open when tapped (Spec section 11, deviation 12).
export type Language = 'en' | 'fr-CA'

/** household: its name, so a person in several households knows where the food is. */
/** leftovers: leftovers in the fridge, which come the day before and on their last day (2026-12-20). */
export type AlertItem = { id: string; name: string; daysLeft: number; household?: string; leftovers?: boolean }

export type Notice = { title: string; body: string; url: string; tag: string }

const MAX_IN_BODY = 4
const MAX_IDS = 20

function when(lang: Language, days: number): string {
  if (lang === 'fr-CA') return days <= 0 ? 'aujourd’hui' : days === 1 ? 'demain' : `dans ${days} jours`
  return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** One notification for a person's morning digest (null when nothing expires). Chef Popote signs
 *  it at the end (owner request 2026-12-22): the food comes first, as phones cut long texts. The
 *  alert screen has the button to the ideas. Same words as alerts.* in the app (Android app). */
export function expiryNotice(lang: Language, items: AlertItem[]): Notice | null {
  if (items.length === 0) return null
  const url = `/alert?items=${items.slice(0, MAX_IDS).map((i) => i.id).join(',')}`
  if (items.length === 1) {
    const [i] = items
    // Leftovers: eat them, or freeze them while there is time (not on their last day).
    if (i.leftovers && i.daysLeft <= 0) {
      return lang === 'fr-CA'
        ? { title: `${i.name} : dernier jour`, body: 'Mangez-les aujourd’hui, sinon jetez-les.', url, tag: 'expiry' }
        : { title: `${i.name}: last day`, body: 'Eat them today, or throw them out.', url, tag: 'expiry' }
    }
    // Further off (a date the person changed), they read like any other food.
    if (i.leftovers && i.daysLeft <= 1) {
      return lang === 'fr-CA'
        ? { title: `${i.name} : à manger d’ici demain`, body: 'Ou congelez-les : ils se gardent environ 2 mois.', url, tag: 'expiry' }
        : { title: `${i.name}: eat by tomorrow`, body: 'Or freeze them: they keep about 2 months.', url, tag: 'expiry' }
    }
    return lang === 'fr-CA'
      ? { title: `${i.name} expire bientôt !`, body: `Expire ${when(lang, i.daysLeft)}. Chef Popote a des idées.`, url, tag: 'expiry' }
      : { title: `${i.name} is expiring soon!`, body: `Expires ${when(lang, i.daysLeft)}. Chef Popote has ideas for it.`, url, tag: 'expiry' }
  }
  // Items from more than one household: each names its household.
  const several = new Set(items.map((i) => i.household ?? '')).size > 1
  const listed = items.slice(0, MAX_IN_BODY).map((i) => `${i.name} (${several && i.household ? `${i.household}, ` : ''}${when(lang, i.daysLeft)})`)
  const more = items.length - listed.length
  const tail = more > 0 ? (lang === 'fr-CA' ? ` et ${more} autre${more > 1 ? 's' : ''}` : ` and ${more} more`) : ''
  return lang === 'fr-CA'
    ? { title: `${items.length} aliments expirent bientôt`, body: `${listed.join(', ')}${tail}. Chef Popote a des idées.`, url, tag: 'expiry' }
    : { title: `${items.length} items expire soon`, body: `${listed.join(', ')}${tail}. Chef Popote has ideas.`, url, tag: 'expiry' }
}

/** How long the push service keeps an alert for a phone that is off. "Take out tonight, for
 *  tomorrow" must not arrive the next morning: it would name the wrong day. */
export const secondsKept = (notice: Notice) => (notice.tag === 'thaw' ? 3 : 12) * 3600

/** Foods to take out of the freezer tonight, with the meals of tomorrow that need them. */
export type ThawEntry = { household: string | null; foods: string[]; meals: string[] }

/** The evening "take it out of the freezer" alert (owner request 2026-12-23); null when nothing
 *  has to come out. Same words as alerts.thaw* in the app (Android app). */
export function thawNotice(lang: Language, entries: ThawEntry[]): Notice | null {
  // A person in several households: each food names its household.
  const foods = [...new Set(entries.flatMap((e) => e.foods.map((f) => (e.household ? `${f} (${e.household})` : f))))]
  if (foods.length === 0) return null
  const meals = [...new Set(entries.flatMap((e) => (e.foods.length ? e.meals : [])))].join(', ')
  const listed = foods.slice(0, MAX_IN_BODY).join(', ')
  const more = foods.length - MAX_IN_BODY
  const tail = more > 0 ? (lang === 'fr-CA' ? ` et ${more} autre${more > 1 ? 's' : ''}` : ` and ${more} more`) : ''
  const list = cap(`${listed}${tail}`)
  return lang === 'fr-CA'
    ? { title: 'À sortir du congélateur ce soir', body: `${list}, pour demain\u00a0: ${meals}.`, url: '/recipes/week', tag: 'thaw' }
    : { title: 'Take out of the freezer tonight', body: `${list}, for tomorrow: ${meals}.`, url: '/recipes/week', tag: 'thaw' }
}

/** The answer to "Send a test now" when nothing is about to expire. */
export function testNotice(lang: Language, daysBefore: number): Notice {
  const span =
    lang === 'fr-CA'
      ? daysBefore <= 0 ? 'aujourd’hui' : daysBefore === 1 ? 'aujourd’hui ni demain' : `d’ici ${daysBefore} jours`
      : daysBefore <= 0 ? 'today' : daysBefore === 1 ? 'today or tomorrow' : `in the next ${daysBefore} days`
  return lang === 'fr-CA'
    ? { title: 'Les alertes fonctionnent', body: cap(`rien n’expire ${span}.`), url: '/inventory', tag: 'expiry-test' }
    : { title: 'Expiry alerts work', body: cap(`nothing expires ${span}.`), url: '/inventory', tag: 'expiry-test' }
}

/** The evening reminder (owner request 2026-12-19): opens the "Anything to update?" screen. */
export function eatNotice(lang: Language): Notice {
  return lang === 'fr-CA'
    ? { title: 'Avez-vous mangé quelque chose de l’inventaire aujourd’hui\u00a0?', body: 'Touchez pour le mettre à jour.', url: '/eaten', tag: 'eat' }
    : { title: 'Did you eat anything from the inventory today?', body: 'Tap to update it.', url: '/eaten', tag: 'eat' }
}
