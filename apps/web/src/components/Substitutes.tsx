import { useEffect, useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { replaceRequest, type Substitute } from '../lib/substitutes'
import { fold } from '../lib/proposals'
import { useAdapt } from '../lib/useAdapt'
import { scaleQuantity } from '../lib/scale'
import { useServices } from '../services/ServicesContext'
import type { RecipeService, Recipe } from '../services/types'
import { useMyHousehold } from '../state/household'
import type { Adapted } from './WhichFood'
import { SwapIcon } from './icons'
import { Button } from './ui'

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The disliked foods of each household, as last read: one card's answer serves the others. */
const known = new WeakMap<RecipeService, Map<string, string[]>>()

/** The household's disliked foods, read when a panel opens; not read, nothing is left out. */
export function useDislikedNames(wanted: boolean): string[] {
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const [names, setNames] = useState<string[]>(() => known.get(recipes)?.get(household.id) ?? [])
  useEffect(() => {
    if (!wanted) return
    recipes.disliked(household.id).then(
      (list) => {
        const found = list.map((d) => d.name)
        known.set(recipes, (known.get(recipes) ?? new Map()).set(household.id, found))
        setNames(found)
      },
      () => undefined,
    )
  }, [wanted, recipes, household.id])
  return names
}

/** An ingredient that can be replaced: the text and the icon are one button. */
export function SwapLine({ text, open, disabled, missing, onToggle }: { text: string; open: boolean; disabled: boolean; missing: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={t('substitute.open', { line: text })}
      disabled={disabled}
      onClick={onToggle}
      className="-my-0.5 min-h-8 max-w-full py-1 pr-[1.6em] text-left align-top disabled:opacity-60"
    >
      {text}
      {/* No width of its own, in the room kept at the right: it never wraps alone. */}
      <span className="inline-block w-0 whitespace-nowrap">
        <SwapIcon width="1.1em" height="1.1em" className={`ml-1.5 inline-block align-[-0.15em] ${missing ? 'text-accent' : 'text-muted'}`} />
      </span>
    </button>
  )
}

/** The substitutes of one ingredient, under its line. One tap changes the recipe, this time. */
export function SubstitutePanel({ recipe, index, shownName, options, amount: written, disabled, onBusy, onAdapt, onOriginal, originalName }: {
  /** The recipe as written, at the servings shown: what the AI is given and what changes. */
  recipe: Recipe
  /** The ingredient's place in it. */
  index: number
  shownName: string
  options: Substitute[]
  /** The amount the options' ratios multiply: the original ingredient's, once replaced. */
  amount: string | null
  disabled: boolean
  onBusy: (busy: boolean) => void
  onAdapt: (a: Adapted) => void
  /** Choosing the original ingredient again undoes everything: no request needed. */
  onOriginal?: () => void
  originalName?: string
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const { busy, problem, change } = useAdapt({ recipe, onBusy, onAdapt })
  const id = useId()
  const ingredient = recipe.ingredients[index]
  const off = disabled || busy !== null

  /** The swap made on the phone: only that line changes, and the box says so. */
  function without(option: Substitute, quantity: string | null): Adapted {
    const name = /^\p{Lu}/u.test(ingredient.name) ? capital(option.name) : option.name
    const ingredients = recipe.ingredients.map((g, i) => (i === index ? { name, quantity, status: option.have ? ('have' as const) : ('missing' as const), itemId: option.have?.id ?? null } : g))
    // No amount: the card's own line gives it, for the servings shown.
    const changes = [t('substitute.replaced', { from: ingredient.name, to: option.name }), ...(option.note ? [option.note] : []), t('substitute.stepsOld')]
    return { food: option.name, recipe: { ...recipe, ingredients }, changes, phoneOnly: true }
  }

  function choose(name: string, option?: Substitute) {
    if (onOriginal && fold(name) === fold(originalName ?? '')) return onOriginal()
    // From the amount as written, not the metric one on screen.
    const ratio = option?.ratio ?? null
    const scaled = ratio === null ? null : scaleQuantity(written, ratio)
    const amount = ratio !== 1 && scaled === written ? null : scaled
    const request = replaceRequest((key, values) => t(key, values), ingredient.name, name, amount)
    void change(name, request, option?.local ? () => without(option, amount) : undefined)
  }

  return (
    <section aria-labelledby={`${id}-t`} aria-busy={busy !== null} className="my-1 -ml-5 flex flex-col gap-2 rounded-card border border-border p-3">
      <p id={`${id}-t`} className="font-semibold">
        {t('substitute.title', { name: shownName })}
      </p>
      {options.length > 0 && (
        <ul className="flex flex-col gap-1">
          {options.map((option) => (
            <li key={option.name}>
              <button
                type="button"
                disabled={off}
                onClick={() => choose(option.name, option)}
                className={`flex min-h-touch w-full flex-wrap items-center gap-x-2 rounded-card bg-card-raised px-3 py-1.5 text-left ${busy === option.name ? '' : 'disabled:opacity-50'}`}
              >
                <span className="min-w-0 flex-1 basis-24">
                  <span className="block">
                    <span className="font-medium">{capital(option.name)}</span>
                    {option.quantity && <span className="text-sm text-muted"> · {option.quantity}</span>}
                  </span>
                  {option.note && <span className="block text-xs text-muted">{option.note}</span>}
                  {busy === option.name && <span className="block text-sm text-accent">{t('substitute.busy')}</span>}
                </span>
                {option.have && <span className="ml-auto text-xs font-semibold text-accent">{t('substitute.have')}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (typed.trim().length > 1) choose(typed.trim())
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          aria-label={t('substitute.other')}
          placeholder={t('substitute.other')}
          value={typed}
          maxLength={60}
          autoComplete="off"
          disabled={off}
          onChange={(e) => setTyped(e.target.value)}
          className="min-h-touch min-w-0 flex-1 basis-24 rounded-pill border border-border bg-card-raised px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <Button type="submit" variant="secondary" busy={busy !== null && busy === typed.trim()} disabled={off || typed.trim().length < 2} className="ml-auto shrink-0 px-4!">
          {t('whichFood.use')}
        </Button>
      </form>
      <p className="text-sm text-muted">{t('substitute.hint')}</p>
      {busy !== null && (
        <p role="status" className={options.some((o) => o.name === busy) ? 'sr-only' : 'text-sm text-muted'}>
          {t('whichFood.busy', { food: busy })}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-warn wrap-anywhere">
          {problem}
        </p>
      )}
    </section>
  )
}
