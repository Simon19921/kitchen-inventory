import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Card, TextField } from './ui'
import { CloseIcon, TrashIcon } from './icons'
import { Disclosure } from './Disclosure'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type DislikedFood, type HiddenRecipe, type RecipeSite } from '../services/types'
import { useMyHousehold, useCan } from '../state/household'
import { useOnline } from '../lib/online'
import { cleanDomain } from '../lib/recipes'
import { MAX_DISLIKED, newDisliked } from '../lib/dislikes'

function useErrorText() {
  const { t } = useTranslation()
  return (e: unknown) => t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`)
}

/** More → Recipe sites: the household's sites for Choose ingredients and "a recipe from…" (owner request). */
export function RecipeSitesCard() {
  const { manage } = useCan()
  const { t } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const online = useOnline()
  const errorText = useErrorText()
  const [sites, setSites] = useState<RecipeSite[] | null>(null)
  const [name, setName] = useState('')
  const [domain, setDomain] = useState('')
  const [domainError, setDomainError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    recipes
      .sites(household.id)
      .then(setSites)
      .catch((e) => setError(errorText(e)))
    // errorText only translates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, household.id])

  async function add(e: FormEvent) {
    e.preventDefault()
    setError(null)
    const clean = cleanDomain(domain)
    if (!clean) {
      setDomainError(t('recipeSites.badDomain'))
      return
    }
    setDomainError(null)
    setBusy(true)
    try {
      const site = await recipes.addSite(household.id, name.trim(), clean)
      setSites((s) => [...(s ?? []), site])
      setName('')
      setDomain('')
    } catch (err) {
      setError(errorText(err))
      // Added on another phone, or saved without an answer: show what the server has.
      await recipes.sites(household.id).then(setSites, () => undefined)
    } finally {
      setBusy(false)
    }
  }

  async function removeSite(site: RecipeSite) {
    setError(null)
    try {
      await recipes.removeSite(site.id)
      setSites((s) => (s ?? []).filter((x) => x.id !== site.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('recipeSites.title')}</h2>
      <p className="text-sm text-muted">{t('recipeSites.intro')}</p>
      {sites && sites.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label={t('recipeSites.title')}>
          {sites.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-card bg-card-raised pl-3">
              <span className="min-w-0 flex-1 py-2">
                <span className="block truncate font-medium">{s.name}</span>
                <span className="block truncate text-sm text-muted">{s.domain}</span>
              </span>
              <button
                type="button"
                disabled={!online || !manage}
                onClick={() => void removeSite(s)}
                aria-label={t('recipeSites.remove', { name: s.name })}
                className="flex size-touch shrink-0 items-center justify-center rounded-pill text-muted disabled:opacity-50"
              >
                <TrashIcon width={20} height={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!manage && <p className="text-sm text-muted">{t('roles.managersOnly')}</p>}
      {manage && (
      <Disclosure level={3} title={t('recipeSites.addOpen')} titleClass="font-semibold text-accent" className="-mb-4">
      <form onSubmit={(e) => void add(e)} className="flex flex-col gap-3">
          <TextField id="site-name" label={t('recipeSites.nameLabel')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          <TextField
            id="site-domain"
            label={t('recipeSites.domainLabel')}
            value={domain}
            maxLength={200}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setDomain(e.target.value)}
            hint={t('recipeSites.domainHint')}
            error={domainError}
          />
          <Button type="submit" variant="secondary" busy={busy} disabled={!online || !name.trim() || !domain.trim()}>
            {t('recipeSites.add')}
          </Button>
        </form>
      </Disclosure>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}

/** More → Food and recipes: foods the household doesn't like, without being allergic (owner request 2026-12-22). */
export function DislikedFoodsCard() {
  const { t } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const online = useOnline()
  const errorText = useErrorText()
  const [foods, setFoods] = useState<DislikedFood[] | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    recipes
      .disliked(household.id)
      .then(setFoods)
      .catch((e) => setError(errorText(e)))
    // errorText only translates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, household.id])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!foods) return
    setError(null)
    const names = newDisliked(typed, foods)
    if (names.length === 0) {
      setTyped('')
      return
    }
    setBusy(true)
    try {
      setFoods(await recipes.addDisliked(household.id, names))
      setTyped('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove(food: DislikedFood) {
    setError(null)
    try {
      await recipes.removeDisliked(food.id)
      setFoods((f) => (f ?? []).filter((x) => x.id !== food.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  const full = (foods?.length ?? 0) >= MAX_DISLIKED
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('disliked.title')}</h2>
      {foods && foods.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t('disliked.title')}>
          {foods.map((f) => (
            <li key={f.id} className="max-w-full">
              <button
                type="button"
                disabled={!online}
                onClick={() => void remove(f)}
                aria-label={t('disliked.remove', { name: f.name })}
                className="flex min-h-touch max-w-full items-center gap-2 rounded-pill bg-card-raised pr-3 pl-4 disabled:opacity-50"
              >
                <span className="truncate">{f.name}</span>
                <CloseIcon width={16} height={16} className="shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => void add(e)} className="flex flex-col gap-3">
        <TextField
          id="disliked-name"
          label={t('disliked.addLabel')}
          value={typed}
          maxLength={200}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={t('disliked.placeholder')}
          hint={t(full ? 'disliked.full' : 'disliked.hint', { count: MAX_DISLIKED })}
          disabled={full}
        />
        <Button type="submit" variant="secondary" busy={busy} disabled={!online || !foods || full || !typed.trim()}>
          {t('disliked.add')}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}

/** More → Hidden recipes: recipes marked "Don't suggest again", and the way back (Spec 5). */
export function HiddenRecipesCard() {
  const { t } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const online = useOnline()
  const errorText = useErrorText()
  const [hidden, setHidden] = useState<HiddenRecipe[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    recipes
      .hidden(household.id)
      .then(setHidden)
      .catch((e) => setError(errorText(e)))
    // errorText only translates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, household.id])

  async function showAgain(r: HiddenRecipe) {
    setError(null)
    try {
      await recipes.unhide(r.id)
      setHidden((h) => (h ?? []).filter((x) => x.id !== r.id))
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Card className="py-0">
      <Disclosure title={t('hiddenRecipes.title')}>
      <p className="text-sm text-muted">{t('hiddenRecipes.intro')}</p>
      {hidden && hidden.length === 0 && <p className="text-muted">{t('hiddenRecipes.none')}</p>}
      {hidden && hidden.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label={t('hiddenRecipes.title')}>
          {hidden.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-card bg-card-raised pl-3">
              <span className="min-w-0 flex-1 py-2">{r.title}</span>
              <Button variant="ghost" disabled={!online} onClick={() => void showAgain(r)} aria-label={t('hiddenRecipes.showAgainLabel', { title: r.title })}>
                {t('hiddenRecipes.showAgain')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      </Disclosure>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </Card>
  )
}
