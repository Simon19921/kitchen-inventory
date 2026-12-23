import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { AIErrorMessage } from '../components/AIErrorMessage'
import { FoodIcon } from '../components/FoodIcon'
import { OldDate, pastItsDate } from '../components/OldDate'
import { CookedDish } from '../components/CookedDish'
import type { Taken } from '../components/CookedReview'
import { RecipeCard } from '../components/RecipeCard'
import { ChevronRightIcon } from '../components/icons'
import { Button, Spinner } from '../components/ui'
import { aiLanguage } from '../lib/aiLanguage'
import { formatQuantity } from '../lib/inventory'
import { needsChoice, notBought, noteTried, openedDate, opensOne, planText, type ChangeProblem, type ReviewChange } from '../lib/proposals'
import { titleKey } from '../lib/recipes'
import { useMounted } from '../lib/useMounted'
import { useServices } from '../services/ServicesContext'
import { ServiceError, type AIUsage, type InventoryItem, type Recipe, type RecipeWish, type RemovedAs } from '../services/types'
import { useInventory } from '../state/inventory'
import { ApplyError, useApplyOperations } from '../state/applyOperations'
import { useMyHousehold } from '../state/household'
import { useSavedRecipes } from '../state/saved'
import { useShopping } from '../state/shopping'
import { useTickBought } from '../state/tickBought'
import { useKeepTyped, useTypedBefore } from '../state/typed'

/** The sentence, what was read in it and what was changed on it, kept when the page is left. */
type Typed = {
  text: string
  changes: ReviewChange[] | null
  updated: boolean
  wish: RecipeWish | null
  cooked: string[]
  handled: string[]
  /** Cooked dishes already taken off (or skipped), with how many foods changed: not offered again. */
  dishes: Record<string, number>
  /** What a save of a dish that failed has taken off all the same. */
  dishTaken: Record<string, Taken[]>
  found: { recipes: Recipe[]; usage: AIUsage | null } | null
  savedTitle: string | null
}

/** What Home sends: the sentence, read at once (2026-12-20). */
export type TellState = { text?: string; auto?: boolean }

/**
 * Tell the app (2026-12-20, was "Update by text"): a sentence in English or French about food
 * eaten, thrown out, bought or moved, read by the AI. Nothing changes until Confirm. A recipe the
 * sentence asks for ("we ate butter chicken at a restaurant, find a recipe like it and save it")
 * is found with one recipe request, and the first one is saved when the sentence says so.
 */
