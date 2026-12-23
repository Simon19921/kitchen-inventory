import { LeftoversToEat } from '../components/LeftoversToEat'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type TouchEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'
import { RecipeCard } from '../components/RecipeCard'
import { SearchSuggestions } from '../components/SearchSuggestions'
import { ChooseIngredients } from '../components/ChooseIngredients'
import { WeekPlanLink } from '../components/WeekPlanLink'
import { FavoritesSection } from '../components/FavoritesSection'
import { FoundRecipe } from '../components/FoundRecipe'
import { SavedGoneNotice } from '../components/SavedGoneNotice'
import { Disclosure } from '../components/Disclosure'
import { ChevronRightIcon, PotIcon } from '../components/icons'
import { Button, Card, Segmented, Spinner } from '../components/ui'
import { useServices } from '../services/ServicesContext'
import {
  CUISINES,
  DIFFICULTIES,
  DISHES,
  MAINS,
  MEAL_TYPES,
  METHODS,
  NO_KINDS,
  PROMPT_KEYS,
  RECIPE_SECTIONS,
  ServiceError,
  type Difficulty,
  type HiddenRecipe,
  type MealType,
  type Recipe,
  type RecipeAnswer,
  type RecipeKinds,
  type RecipeRequest,
  type RecipeSite,
} from '../services/types'
import { filterRecipes, hasKinds, kindsRequest, TIME_FILTERS, titleKey, withInventory, type TimeFilter } from '../lib/recipes'
import { occasionsFor } from '../lib/occasions'
import { aiLanguage } from '../lib/aiLanguage'
import { forgetFromChefPick } from '../state/chefPick'
import { useInventory } from '../state/inventory'
import { useMyHousehold } from '../state/household'
import { suggestOnce } from '../state/recipeRequests'
import { useShopping } from '../state/shopping'
import { fromMemory, keepInMemory } from '../lib/memory'
import { quebecDay } from '../lib/week'

/** Fewer recipes than this left by the filters: ask the AI again, with the filters. */
const TOO_FEW = 2
const DEFAULT_MEAL: MealType = 'supper'

/**
 * The meal, time and difficulty filters come back as they were left (owner request 2026-12-19),
 * saved on this phone. The first time, or after Clear filters: supper, any time, any difficulty.
 */
const FILTERS_KEY = 'recipeFilters'
type SavedFilters = { meal: MealType; time: TimeFilter; difficulties: Difficulty[]; noCook: boolean; kinds: RecipeKinds; oneToBuy: boolean }
/** The kinds offered as filters ("other" is only a tag). */
const KIND_ROWS = [
  { key: 'cuisines', label: 'recipes.cuisineLabel', prefix: 'recipes.cuisine', options: CUISINES.filter((c) => c !== 'other') },
  { key: 'mains', label: 'recipes.mainLabel', prefix: 'recipes.main', options: MAINS.filter((m) => m !== 'other') },
  { key: 'dishes', label: 'recipes.dishLabel', prefix: 'recipes.dish', options: DISHES.filter((d) => d !== 'other') },
  { key: 'methods', label: 'recipes.methodLabel', prefix: 'recipes.method', options: [...METHODS] },
] as const
type KindList = (typeof KIND_ROWS)[number]['key']
/** Only known values, from what this phone saved. */
function readKinds(raw: unknown): RecipeKinds {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pick = <T extends string>(all: readonly T[], v: unknown): T[] => (Array.isArray(v) ? all.filter((x) => v.includes(x)) : [])
  return {
    cuisines: pick(CUISINES, r.cuisines).filter((c) => c !== 'other'),
    mains: pick(MAINS, r.mains).filter((m) => m !== 'other'),
    dishes: pick(DISHES, r.dishes).filter((d) => d !== 'other'),
    methods: pick(METHODS, r.methods),
    meatless: r.meatless === true,
  }
}
function readRecipeFilters(): SavedFilters {
  const plain: SavedFilters = { meal: DEFAULT_MEAL, time: 'any', difficulties: [], noCook: false, kinds: NO_KINDS, oneToBuy: false }
  try {
    const raw = JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null') as Partial<SavedFilters> | null
    if (!raw || typeof raw !== 'object') return plain
    return {
      meal: MEAL_TYPES.includes(raw.meal as MealType) ? (raw.meal as MealType) : plain.meal,
      time: TIME_FILTERS.includes(raw.time as TimeFilter) ? (raw.time as TimeFilter) : plain.time,
      difficulties: Array.isArray(raw.difficulties) ? DIFFICULTIES.filter((d) => raw.difficulties!.includes(d)) : plain.difficulties,
      noCook: raw.noCook === true,
      kinds: readKinds(raw.kinds),
      oneToBuy: raw.oneToBuy === true,
    }
  } catch {
    return plain
  }
}
function saveRecipeFilters(f: SavedFilters) {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(f))
  } catch {
    // Private mode or full: the filters just won't come back.
  }
}
/** The filters a request was asked with, to compare with the ones chosen now. */
function filterKey(r: Pick<RecipeRequest, 'maxMinutes' | 'difficulties' | 'cuisines' | 'mains' | 'dishes' | 'methods' | 'meatless'>): string {
  return JSON.stringify([r.maxMinutes ?? null, r.difficulties?.length ? r.difficulties : null, r.cuisines ?? null, r.mains ?? null, r.dishes ?? null, r.methods ?? null, r.meatless ?? null])
}
// Idea chips: filled when chosen (like the filters), outlined otherwise.
const CHIP = 'min-h-touch rounded-pill border px-4 text-left font-medium disabled:opacity-50'
const CHIP_ON = 'border-accent bg-accent text-on-accent'
const CHIP_OFF = 'border-border bg-card-raised text-text'
/** The kinds under "More filters" (meatless is a chip of its own). */
const moreCount = (k: RecipeKinds) => KIND_ROWS.reduce((n, row) => n + k[row.key].length, 0)
/** One kind of filter under More filters: closed at first, unless something in it is chosen. */
function KindGroup({ name, chosen, children }: { name: string; chosen: number; children: ReactNode }) {
  const { t } = useTranslation()
  // Decided once: unchoosing the last one must not close the group under the finger.
  const [open] = useState(chosen > 0)
  return (
    <Disclosure level={null} open={open} title={chosen > 0 ? t('recipes.groupCount', { name, n: chosen }) : name} titleClass="text-sm font-medium text-muted">
      {children}
    </Disclosure>
  )
}
/** The three folds in a row under the question box: one open at a time. */
type Panel = 'filters' | 'ideas' | 'choose'
const TOGGLE = 'flex min-h-[3.25rem] flex-auto flex-col items-center justify-center rounded-card px-2 text-sm font-semibold text-accent'
/** What is chosen behind a fold, under its name: it never makes the button wider. */
const CHOSEN = 'block w-0 min-w-full truncate text-center text-xs font-normal text-text'
const PILL = 'min-h-touch rounded-pill border px-4 font-medium'
/** How far to pull down (px) at the top of the page for new ideas. */
const PULL = 80

