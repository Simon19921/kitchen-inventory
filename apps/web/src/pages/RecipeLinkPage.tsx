import { PasteLinkButton } from '../components/PasteLinkButton'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { RecipeCard } from '../components/RecipeCard'
import { Button, Spinner } from '../components/ui'
import { aiLanguage } from '../lib/aiLanguage'
import { findLink, missingForList } from '../lib/recipes'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type LinkAnswer, type Recipe } from '../services/types'
import { useMyHousehold } from '../state/household'
import { useShopping } from '../state/shopping'

/**
 * A recipe from a link (M7, Spec 5 feature 6): a page shared to the installed app (Android share
 * target: /recipes/link?title=…&text=…&url=…) is read at once; on iPhone and computers the link
 * is pasted. Google reads the page; the card can be saved or starred.
 */
export function RecipeLinkPage() {
  const { t, i18n } = useTranslation()
  const language = aiLanguage(i18n.resolvedLanguage)
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const householdId = household.id
  const shopping = useShopping()
  const [params] = useSearchParams()
  // Browsers put the link in "url" or in "text" (often after the page title).
  const shared = [params.get('url'), params.get('text'), params.get('title')].filter(Boolean).join(' ')
  const [text, setText] = useState(() => findLink(shared) ?? shared)
  const [loading, setLoading] = useState(false)
  const [answer, setAnswer] = useState<LinkAnswer | null>(null)
  const [error, setError] = useState<ServiceError | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const ticket = useRef(0)

  const read = useCallback(
    async (value: string) => {
      const mine = ++ticket.current
      setAnswer(null)
      setMessage(null)
      // Only the link leaves the phone, not the rest of the shared text.
      const link = findLink(value)
      if (!link) {
        setError(new ServiceError('bad_link'))
        return
      }
      setError(null)
      setLoading(true)
      try {
        const a = await recipes.readLink(householdId, link, language)
        if (mine === ticket.current) setAnswer(a)
      } catch (e) {
        if (mine === ticket.current) setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
      } finally {
        if (mine === ticket.current) setLoading(false)
      }
    },
    [recipes, language, householdId],
  )

  // A shared page is read once, as soon as the screen opens.
  const sharedRead = useRef(false)
  useEffect(() => {
    if (sharedRead.current || !findLink(shared)) return
    sharedRead.current = true
    // Reading the page on the server (an external system); the card is set when the answer comes.
    void read(shared)
  }, [shared, read])

  function submit(e: FormEvent) {
    e.preventDefault()
    void read(text)
  }
  async function addMissing(recipe: Recipe) {
    await shopping.add(missingForList(recipe))
  }
  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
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
        <Button type="submit" disabled={!text.trim() || loading}>
          {t('link.read')}
        </Button>
      </form>
      <PasteLinkButton
        onLink={(url) => {
          setText(url)
          void read(url)
        }}
      />

      <section aria-labelledby="link-result" aria-busy={loading} className="flex flex-col gap-3">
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
            {t('link.loading')}
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col gap-2 rounded-card border border-warn p-4">
            <p>{error.code === 'household_limit' ? t('recipes.limit') : t(`errors.${error.code}`)}</p>
            {error.code !== 'bad_link' && error.code !== 'household_limit' && (
              <Button variant="ghost" onClick={() => void read(text)}>
                {t('common.retry')}
              </Button>
            )}
          </div>
        ) : answer && !answer.recipe ? (
          <div role="status" className="flex flex-col gap-3 rounded-card border border-border p-4">
            <p>{t(`link.${answer.reason ?? 'unreadable'}`, { site: answer.site })}</p>
            {link && (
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
        ) : answer?.recipe ? (
          <>
            <RecipeCard recipe={answer.recipe} onAddMissing={addMissing} onHide={(r) => void hide(r)} disabled={!shopping.canEdit} />
            {answer.usage && <p className="text-sm text-muted">{t('recipes.usage', answer.usage)}</p>}
          </>
        ) : null}
      </section>
    </div>
  )
}