export function TextUpdatePage() {
  const { t, i18n } = useTranslation()
  const householdId = useMyHousehold().household.id
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const { ai, recipes } = useServices()
  const { items: inventory, canEdit, allowed } = useInventory()
  const apply = useApplyOperations()
  const kept = useSavedRecipes()
  const shopping = useShopping()
  const tickBought = useTickBought()
  const sent = routerLocation.state as TellState | null
  const before = useTypedBefore<Typed>('tell')
  const [text, setText] = useState(before?.text ?? sent?.text ?? '')
  const [changes, setChanges] = useState<ReviewChange[] | null>(before?.changes ?? null)
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [updated, setUpdated] = useState(before?.updated ?? false)
  const [error, setError] = useState<ServiceError | null>(null)
  const [wish, setWish] = useState<RecipeWish | null>(before?.wish ?? null)
  const [cooked, setCooked] = useState<string[]>(before?.cooked ?? [])
  // Item ids the changes take care of, fixed at Confirm so the recipe step doesn't take them off again.
  const [handled, setHandled] = useState<string[]>(before?.handled ?? [])
  const [dishes, setDishes] = useState<Record<string, number>>(before?.dishes ?? {})
  const [dishTaken, setDishTaken] = useState<Record<string, Taken[]>>(before?.dishTaken ?? {})
  const [found, setFound] = useState<{ recipes: Recipe[]; usage: AIUsage | null } | null>(before?.found ?? null)
  const [finding, setFinding] = useState(false)
  const [findError, setFindError] = useState<ServiceError | null>(null)
  const [savedTitle, setSavedTitle] = useState<string | null>(before?.savedTitle ?? null)
  const [message, setMessage] = useState<string | null>(null)
  const [listed, setListed] = useState<string[]>([])
  // Dishes being taken off right now: left meanwhile, the page is not kept, so they are not offered twice.
  const [dishesSaving, setDishesSaving] = useState(0)
  useKeepTyped('tell', { text, changes, updated, wish, cooked, handled, dishes, dishTaken, found, savedTitle } satisfies Typed, saving || dishesSaving > 0)
  const language = aiLanguage(i18n.resolvedLanguage)
  /** A new sentence was read meanwhile: the answer for the old one is not shown (nor saved). */
  const turn = useRef(0)
  const mounted = useMounted()

  async function findRecipe(w: RecipeWish) {
    const mine = turn.current
    setFinding(true)
    setFindError(null)
    try {
      const answer = await recipes.suggest(householdId, { mode: 'chat', mealType: 'supper', text: t('tell.recipeAsk', { dish: w.dish }) }, language)
      if (mine !== turn.current) return
      setFound({ recipes: answer.recipes, usage: answer.usage })
      const first = answer.recipes[0]
      if (w.save && first) {
        // Asked in the sentence: the closest one is saved; the others can be saved from their card.
        if (!kept.find(first.title)) await kept.save(first, false)
        if (mine === turn.current) setSavedTitle(first.title)
      }
    } catch (err) {
      if (mine === turn.current) setFindError(err instanceof ServiceError ? err : new ServiceError('unknown'))
    } finally {
      if (mine === turn.current) setFinding(false)
    }
  }

  async function read(e?: FormEvent) {
    e?.preventDefault()
    if (!text.trim()) return
    turn.current++
    setFinding(false)
    setReading(true)
    setError(null)
    setChanges(null)
    setUpdated(false)
    setWish(null)
    setCooked([])
    setHandled([])
    setDishes({})
    setDishTaken({})
    setFound(null)
    setFindError(null)
    setSavedTitle(null)
    setMessage(null)
    setListed([])
    ticked.current = []
    try {
      const r = await ai.parseText(householdId, text.trim(), language)
      setChanges(r.changes.map((c, i) => ({ ...c, key: `c${i}`, include: !c.unmatched })))
      setWish(r.recipe)
      setCooked(r.cooked)
      if (r.recipe) void findRecipe(r.recipe)
    } catch (err) {
      setError(err instanceof ServiceError ? err : new ServiceError('unknown'))
    } finally {
      setReading(false)
    }
  }

  // Sent from Home: read it at once (once, even when React runs effects twice).
  const autoRead = useRef(Boolean(sent?.auto && sent.text?.trim()))
  useEffect(() => {
    if (!autoRead.current || !canEdit) return
    autoRead.current = false
    // Kept: the sentence, so Back shows it again; not the order to read it, which would offer the same change twice.
    navigate(routerLocation.pathname, { replace: true, state: { text: sent?.text } satisfies TellState })
    void read()
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit])

  // Shopping list lines ticked off, over every try of Confirm.
  const ticked = useRef<string[]>([])
  /** Food added is bought: its lines on the shopping list are ticked off, as after a groceries photo. */
  async function tickAdded(all: ReviewChange[], saved: string[]) {
    const added = all.filter((c) => c.action === 'add' && !c.taken && saved.includes(c.key))
    ticked.current.push(...(await tickBought(added)))
  }

  async function confirm() {
    if (!changes) return
    // Before anything is saved: what is not bought, and what each change is about.
    const now = changes.map((c) => (notBought(c, changes, inventory ?? []) ? { ...c, taken: true } : c))
    setSaving(true)
    setError(null)
    try {
      const { ops, problems } = planText(now, inventory ?? [])
      await apply(ops)
      await tickAdded(now, ops.map((o) => o.source))
      // With a recipe or a cooked dish on the page, stay: the person may still want it.
      if (wish || cooked.length > 0) {
        setHandled((h) => [...h, ...itemsInChanges(now, problems)])
        setChanges(null)
        setUpdated(true)
        setListed(ticked.current)
        setSaving(false)
      } else if (mounted.current) navigate('/inventory', { replace: true, state: ticked.current.length ? { ticked: ticked.current } : null })
    } catch (err) {
      // What was saved leaves the list, so trying again does not save it twice.
      if (err instanceof ApplyError) {
        await tickAdded(now, err.saved)
        // Half saved too: that can is out of the count already.
        setHandled((h) => [...h, ...itemsInChanges(now.filter((c) => err.saved.includes(c.key) || err.half.includes(c.key)))])
        // One of several cans opened, and only the count was saved: the opened one is still to add.
        const half = (c: ReviewChange): ReviewChange => {
          if (!err.half.includes(c.key) || err.failed.kind !== 'add') return c
          const { name, category, quantity, unit, location, ...own } = err.failed.item
          return { ...c, action: 'add', taken: true, tried: undefined, itemId: null, candidateIds: [], name, category, quantity, unit, location, own }
        }
        setChanges(noteTried(now.filter((c) => !err.saved.includes(c.key)), err).map(half))
        setError(err.reason)
      } else setError(err instanceof ServiceError ? err : new ServiceError('unknown'))
      setSaving(false)
    }
  }

  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(householdId, recipe.title)
      setFound((f) => (f ? { ...f, recipes: f.recipes.filter((r) => titleKey(r.title) !== titleKey(recipe.title)) } : f))
      setMessage(t('recipe.hidden', { title: recipe.title }))
    } catch (err) {
      setFindError(err instanceof ServiceError ? err : new ServiceError('unknown'))
    }
  }

  const card = (r: Recipe) => (
    <RecipeCard
      key={r.title}
      recipe={r}
      onAddMissing={shopping.addMissing}
      onHide={(recipe) => void hide(recipe)}
      disabled={!shopping.canEdit}
    />
  )

  const set = (key: string, patch: Partial<ReviewChange>) => setChanges((prev) => prev?.map((c) => (c.key === key ? { ...c, ...patch } : c)) ?? null)
  const { problems } = planText(changes ?? [], inventory ?? [])
  // Changes that cannot be saved are shown with their reason and left out of the count.
  const included = changes?.filter((c) => c.include && !problems.has(c.key)) ?? []
  const open = changes?.filter(needsChoice).length ?? 0
  const examples = [t('textUpdate.example1'), t('textUpdate.example2'), t('textUpdate.example3')]
  // A sentence that only asks for a recipe or names a cooked dish has no other change to show.
  const showChanges = changes && (changes.length > 0 || (!wish && cooked.length === 0))
  // What the changes on the page take care of: the cooked dish leaves those items alone.
  const covered = [...new Set([...handled, ...itemsInChanges(changes ?? [], problems)])]
  // Once there is a result, the how-to is in the way.
  const answered = changes !== null || updated

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('textUpdate.title')} back />

      {!canEdit && (
        <p role="status" className="rounded-card border border-warn px-4 py-3 text-sm">
          {t(allowed ? 'scan.offline' : 'roles.recipesOnly')}
        </p>
      )}

      <form onSubmit={(e) => void read(e)} className="flex flex-col gap-3">
        <label htmlFor="change-text" className="font-medium">
          {t('textUpdate.label')}
        </label>
        {!answered && (
          <p id="change-text-hint" className="-mt-2 text-sm text-muted">
            {t('textUpdate.hint')}
          </p>
        )}
        <textarea
          id="change-text"
          aria-describedby={answered ? undefined : 'change-text-hint'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder={examples[0]}
          className="rounded-card border border-border bg-card-raised p-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        {!text && (
          <div className="flex flex-wrap gap-2" aria-label={t('textUpdate.examples')}>
            {examples.map((ex) => (
              <button key={ex} type="button" onClick={() => setText(ex)} className="min-h-touch rounded-pill bg-card px-4 text-left text-sm text-muted">
                {ex}
              </button>
            ))}
          </div>
        )}
        <Button type="submit" variant={answered || found ? 'secondary' : 'primary'} busy={reading} disabled={!text.trim() || !canEdit}>
          {t('textUpdate.read')}
        </Button>
      </form>

      {error && <AIErrorMessage error={error} />}

      {updated && (
        <p role="status" className="rounded-card bg-card p-4">
          {t('textUpdate.updated')}
          {listed.length > 0 && ` ${t('inventory.ticked', { count: listed.length, list: listed.join(', ') })}`}
        </p>
      )}

      {showChanges && (
        <section className="flex flex-col gap-3" aria-label={t('textUpdate.proposed')}>
          <h2 className="text-lg font-bold">{t('textUpdate.proposed')}</h2>
          {changes.length === 0 ? (
            <p className="rounded-card bg-card p-4 text-muted">{t('textUpdate.nothing')}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {changes.map((c) => (
                <ChangeRow key={c.key} change={c} problem={problems.get(c.key)} inventory={inventory ?? []} onChange={(p) => set(c.key, p)} />
              ))}
            </ul>
          )}
          {open > 0 && (
            <p role="status" className="text-sm text-warn">
              {t('review.answerFirst', { count: open })}
            </p>
          )}
          {/* With a recipe or a cooked dish below, nothing to save means no button. */}
          {changes.length > 0 && ((!wish && cooked.length === 0) || included.length > 0 || open > 0) && (
            <Button busy={saving} disabled={!canEdit || open > 0 || included.length === 0} onClick={() => void confirm()}>
              {t('textUpdate.confirm', { count: included.length })}
            </Button>
          )}
        </section>
      )}

      {cooked.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="tell-cooked">
          <h2 id="tell-cooked" className="text-lg font-bold">
            {t('tell.cookedHeading', { count: cooked.length })}
          </h2>
          {cooked.map((dish) => (
            <CookedDish
              key={dish}
              dish={dish}
              exclude={covered}
              taken={dishTaken[dish] ?? []}
              done={dishes[dish] ?? null}
              onDone={(changed) => setDishes((d) => ({ ...d, [dish]: changed }))}
              onSaving={(on) => setDishesSaving((n) => n + (on ? 1 : -1))}
              onTaken={(taken) => setDishTaken((d) => ({ ...d, [dish]: [...(d[dish] ?? []), ...taken] }))}
            />
          ))}
        </section>
      )}

      {wish && (
        <section className="flex flex-col gap-3" aria-labelledby="tell-recipe">
          <h2 id="tell-recipe" className="text-lg font-bold">
            {t('tell.recipesLike', { dish: wish.dish })}
          </h2>
          <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
            {finding && (
              <p className="flex items-center gap-2 text-muted">
                <Spinner />
                {t('tell.finding')}
              </p>
            )}
            {savedTitle && (
              <p className="rounded-card bg-card p-4">
                {t('tell.saved', { title: savedTitle })}{' '}
                <Link to="/recipes/saved" className="font-semibold text-accent underline">
                  {t('tell.savedLink')}
                </Link>
              </p>
            )}
            {message && <p>{message}</p>}
          </div>
          {findError && (
            <div role="alert" className="flex flex-col gap-2 rounded-card border border-warn p-4">
              <p>{findError.code === 'household_limit' ? t('recipes.limit') : t(`errors.${findError.code}`)}</p>
              {findError.code !== 'household_limit' && (
                <Button variant="ghost" onClick={() => void findRecipe(wish)}>
                  {t('common.retry')}
                </Button>
              )}
            </div>
          )}
          {found && found.recipes.length === 0 && <p className="rounded-card bg-card p-4 text-muted">{t('tell.noRecipe')}</p>}
          {found && found.recipes.length > 0 && (
            <>
              {card(found.recipes[0])}
              {/* The closest one first; the others are ideas from what the household has. */}
              {found.recipes.length > 1 && (
                <details className="group flex flex-col gap-3">
                  <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 font-semibold text-accent">
                    {t('tell.otherIdeas', { count: found.recipes.length - 1 })}
                    <ChevronRightIcon width={20} height={20} className="shrink-0 transition-transform group-open:rotate-90" />
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">{found.recipes.slice(1).map(card)}</div>
                </details>
              )}
            </>
          )}
          {found?.usage && <p className="text-sm text-muted">{t('recipes.usage', found.usage)}</p>}
        </section>
      )}
    </div>
  )
}