/** `at`: when the answer came; `extended`: "More suggestions" added to it. */
type Shown = { request: RecipeRequest; answer: RecipeAnswer; filtered: boolean; language: string; at: number; extended?: boolean }

/** Recipes asked for stay while the app is open, so leaving the screen doesn't lose them. */
const KEEP_MS = 2 * 60 * 60 * 1000
type Kept = { shown: Shown; hidden: string[]; use: string }
const keptKey = (householdId: string, language: string) => `recipes:${householdId}:${language}`

/** What to show again, if it still answers what the page would ask now. */
function readKept(key: string, meal: MealType, noCook: boolean, use: string): Kept | null {
  const kept = fromMemory<Kept>(key, KEEP_MS)
  if (!kept) return null
  const { request, at } = kept.shown
  if (Date.now() - at >= KEEP_MS || request.mealType !== meal || Boolean(request.noCook) !== noCook) return null
  // A new alert (?use=) wins; the meal's suggestions are another day's after midnight.
  if (use && use !== kept.use) return null
  if (request.mode === 'suggest' && quebecDay(new Date(at)) !== quebecDay()) return null
  return kept
}

/**
 * The Recipes tab (Spec 5 feature 6, section 11 note 9): suggestions for the next meal right away,
 * filters, ready-made prompts, chat, Choose ingredients, and the recipe cards.
 */
