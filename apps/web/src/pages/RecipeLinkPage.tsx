import { PasteLinkButton } from '../components/PasteLinkButton'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { RecipeCard } from '../components/RecipeCard'
import { Button, Spinner } from '../components/ui'
import { aiLanguage } from '../lib/aiLanguage'
import { fromMemory, keepInMemory } from '../lib/memory'
import { preparePhoto } from '../lib/photos'
import { cleanDomain, findLink, withInventory } from '../lib/recipes'
import { useServices } from '../services/ServicesContext'
import { MAX_RECIPE_PHOTOS, ServiceError, type CopiedRecipe, type LinkAnswer, type Recipe } from '../services/types'
import { useCan, useMyHousehold } from '../state/household'
import { forgetFromChefPick } from '../state/chefPick'
import { useInventory } from '../state/inventory'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'

/** Shared text this long (the link left out) is a recipe's text, not a page title. */
const SHARED_RECIPE_TEXT = 150
/** The function's own minimum for a recipe's text. */
const MIN_TEXT = 40
/** The same page: no #part, no slash at the end, letter case of the address ignored. */
const samePage = (a: string, b: string) => {
  const key = (u: string) => u.replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase()
  return key(a) === key(b)
}

/**
 * Add a recipe (M7, Spec 5 feature 6): a page shared to the installed app (Android share
 * target: /recipes/link?title=…&text=…&url=…) is read at once; on iPhone and computers the link
 * is pasted. Google reads the page; the card can be saved or starred.
 * Owner request 2026-12-19: or the recipe's text, pasted or shared (text selected in the
 * browser), or a photo of a cookbook page, for sites that refuse the reader and recipes that
 * aren't on the web. The photo stays in memory only.
 */
function hashText(hash: string): string {
  if (!hash.startsWith('#text=')) return ''
  try {
    return decodeURIComponent(hash.slice(6))
  } catch {
    return ''
  }
}

/** The recipe read stays while the app is open, so leaving the screen doesn't lose it. */
const KEEP_MS = 2 * 60 * 60 * 1000
type Kept = { answer: LinkAnswer; message: string | null; text: string; shared: string; at: number }