function ChangeRow({
  change: c,
  problem,
  inventory,
  onChange,
}: {
  change: ReviewChange
  /** Set when the change cannot be saved: the row says why and is left out. */
  problem?: ChangeProblem
  inventory: InventoryItem[]
  onChange: (p: Partial<ReviewChange>) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = i18n.resolvedLanguage ?? 'en'
  const target = c.itemId ? inventory.find((i) => i.id === c.itemId) : undefined
  const name = target?.name ?? c.name
  const qty = formatQuantity(c, locale)
  const place = c.location ? t(`location.${c.location}`) : ''
  // "I opened the salsa": when, and how many stay closed.
  // Added to food already there, it is not said: which one was opened isn't known.
  const toppedUp = c.action === 'add' && target && c.replaces !== c.itemId
  const opened = c.openedDaysAgo == null || c.action === 'remove' || toppedUp ? null : openedText(c.openedDaysAgo, locale, t)
  const others = opened && c.action === 'update' && c.quantity === null && target && opensOne(target) ? target.quantity! - 1 : 0
  const describe = {
    add: target ? t('textUpdate.addMore', { name, qty: qty || '+' }) : t('textUpdate.add', { name, qty, place: place || t('location.fridge') }),
    remove: t(c.removedAs ? `textUpdate.removed.${c.removedAs}` : 'textUpdate.remove', { name }),
    move: t('textUpdate.move', { name, place }),
    update: opened && c.quantity === null ? name : t('textUpdate.update', { name, qty: qty || '—' }),
  }[c.action]
  const labelId = `chg-${c.key}`
  // Where the food it changes is now (owner request 2026-12-23): the same food can be in two places.
  const where = target && (c.action === 'move' ? t('textUpdate.now', { place: t(`location.${target.location}`) }) : t(`location.${target.location}`))
  const choosing = !c.itemId && c.candidateIds.length > 1 && c.action !== 'add'
  const candidates = c.candidateIds.flatMap((id) => inventory.find((i) => i.id === id) ?? [])
  const label = (it: InventoryItem) => [it.name, t(`location.${it.location}`), formatQuantity(it, locale)].filter(Boolean).join(' · ')
  /** Two that read the same ("Tomato sauce · Fridge · 1 can") are told apart by their dates. */
  const dates = (it: InventoryItem) => (candidates.some((o) => o.id !== it.id && label(o) === label(it)) ? datesText(it, locale, t) : '')

  return (
    <li className={`flex flex-col gap-3 rounded-card bg-card p-3 ${needsChoice(c) ? 'border border-warn' : ''}`}>
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={c.include && !problem}
          disabled={c.unmatched || !!problem}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-labelledby={labelId}
          aria-describedby={where ? `${labelId}-where` : undefined}
          className="size-6 shrink-0 accent-[var(--color-accent)]"
        />
        <span className={c.include && !problem ? '' : 'opacity-50'}>
          <FoodIcon category={target?.category ?? c.category} name={target?.name ?? c.name} canonicalName={target?.canonicalName ?? c.canonicalName} size={28} />
        </span>
        <div className="min-w-0 flex-1">
          <p id={labelId} className={c.include && !problem ? '' : 'text-muted line-through'}>
            {describe}
            {opened && (
              <span className="block text-sm text-muted">
                {opened}
                {others > 0 && ` · ${t('textUpdate.othersClosed', { count: others })}`}
              </span>
            )}
          </p>
          {where && (
            <p id={`${labelId}-where`} className="text-sm text-muted">
              {where}
            </p>
          )}
          {c.unmatched && !problem && <p className="text-sm text-muted">{t('textUpdate.leftOut')}</p>}
        </div>
      </div>
      {c.action === 'add' && c.include && pastItsDate(target) && (
        <OldDate className="pl-9" item={target} replaced={c.replaces === target.id} onChange={(on) => onChange({ replaces: on ? target.id : undefined })} />
      )}
      {problem && <p className="text-sm text-warn">{t(`textUpdate.problem.${problem}`)}</p>}
      {/* Bought, but it can't be added up: kept as an item of its own instead of left out. */}
      {c.action === 'add' && target && (problem === 'noAmount' || problem === 'units') && (
        <Button variant="secondary" className="self-start" onClick={() => onChange({ itemId: null, location: c.location ?? target.location })}>
          {t('textUpdate.addApart')}
        </Button>
      )}
      {c.action === 'remove' && c.include && !problem && <WhyGone value={c.removedAs} name={name} onChange={(removedAs) => onChange({ removedAs })} />}
      {c.question && (choosing || c.unmatched || !c.itemId) && <p className="text-sm text-warn">{c.question}</p>}
      {choosing && (
        <div role="radiogroup" aria-label={c.question ?? name} className="flex flex-col gap-2">
          {candidates.map((it) => (
            <button
              key={it.id}
              type="button"
              role="radio"
              aria-checked={c.itemId === it.id}
              onClick={() => onChange({ itemId: it.id, include: true })}
              className="min-h-touch rounded-pill bg-card-raised px-4 py-1 text-left"
            >
              {label(it)}
              {dates(it) && <span className="block text-sm text-muted">{dates(it)}</span>}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}

/** "Opened today", or "Opened on December 21". */
function openedText(daysAgo: number, locale: string, t: TFunction): string {
  if (daysAgo === 0) return t('item.openedToday')
  return `${t('item.openedOn')} ${dayText(openedDate(daysAgo), locale)}`
}

const dayText = (iso: string, locale: string) => new Date(`${iso}T12:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long' })

/** "Opened on December 20 · Expires December 27", or "Not opened · Expires December 27". */
function datesText(it: InventoryItem, locale: string, t: TFunction): string {
  const opened = it.openedOn ? `${t('item.openedOn')} ${dayText(it.openedOn, locale)}` : t('textUpdate.notOpened')
  return it.expiresOn ? `${opened} · ${t('textUpdate.until', { date: dayText(it.expiresOn, locale) })}` : opened
}

const WHY: RemovedAs[] = ['used', 'thrown']

/** Eaten or used up, or thrown out: counted in "This month" on Home. Tap again to say neither. */
function WhyGone({ value, name, onChange }: { value: RemovedAs | null; name: string; onChange: (v: RemovedAs | null) => void }) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={t('textUpdate.why', { name })} className="flex flex-wrap gap-2 pl-9">
      {WHY.map((w) => (
        <button
          key={w}
          type="button"
          aria-pressed={value === w}
          onClick={() => onChange(value === w ? null : w)}
          className={`min-h-touch rounded-pill px-4 text-sm ${value === w ? 'bg-accent font-semibold text-on-accent' : 'bg-card-raised text-text'}`}
        >
          {t(`textUpdate.as.${w}`)}
        </button>
      ))}
    </div>
  )
}

/** The inventory items changes point to (included, or still to be answered); not those that can't be saved. */
function itemsInChanges(changes: ReviewChange[], problems?: ReadonlyMap<string, unknown>): string[] {
  return changes.filter((c) => c.include && c.itemId && !problems?.has(c.key)).map((c) => c.itemId!)
}