export function RecipesPage() {
  const { t, i18n } = useTranslation()
  const language = aiLanguage(i18n.resolvedLanguage)
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const householdId = household.id
  const { items, canEdit } = useInventory()
  const shopping = useShopping()

  // As left last time (owner request 2026-12-19); supper the first time.
  const [saved] = useState(readRecipeFilters)
  const [meal, setMeal] = useState<MealType>(saved.meal)
  const [time, setTime] = useState<TimeFilter>(saved.time)
  const [difficulties, setDifficulties] = useState<Difficulty[]>(saved.difficulties)
  // No cooking (2026-12-20): asked of the AI (the server checks the steps), so it asks again.
  const [noCook, setNoCook] = useState(saved.noCook)
  // Cuisine, main ingredient, kind of dish, equipment, meatless (2026-12-21): they narrow what is
  // shown, then ask again with them, like time and difficulty.
  const [kinds, setKinds] = useState<RecipeKinds>(saved.kinds)
  // At most 1 ingredient to buy (SuperCook's idea, 2026-12-21): only narrows what is shown.
  const [oneToBuy, setOneToBuy] = useState(saved.oneToBuy)
  useEffect(() => saveRecipeFilters({ meal, time, difficulties, noCook, kinds, oneToBuy }), [meal, time, difficulties, noCook, kinds, oneToBuy])
  const forMeal = useMemo(() => ({ mealType: meal, ...(noCook ? { noCook: true } : {}) }), [meal, noCook])
  const [text, setText] = useState('')
  // Opened from an expiry alert (/recipes?use=id,id): Choose ingredients, with that food ticked.
  const [params] = useSearchParams()
  const [use] = useState(() => (params.get('use') ?? '').split(',').filter(Boolean))
  const [panel, setPanel] = useState<Panel | null>(use.length > 0 ? 'choose' : null)
  // Once opened, Choose ingredients stays mounted: the ticks survive a look at the filters.
  const [chooseOpened, setChooseOpened] = useState(use.length > 0)
  const [moreFilters, setMoreFilters] = useState(() => moreCount(saved.kinds) > 0)
  const chooser = useRef<HTMLDivElement>(null)
  const ideasButton = useRef<HTMLButtonElement>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  // Counts the ideas picked, to bring their results into view.
  const [picked, setPicked] = useState(0)
  useEffect(() => {
    const heading = resultsHeading.current
    if (!picked || !heading) return
    const { top, bottom } = heading.getBoundingClientRect()
    // Behind the bottom bar (about 80px) is off screen too.
    if (top >= 0 && bottom <= window.innerHeight - 80) return
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
    heading.scrollIntoView?.({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }, [picked])
  const toggle = (p: Panel) => {
    setPanel((now) => (now === p ? null : p))
    if (p === 'choose') setChooseOpened(true)
  }
  // A recipe search opened in the browser: offer to bring the recipe back (M10).
  const [searched, setSearched] = useState(false)
  const [sites, setSites] = useState<RecipeSite[]>([])
  // The season and holidays, in date order from today (M10).
  const occasions = useMemo(() => occasionsFor(new Date()), [])

  // What was here when the screen was left.
  const [restored] = useState(() => readKept(keptKey(householdId, language), saved.meal, saved.noCook, use.join(',')))
  const [shown, setShown] = useState<Shown | null>(restored?.shown ?? null)
  // Ticked under Choose ingredients: kept here, to name them on its button.
  const [chosen, setChosen] = useState<string[]>(() => (use.length > 0 ? use : restored?.shown.request.itemIds ?? []))
  const [loading, setLoading] = useState(false)
  // Still loading, with the first recipes of the new answer on screen.
  const [arriving, setArriving] = useState(false)
  // Nothing of the new answer yet: the big spinner, and no new request from the buttons.
  const waiting = loading && !arriving
  const [error, setError] = useState<ServiceError | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(restored?.hidden))
  const [lastHidden, setLastHidden] = useState<HiddenRecipe | null>(null)
  const [lastAsked, setLastAsked] = useState<{ request: RecipeRequest; filtered: boolean } | null>(restored?.shown ?? null)
  /** More suggestions: asking, or what went wrong, or nothing new came back. */
  const [more, setMore] = useState<'idle' | 'loading' | 'none' | ServiceError>('idle')
  // Cards being used (cooking, I made it, a question): they stay until the filters or the answer change.
  const [inUse, setInUse] = useState<ReadonlySet<string>>(new Set())
  const keepCard = (title: string) => setInUse((s) => (s.has(titleKey(title)) ? s : new Set(s).add(titleKey(title))))
  const releaseCards = () => setInUse(new Set())
  const ticket = useRef(0)
  const hasFood = (items?.length ?? 0) > 0

  // From an alert: straight to the ticked food (it is below the filters and ideas).
  const arrive = use.length > 0 && items !== null
  useEffect(() => {
    if (arrive) chooser.current?.scrollIntoView?.({ block: 'start' })
  }, [arrive])

  const ask = useCallback(
    async (request: RecipeRequest, filtered = false) => {
      const mine = ++ticket.current
      setLoading(true)
      setArriving(false)
      setInUse(new Set())
      setError(null)
      setMore('idle')
      setLastAsked({ request, filtered })
      // Left before the answer: the old one doesn't come back in its place.
      keepInMemory(keptKey(householdId, language), null)
      try {
        const arrived: Recipe[] = []
        // A filter changed while they arrive clears `filtered`: it stays cleared.
        const show = (answer: RecipeAnswer) => setShown((s) => ({ request, answer, language, at: Date.now(), filtered: s?.request === request ? s.filtered : filtered }))
        const answer = await suggestOnce(recipes, householdId, request, language, (recipe) => {
          if (mine !== ticket.current) return
          arrived.push(recipe)
          show({ recipes: [...arrived], cached: false, usage: null, searchSuggestionsHtml: null, fallback: null })
          setArriving(true)
        })
        if (mine !== ticket.current) return
        show(answer)
      } catch (e) {
        if (mine !== ticket.current) return
        setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
      } finally {
        if (mine === ticket.current) {
          setLoading(false)
          setArriving(false)
        }
      }
    },
    [recipes, language, householdId],
  )

  // Suggestions for the meal as soon as the tab opens (kept for the day: usually no AI request).
  // Restored results need no request until the meal (or language) changes.
  const [covered] = useState(() => (restored ? { forMeal, language } : null))
  useEffect(() => {
    if (covered?.forMeal === forMeal && covered.language === language) return
    // ask() talks to the server, then sets state with the answer.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hasFood) void ask({ mode: 'suggest', ...forMeal })
  }, [hasFood, forMeal, ask, covered, language])

  // Recipes hidden (or shown again) elsewhere since they were kept.
  useEffect(() => {
    if (!restored) return
    const before = new Set(restored.hidden)
    recipes
      .hidden(householdId)
      .then((rows) => setHidden((now) => new Set([...rows.map((h) => titleKey(h.title)), ...[...now].filter((t) => !before.has(t))])))
      .catch(() => undefined)
  }, [restored, recipes, householdId])

  // The plain suggestions are kept for the day already: only what was asked for is kept here.
  useEffect(() => {
    if (!shown || loading || error) return
    // Never what came from Google Search.
    const worth = (shown.request.mode !== 'suggest' || shown.extended) && !shown.answer.searchSuggestionsHtml
    keepInMemory(keptKey(householdId, shown.language), worth ? ({ shown, hidden: [...hidden], use: use.join(',') } satisfies Kept) : null)
  }, [shown, loading, error, hidden, use, householdId])

  useEffect(() => {
    recipes
      .sites(household.id)
      .then(setSites)
      .catch(() => undefined)
  }, [recipes, household.id])

  const visible = useMemo(() => {
    if (!shown) return []
    // Checked against the inventory as it is now: food added since (or that the AI missed) counts.
    const all = items ? shown.answer.recipes.map((r) => withInventory(r, items)) : shown.answer.recipes
    // Food used on another phone must not take away a card in use.
    return all.filter((r) => filterRecipes([r], { time, difficulties, kinds, oneToBuy: oneToBuy && !inUse.has(titleKey(r.title)) }, hidden).length > 0)
  }, [shown, time, difficulties, kinds, oneToBuy, hidden, items, inUse])

  // The filters narrow what is shown; with too few left, ask again with the filters (once).
  const narrowed = time !== 'any' || difficulties.length > 0 || hasKinds(kinds)
  const fromSearch = Boolean(shown?.answer.searchSuggestionsHtml || shown?.answer.fallback)
  useEffect(() => {
    // Asked once with these very filters already: no more. (A filter chosen while that answer was
    // on its way still asks.)
    const current = filterKey({ maxMinutes: time === 'any' ? undefined : time, difficulties, ...kindsRequest(kinds) })
    // After a failure it waits for Try again or another filter: never again by itself.
    if (!shown || loading || error || !narrowed || fromSearch || inUse.size > 0 || (shown.filtered && filterKey(shown.request) === current) || visible.length >= TOO_FEW) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void ask({ ...shown.request, maxMinutes: time === 'any' ? undefined : time, difficulties, ...kindsRequest(kinds), refresh: undefined }, true)
  }, [shown, loading, error, narrowed, fromSearch, visible.length, inUse, time, difficulties, kinds, ask])

  function changeFilter(apply: () => void) {
    apply()
    releaseCards()
    // A new filter may ask again once more.
    setError(null)
    setShown((s) => (s ? { ...s, filtered: false } : s))
  }

  const refresh = useCallback(() => {
    if (!shown || loading) return
    void ask({ ...shown.request, refresh: true }, shown.filtered)
  }, [shown, loading, ask])

  // More suggestions (owner request 2026-12-19): different ones, added under those shown.
  async function loadMore() {
    if (!shown || loading || more === 'loading') return
    const mine = ticket.current
    const base = shown
    setMore('loading')
    try {
      const request: RecipeRequest = {
        ...base.request,
        refresh: undefined,
        maxMinutes: time === 'any' ? undefined : time,
        difficulties: difficulties.length ? difficulties : undefined,
        ...kindsRequest(kinds),
        shownTitles: base.answer.recipes.map((r) => r.title),
      }
      const seen = new Set(base.answer.recipes.map((r) => titleKey(r.title)))
      let added = 0
      // Appended to the answer they were asked from, as they arrive; then the rest and the usage.
      const append = (list: Recipe[], usage: RecipeAnswer['usage'] = null) => {
        const fresh = list.filter((r) => !seen.has(titleKey(r.title)) && !hidden.has(titleKey(r.title)))
        fresh.forEach((r) => seen.add(titleKey(r.title)))
        added += fresh.length
        setShown((s) =>
          s?.request === base.request ? { ...s, extended: s.extended || fresh.length > 0, answer: { ...s.answer, recipes: [...s.answer.recipes, ...fresh], cached: false, usage: usage ?? s.answer.usage } } : s,
        )
      }
      const answer = await recipes.suggest(householdId, request, language, (recipe) => {
        if (mine === ticket.current) append([recipe])
      })
      if (mine !== ticket.current) return
      append(answer.recipes, answer.usage)
      setMore(added ? 'idle' : 'none')
    } catch (e) {
      if (mine === ticket.current) setMore(e instanceof ServiceError ? e : new ServiceError('unknown'))
    }
  }

  const filtersSet = time !== 'any' || difficulties.length > 0 || meal !== DEFAULT_MEAL || noCook || hasKinds(kinds) || oneToBuy
  // What the folded Filters button says: the meal, and how many other filters are on.
  const active = (time !== 'any' ? 1 : 0) + difficulties.length + (noCook ? 1 : 0) + (kinds.meatless ? 1 : 0) + (oneToBuy ? 1 : 0) + moreCount(kinds)
  function toggleKind(list: KindList, value: string) {
    changeFilter(() =>
      setKinds((k) => {
        const now = k[list] as string[]
        return { ...k, [list]: now.includes(value) ? now.filter((x) => x !== value) : [...now, value] }
      }),
    )
  }
  function resetFilters() {
    changeFilter(() => setKinds(NO_KINDS))
    setOneToBuy(false)
    setTime('any')
    setDifficulties([])
    setNoCook(false)
    setMeal(DEFAULT_MEAL)
  }

  /** The ready-made prompt or occasion shown now, if any ("Just suggestions" otherwise). */
  const idea = shown?.request.mode === 'prompt' ? `prompt:${shown.request.promptKey}` : shown?.request.mode === 'occasion' ? `occasion:${shown.request.occasion}` : null
  const plain = !shown || shown.request.mode === 'suggest'
  const ideaName = idea && t(`recipes.${idea.replace(':', '.')}`)
  const chosenNames = chosen.flatMap((id) => items?.find((i) => i.id === id)?.name ?? [])

  // An idea picked: the panel closes so its results are seen; focus goes back to its button.
  function pickIdea(request: RecipeRequest) {
    setPanel(null)
    ideasButton.current?.focus({ preventScroll: true })
    setPicked((n) => n + 1)
    void ask(request)
  }

  function occasionChip({ key, now }: (typeof occasions)[number]) {
    const on = idea === `occasion:${key}`
    return (
      <button
        key={key}
        type="button"
        aria-pressed={on}
        disabled={waiting}
        onClick={() => pickIdea({ mode: 'occasion', ...forMeal, occasion: key })}
        className={`${CHIP} inline-flex items-center gap-2 ${on ? CHIP_ON : CHIP_OFF}`}
      >
        {/* In season now: a dot, not a highlight (a highlight means "chosen"). */}
        {now && <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${on ? 'bg-on-accent' : 'bg-accent'}`} />}
        {t(`recipes.occasion.${key}`)}
        {now && (
          <>
            {' '}
            <span className="sr-only">{t('recipes.inSeasonShort')}</span>
          </>
        )}
      </button>
    )
  }

  // Pull down at the top of the page for new ideas.
  const pullStart = useRef<number | null>(null)
  const onTouchStart = (e: TouchEvent) => {
    // Cooking mode and the photo viewer are portals: their touches bubble here in React, but not in the page.
    const onPage = e.currentTarget.contains(e.target as Node)
    pullStart.current = onPage && window.scrollY <= 0 ? e.touches[0].clientY : null
  }
  const onTouchEnd = (e: TouchEvent) => {
    if (pullStart.current !== null && e.changedTouches[0].clientY - pullStart.current > PULL) refresh()
    pullStart.current = null
  }

  function submitChat(e: FormEvent) {
    e.preventDefault()
    const value = text.trim()
    if (value) void ask({ mode: 'chat', ...forMeal, text: value })
  }

  async function hide(recipe: Recipe) {
    try {
      const row = await recipes.hide(household.id, recipe.title)
      forgetFromChefPick(household.id, recipe.title)
      setHidden((h) => new Set(h).add(titleKey(recipe.title)))
      setLastHidden(row)
    } catch (e) {
      setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    }
  }

  async function undoHide() {
    if (!lastHidden) return
    const row = lastHidden
    try {
      await recipes.unhide(row.id)
      setHidden((h) => {
        const next = new Set(h)
        next.delete(titleKey(row.title))
        return next
      })
      setLastHidden(null)
    } catch (e) {
      setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    }
  }


  const heading = !shown
    ? t(`recipes.forMeal.${meal}`)
    : shown.request.mode === 'prompt' && shown.request.promptKey
      ? t(`recipes.prompt.${shown.request.promptKey}`)
      : shown.request.mode === 'occasion' && shown.request.occasion
        ? t(`recipes.occasion.${shown.request.occasion}`)
      : shown.request.mode === 'chat'
        ? t('recipes.forChat', { text: shown.request.text })
        : shown.request.mode === 'ingredients'
          ? t('recipes.forIngredients')
          : t(`recipes.forMeal.${shown.request.mealType}`)

  if (items !== null && !hasFood && inUse.size === 0) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('pages.recipes')} />
        <EmptyState icon={<PotIcon width={32} height={32} />}>{t('empty.recipes')}</EmptyState>
        <Link to="/inventory" className="flex min-h-touch items-center justify-center rounded-pill bg-accent px-4 font-semibold text-on-accent">
          {t(canEdit ? 'empty.addFood' : 'pages.inventory')}
        </Link>
      </div>
    )
  }

  const answer = shown?.answer
  return (
    <div className="flex flex-col gap-4" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <PageHeader title={t('pages.recipes')} />

      <SavedGoneNotice />
      <div className="flex gap-2">
        <FavoritesSection />
        <WeekPlanLink />
      </div>

      <form onSubmit={submitChat} className="flex gap-2">
        <label htmlFor="recipe-ask" className="sr-only">
          {t('recipes.askLabel')}
        </label>
        <input
          id="recipe-ask"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('recipes.askPlaceholder')}
          enterKeyHint="send"
          className="min-h-touch min-w-0 flex-1 rounded-pill border border-border bg-card px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <button
          type="submit"
          aria-label={t('recipes.ask')}
          disabled={!text.trim() || waiting}
          className="flex size-touch shrink-0 items-center justify-center rounded-pill bg-accent text-on-accent disabled:opacity-50"
        >
          <ChevronRightIcon width={22} height={22} />
        </button>
      </form>

      {/* Filters, quick ideas and Choose ingredients fold into one row: the recipes start sooner. */}
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={panel === 'filters'} aria-controls="recipe-filters" onClick={() => toggle('filters')} className={`${TOGGLE} ${panel === 'filters' ? 'bg-card-raised' : 'bg-card'}`}>
          {t('recipes.filtersTitle')}{' '}
          <span className={`block text-xs font-normal whitespace-nowrap ${filtersSet ? 'text-text' : 'text-muted'}`}>
            {t(`recipes.meal.${meal}`)}
            {active > 0 && ` · +${active}`}
          </span>
        </button>
        <button ref={ideasButton} type="button" aria-expanded={panel === 'ideas'} aria-controls="recipe-ideas" aria-label={ideaName ? undefined : t('recipes.ideasTitle')} onClick={() => toggle('ideas')} className={`${TOGGLE} ${panel === 'ideas' ? 'bg-card-raised' : 'bg-card'}`}>
          {t('recipes.ideasShort')} {ideaName && <span className={CHOSEN}>{ideaName}</span>}
        </button>
        <button type="button" aria-expanded={panel === 'choose'} aria-controls="recipe-choose" aria-label={chosenNames.length ? undefined : t('choose.title')} onClick={() => toggle('choose')} className={`${TOGGLE} ${panel === 'choose' ? 'bg-card-raised' : 'bg-card'}`}>
          {t('choose.short')}{' '}
          {chosenNames.length > 0 && (
            // How many more stays readable however long the first name is.
            <span className="flex w-0 min-w-full justify-center gap-1 text-xs font-normal text-text">
              <span className="truncate">{chosenNames[0]}</span>
              {chosenNames.length > 1 && <span className="shrink-0">+{chosenNames.length - 1}</span>}
            </span>
          )}
        </button>
      </div>

      {panel === 'filters' && (
        <Card className="flex flex-col gap-3">
          <div id="recipe-filters" className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted" aria-hidden="true">
                {t('recipes.mealLabel')}
              </span>
              <Segmented scroll label={t('recipes.mealLabel')} value={meal} onChange={setMeal} options={MEAL_TYPES.map((m) => ({ value: m, label: t(`recipes.meal.${m}`) }))} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted" aria-hidden="true">
                {t('recipes.timeLabel')}
              </span>
              <Segmented
                scroll
                label={t('recipes.timeLabel')}
                value={String(time)}
                onChange={(v) => changeFilter(() => setTime(v === 'any' ? 'any' : (Number(v) as TimeFilter)))}
                options={TIME_FILTERS.map((f) => ({ value: String(f), label: t(`recipes.time.${f}`) }))}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted" aria-hidden="true">
                {t('recipes.difficultyLabel')}
              </span>
              <div role="group" aria-label={t('recipes.difficultyLabel')} className="flex flex-wrap gap-2">
                {DIFFICULTIES.map((d) => {
                  const on = difficulties.includes(d)
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => changeFilter(() => setDifficulties((ds) => (on ? ds.filter((x) => x !== d) : [...ds, d])))}
                      className={`${PILL} ${on ? CHIP_ON : 'border-border text-text'}`}
                    >
                      {t(`recipes.difficulty.${d}`)}
                    </button>
                  )
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={noCook} aria-describedby="recipe-nocook-hint" onClick={() => setNoCook((v) => !v)} className={`${PILL} ${noCook ? CHIP_ON : 'border-border text-text'}`}>
                {t('recipes.noCook')}
              </button>
              <button type="button" aria-pressed={kinds.meatless} aria-describedby="recipe-meatless-hint" onClick={() => changeFilter(() => setKinds((k) => ({ ...k, meatless: !k.meatless })))} className={`${PILL} ${kinds.meatless ? CHIP_ON : 'border-border text-text'}`}>
                {t('recipes.meatless')}
              </button>
              <button type="button" aria-pressed={oneToBuy} aria-describedby="recipe-onetobuy-hint" onClick={() => {
                releaseCards()
                setOneToBuy((v) => !v)
              }} className={`${PILL} ${oneToBuy ? CHIP_ON : 'border-border text-text'}`}>
                {t('recipes.oneToBuy')}
              </button>
              <p id="recipe-nocook-hint" className="sr-only">
                {t('recipes.noCookHint')}
              </p>
              <p id="recipe-meatless-hint" className="sr-only">
                {t('recipes.meatlessHint')}
              </p>
              <p id="recipe-onetobuy-hint" className="sr-only">
                {t('recipes.oneToBuyHint')}
              </p>
            </div>
            <button type="button" aria-expanded={moreFilters} onClick={() => setMoreFilters((o) => !o)} className="flex min-h-touch items-center gap-1 self-start font-medium text-accent">
              {moreCount(kinds) > 0 ? t('recipes.moreFiltersCount', { n: moreCount(kinds) }) : t('recipes.moreFilters')}
              <ChevronRightIcon width={18} height={18} className={`transition-transform ${moreFilters ? '-rotate-90' : 'rotate-90'}`} />
            </button>
            {moreFilters && (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted">{t('recipes.kindsHint')}</p>
                {KIND_ROWS.map((row) => (
                  <KindGroup key={row.key} name={t(row.label)} chosen={kinds[row.key].length}>
                    <div role="group" aria-label={t(row.label)} className="flex flex-wrap gap-2">
                      {row.options.map((v) => {
                        const on = (kinds[row.key] as string[]).includes(v)
                        return (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggleKind(row.key, v)}
                            className={`min-h-touch max-w-full rounded-pill border px-4 font-medium ${on ? 'border-accent bg-accent text-on-accent' : 'border-border text-text'}`}
                          >
                            {t(`${row.prefix}.${v}`)}
                          </button>
                        )
                      })}
                    </div>
                  </KindGroup>
                ))}
              </div>
            )}
            {filtersSet && (
              <Button variant="ghost" onClick={resetFilters} className="self-start">
                {t('recipes.resetFilters')}
              </Button>
            )}
          </div>
        </Card>
      )}

      {panel === 'ideas' && (
        <Card className="flex flex-col gap-3">
          <div id="recipe-ideas" className="flex flex-col gap-3">
            <button
              type="button"
              aria-pressed={plain}
              disabled={waiting}
              onClick={() => pickIdea({ mode: 'suggest', ...forMeal })}
              className={`${CHIP} self-start ${plain ? CHIP_ON : CHIP_OFF}`}
            >
              {t('recipes.justSuggestions')}
            </button>
            <section aria-label={t('recipes.promptsLabel')} className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted" aria-hidden="true">
                {t('recipes.promptsLabel')}
              </span>
              <div className="flex flex-wrap gap-2">
                {PROMPT_KEYS.map((key) => {
                  const on = idea === `prompt:${key}`
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      disabled={waiting}
                      onClick={() => pickIdea({ mode: 'prompt', ...forMeal, promptKey: key })}
                      className={`${CHIP} ${on ? CHIP_ON : CHIP_OFF}`}
                    >
                      {t(`recipes.prompt.${key}`)}
                    </button>
                  )
                })}
              </div>
            </section>
            <section aria-label={t('recipes.occasionsLabel')} className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted" aria-hidden="true">
                {t('recipes.occasionsLabel')}
              </span>
              {occasions.some((o) => o.now) && <div className="flex flex-wrap gap-2">{occasions.filter((o) => o.now).map(occasionChip)}</div>}
              {occasions.some((o) => o.now) && (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-accent" />
                  {t('recipes.inSeasonNow')}
                </p>
              )}
              {occasions.some((o) => !o.now) && (
                <Disclosure level={null} title={t('recipes.otherOccasions')} titleClass="text-sm font-medium text-muted" open={occasions.some((o) => !o.now && idea === `occasion:${o.key}`)}>
                  <div className="flex flex-wrap gap-2">{occasions.filter((o) => !o.now).map(occasionChip)}</div>
                </Disclosure>
              )}
            </section>
          </div>
        </Card>
      )}

      {chooseOpened && (
        <div ref={chooser} id="recipe-choose" hidden={panel !== 'choose'} className="scroll-mt-4">
          <Card>
            {items !== null && (
              <ChooseIngredients
                items={items}
                chosen={chosen}
                onChosen={setChosen}
                sites={sites}
                meal={meal}
                disabled={waiting}
                onSuggest={(itemIds, site) => void ask({ mode: 'ingredients', ...forMeal, itemIds, site: site ?? undefined })}
                onBrowserSearch={() => setSearched(true)}
              />
            )}
          </Card>
        </div>
      )}

      {searched && <FoundRecipe onClose={() => setSearched(false)} />}

      {/* No cooking: the leftovers to reheat come first, with no AI (2026-12-20). */}
      {(noCook || (shown?.request.mode === 'prompt' && shown.request.promptKey === 'nocook')) && <LeftoversToEat reheat />}

      <section aria-labelledby="recipes-results" aria-busy={loading} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-end gap-x-2">
          <h2 ref={resultsHeading} id="recipes-results" className="min-w-[7rem] flex-1 scroll-mt-4 text-lg font-bold">
            {heading}
          </h2>
          {shown && !fromSearch && (
            <Button variant="ghost" disabled={loading} onClick={refresh} title={t('recipes.pullHint')}>
              {t('recipes.refresh')}
            </Button>
          )}
        </div>

        {lastHidden && (
          <div role="status" className="flex items-center gap-2 rounded-card border border-border px-4 py-2 text-sm">
            <span className="flex-1">{t('recipe.hidden', { title: lastHidden.title })}</span>
            <Button variant="ghost" onClick={() => void undoHide()}>
              {t('recipe.undo')}
            </Button>
          </div>
        )}

        {waiting ? (
          <div role="status" className="flex items-center justify-center gap-3 py-10 text-muted">
            <Spinner className="size-8 text-accent" />
            {t('recipes.loading')}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col gap-2 rounded-card border border-warn p-4">
            <p>{error.code === 'household_limit' ? t('recipes.limit') : t(`errors.${error.code}`)}</p>
            {lastAsked && (
              <Button variant="ghost" onClick={() => void ask(lastAsked.request, lastAsked.filtered)}>
                {t('common.retry')}
              </Button>
            )}
          </div>
        ) : answer?.fallback ? (
          <div role="status" className="flex flex-col gap-3 rounded-card border border-border p-4">
            <p>{t(`fallback.${answer.fallback.reason}`, { site: answer.fallback.site })}</p>
            <a
              href={answer.fallback.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setSearched(true)}
              className="flex min-h-touch items-center justify-center rounded-pill bg-accent px-4 text-center font-semibold text-on-accent"
            >
              {t('fallback.open', { site: answer.fallback.site })}
            </a>
          </div>
        ) : shown && visible.length === 0 && !loading ? (
          <p className="rounded-card bg-card p-4 text-muted">{t('recipes.noneMatch')}</p>
        ) : (
          <>
            {answer?.cached && <p className="text-sm text-muted">{t('recipes.kept')}</p>}
            {RECIPE_SECTIONS.map((section) => {
              // With favorites, the suggestions come in sections (M7); otherwise all are "have".
              const list = visible.filter((r) => (r.section ?? 'have') === section)
              if (list.length === 0) return null
              return (
                <div key={section} className="flex flex-col gap-3">
                  {section !== 'have' && <h2 className="pt-2 text-lg font-bold">{t(`recipes.section.${section}`)}</h2>}
                  {list.map((r) => (
                    <RecipeCard key={titleKey(r.title)} recipe={r} onAddMissing={shopping.addMissing} onHide={(x) => void hide(x)} onUse={() => keepCard(r.title)} disabled={!shopping.canEdit} />
                  ))}
                </div>
              )
            })}
            {loading && (
              <div role="status" className="flex items-center justify-center gap-2 py-2 text-sm text-muted">
                <Spinner className="size-5 text-accent" />
                {t('recipes.moreComing')}
              </div>
            )}
            {shown && !fromSearch && !loading && visible.length > 0 && (
              <div className="flex flex-col gap-2">
                <Button variant="secondary" busy={more === 'loading'} disabled={more === 'loading'} onClick={() => void loadMore()}>
                  {t('recipes.more')}
                </Button>
                {more === 'none' && (
                  <p role="status" className="text-sm text-muted">
                    {t('recipes.noMore')}
                  </p>
                )}
                {more instanceof ServiceError && (
                  <p role="alert" className="text-sm text-warn">
                    {more.code === 'household_limit' ? t('recipes.limit') : t(`errors.${more.code}`)}
                  </p>
                )}
              </div>
            )}
            {answer?.searchSuggestionsHtml && (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted">{t('recipe.foundWithGoogle')}</p>
                <SearchSuggestions html={answer.searchSuggestionsHtml} />
              </div>
            )}
            {answer?.usage && <p className="text-sm text-muted">{t('recipes.usage', answer.usage)}</p>}
          </>
        )}
      </section>

      <Link to="/recipes/link" className="flex min-h-touch items-center justify-center gap-1 text-accent">
        {t('favorites.fromLink')}
        <ChevronRightIcon width={18} height={18} />
      </Link>
    </div>
  )
}