export function RecipeLinkPage() {
  // The "recipes and list" level uses no photo requests.
  const canUsePhotos = useCan().editInventory
  const { t, i18n } = useTranslation()
  const language = aiLanguage(i18n.resolvedLanguage)
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const householdId = household.id
  const shopping = useShopping()
  const kept = useSavedRecipes()
  const { items } = useInventory()
  const [params] = useSearchParams()
  const { hash } = useLocation()
  // The Android app puts a page's text after #text= (never sent to the server, and no length limit).
  const textParam = params.get('text') ?? hashText(hash)
  // Browsers put the link in "url" or in "text" (often after the page title).
  const shared = [params.get('url'), textParam, params.get('title')].filter(Boolean).join(' ')
  // Text selected in the browser and shared comes with a link to the page: the text is the recipe.
  const sharedLink = findLink(shared)
  // Chrome puts the selection in quotes, then the page's link.
  const sharedText = textParam.replace(sharedLink ?? '\u0000', '').trim().replace(/^["“«\s]+|["”»\s]+$/gu, '')
  const sharedIsRecipe = sharedText.length >= SHARED_RECIPE_TEXT
  // What was read before the screen was left; something newly shared wins over it.
  const keptKey = `link:${householdId}:${language}`
  const [restored] = useState(() => {
    const kept = fromMemory<Kept>(keptKey, KEEP_MS)
    return kept && Date.now() - kept.at < KEEP_MS && (!shared || shared === kept.shared) ? kept : null
  })
  const [text, setText] = useState(() => restored?.text ?? (sharedIsRecipe ? '' : (sharedLink ?? shared)))
  const [copied, setCopied] = useState(() => (sharedIsRecipe ? sharedText : ''))
  const [copiedShort, setCopiedShort] = useState(false)
  const [loading, setLoading] = useState<'link' | 'copied' | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const [tooManyPhotos, setTooManyPhotos] = useState(false)
  const lastCopied = useRef<CopiedRecipe | null>(null)
  const result = useRef<HTMLElement>(null)
  const [answer, setAnswer] = useState<LinkAnswer | null>(restored?.answer ?? null)
  const answeredAt = useRef(restored?.at ?? 0)
  // Each answer gets a card of its own: what was added or edited on the last one doesn't carry over.
  const [answers, setAnswers] = useState(0)
  const got = useCallback((a: LinkAnswer) => {
    answeredAt.current = Date.now()
    setAnswers((n) => n + 1)
    setAnswer(a)
  }, [])
  const [error, setError] = useState<ServiceError | null>(null)
  const [message, setMessage] = useState<string | null>(restored?.message ?? null)
  const ticket = useRef(0)

  const read = useCallback(
    async (value: string) => {
      const mine = ++ticket.current
      keepInMemory(keptKey, null)
      setAnswer(null)
      setMessage(null)
      // Only the link leaves the phone, not the rest of the shared text.
      const link = findLink(value)
      if (!link) {
        setError(new ServiceError('bad_link'))
        return
      }
      setError(null)
      lastCopied.current = null
      // A page the household saved already opens from there: no AI request.
      const already = kept.saved?.find((r) => r.recipe.source && samePage(r.recipe.source.url, link))
      if (already?.recipe.source) {
        got({ recipe: withInventory(already.recipe, items ?? []), reason: null, site: already.recipe.source.site, kind: 'recipe', usage: null })
        setMessage(t('link.alreadySaved'))
        return
      }
      setLoading('link')
      try {
        const a = await recipes.readLink(householdId, link, language)
        if (mine === ticket.current) got(a)
      } catch (e) {
        if (mine === ticket.current) setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
      } finally {
        if (mine === ticket.current) setLoading(null)
      }
    },
    [recipes, language, householdId, kept.saved, items, t, got, keptKey],
  )

  /** page: the page the text was copied from (shared with it from Chrome, or Use this recipe in the
   *  Android app's browser): it becomes the card's source, and a page saved already opens from there. */
  const readCopied = useCallback(
    async (from: CopiedRecipe, page?: string | null) => {
      const mine = ++ticket.current
      keepInMemory(keptKey, null)
      setAnswer(null)
      setMessage(null)
      setError(null)
      lastCopied.current = from
      // Without its #fragment (Chrome adds the selected words to it).
      page = page?.replace(/#.*$/, '') || null
      const site = page ? cleanDomain(page) : null
      const already = page && site ? kept.saved?.find((r) => r.recipe.source && samePage(r.recipe.source.url, page)) : undefined
      if (already?.recipe.source) {
        got({ recipe: withInventory(already.recipe, items ?? []), reason: null, site: already.recipe.source.site, kind: 'recipe', usage: null })
        setMessage(t('link.alreadySaved'))
        return
      }
      setLoading('copied')
      // The form is under the result: bring the answer into view.
      result.current?.scrollIntoView?.({ block: 'start' })
      try {
        const a = await recipes.readCopied(householdId, from, language)
        if (mine === ticket.current)
          got(page && site && a.recipe ? { ...a, site, recipe: { ...a.recipe, source: { site, url: page }, copied: undefined } } : a)
      } catch (e) {
        if (mine === ticket.current) setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
      } finally {
        if (mine === ticket.current) setLoading(null)
      }
    },
    [recipes, language, householdId, kept.saved, items, t, got, keptKey],
  )

  // A shared page (or shared recipe text) is read once, as soon as the screen opens.
  const sharedRead = useRef(restored !== null)
  // Wait for the saved list (a page saved already opens without the AI), at most 2 seconds.
  const [savedWait, setSavedWait] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setSavedWait(false), 2000)
    return () => clearTimeout(timer)
  }, [])
  const waitForSaved = savedWait && kept.saved === null && !!sharedLink
  useEffect(() => {
    if (sharedRead.current || waitForSaved) return
    if (sharedIsRecipe) {
      sharedRead.current = true
      // Reading the text on the server (an external system); the card is set when the answer comes.
      void Promise.resolve().then(() => readCopied({ text: sharedText }, sharedLink))
    } else if (sharedLink) {
      sharedRead.current = true
      void Promise.resolve().then(() => read(shared))
    }
  }, [shared, sharedLink, sharedIsRecipe, sharedText, read, readCopied, waitForSaved])

  useEffect(() => {
    if (answer?.recipe && !loading) keepInMemory(keptKey, { answer, message, text, shared, at: answeredAt.current } satisfies Kept)
  }, [answer, loading, message, text, shared, keptKey])

  // A recipe shown again follows the food there is now, as reading it again would.
  const card = useMemo(
    () => (restored && answer === restored.answer && answer.recipe && items ? withInventory(answer.recipe, items) : answer?.recipe),
    [restored, answer, items],
  )

  function submitCopied(e: FormEvent) {
    e.preventDefault()
    const value = copied.trim()
    setCopiedShort(value.length < MIN_TEXT)
    if (value.length >= MIN_TEXT) void readCopied({ text: value })
  }
  async function photoChosen(e: ChangeEvent<HTMLInputElement>) {
    // A recipe on two pages (or a card's two sides): up to 3 photos, read together in their order.
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    setTooManyPhotos(files.length > MAX_RECIPE_PHOTOS)
    try {
      const prepared = await Promise.all(files.slice(0, MAX_RECIPE_PHOTOS).map((f) => preparePhoto(f, 'pantry')))
      void readCopied({ photos: prepared.map((p) => p.jpegBase64) })
    } catch {
      setError(new ServiceError('unknown'))
    }
  }
  function retry() {
    if (lastCopied.current) void readCopied(lastCopied.current)
    else void read(text)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void read(text)
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      forgetFromChefPick(household.id, recipe.title)
      setMessage(t('recipe.hidden', { title: recipe.title }))
    } catch (e) {
      setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    }
  }

  const link = findLink(text)
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('link.title')} back />
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="recipe-link" className="font-medium">
          {t('link.label')}
        </label>
        <input
          id="recipe-link"
          inputMode="url"
          autoComplete="off"
          value={text}
          maxLength={2500}
          placeholder="https://"
          onChange={(e) => setText(e.target.value)}
          aria-describedby="recipe-link-hint"
          className="min-h-touch min-w-0 rounded-pill border border-border bg-card px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <p id="recipe-link-hint" className="text-sm text-muted">
          {t('link.hint')}
        </p>
        <Button type="submit" variant={answer?.recipe ? 'secondary' : 'primary'} disabled={!text.trim() || loading !== null}>
          {t('link.read')}
        </Button>
      </form>
      <PasteLinkButton
        quiet
        onLink={(url) => {
          setText(url)
          void read(url)
        }}
      />

      <section ref={result} aria-labelledby="link-result" aria-busy={loading !== null} className="flex flex-col gap-3">
        <h2 id="link-result" className="sr-only">
          {t('link.result')}
        </h2>
        {message && (
          <p role="status" className="rounded-card bg-card p-3 text-sm">
            {message}
          </p>
        )}
        {loading ? (
          <div role="status" className="flex items-center justify-center gap-3 py-10 text-muted">
            <Spinner className="size-8 text-accent" />
            {t(loading === 'link' ? 'link.loading' : 'link.loadingCopied')}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col gap-2 rounded-card border border-warn p-4">
            <p>{error.code === 'household_limit' ? t('recipes.limit') : t(`errors.${error.code}`)}</p>
            {error.code !== 'bad_link' && error.code !== 'household_limit' && (
              <Button variant="ghost" onClick={retry}>
                {t('common.retry')}
              </Button>
            )}
          </div>
        ) : answer && !answer.recipe ? (
          <div role="status" className="flex flex-col gap-3 rounded-card border border-border p-4">
            <p>{answer.site === null ? t('link.notRecipeCopied') : t(`link.${answer.reason ?? 'unreadable'}`, { site: answer.site })}</p>
            {answer.site !== null && <p className="text-sm text-muted">{t(canUsePhotos ? 'link.tryCopy' : 'link.tryCopyText')}</p>}
            {link && answer.site !== null && (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-touch items-center justify-center rounded-pill border border-border px-4 text-center font-semibold text-accent"
              >
                {t('link.open', { site: answer.site })}
              </a>
            )}
          </div>
        ) : answer && card ? (
          <>
            <RecipeCard key={answers} recipe={card} onAddMissing={shopping.addMissing} onHide={(r) => void hide(r)} disabled={!shopping.canEdit} />
            {answer.usage && <p className="text-sm text-muted">{t(answer.kind === 'photo' ? 'link.photoUsage' : 'recipes.usage', answer.usage)}</p>}
          </>
        ) : null}
      </section>

      <section aria-labelledby="copy-title" className="flex flex-col gap-3 border-t border-border pt-4">
        <h2 id="copy-title" className="text-lg font-semibold">
          {t('link.copyTitle')}
        </h2>
        <form onSubmit={submitCopied} className="flex flex-col gap-2">
          <label htmlFor="recipe-text" className="font-medium">
            {t('link.textLabel')}
          </label>
          <textarea
            id="recipe-text"
            rows={5}
            value={copied}
            maxLength={20_000}
            onChange={(e) => {
              setCopied(e.target.value)
              setCopiedShort(false)
            }}
            aria-describedby="recipe-text-hint"
            aria-invalid={copiedShort || undefined}
            className="min-w-0 rounded-card border border-border bg-card px-4 py-3 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <p id="recipe-text-hint" className="text-sm text-muted">
            {copiedShort ? <span role="alert" className="text-warn">{t('link.textShort')} </span> : null}
            {t('link.textHint')}
          </p>
          <Button type="submit" variant="secondary" disabled={!copied.trim() || loading !== null}>
            {t('link.readText')}
          </Button>
        </form>
        {canUsePhotos && (
          <>
            <input ref={photoInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void photoChosen(e)} data-testid="recipe-photo-input" />
            <Button variant="secondary" disabled={loading !== null} onClick={() => photoInput.current?.click()} aria-describedby="recipe-photo-hint">
              {t('link.photo')}
            </Button>
            <p id="recipe-photo-hint" className="text-sm text-muted">
              {tooManyPhotos ? <span role="status" className="text-warn">{t('link.photosFirst', { count: MAX_RECIPE_PHOTOS })} </span> : null}
              {t('link.photoHint', { count: MAX_RECIPE_PHOTOS })}
            </p>
          </>
        )}
      </section>
    </div>
  )
}
