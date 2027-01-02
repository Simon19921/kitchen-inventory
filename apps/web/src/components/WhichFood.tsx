import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { COOKED_BY_KIND, firstAnyFood, foodsOfKind, SEVERAL } from '../lib/anyFood'
import { sortFood } from '../lib/inventory'
import { pastDate } from '../lib/recipes'
import type { Origin } from '../lib/substitutes'
import { useAdapt } from '../lib/useAdapt'
import { EDIT_REQUEST_MAX, type Recipe } from '../services/types'
import { useInventory } from '../state/inventory'
import { temperatureText } from '../lib/temperature'
import { useTemperature } from '../state/temperature'
import { ChevronRightIcon } from './icons'
import { Button } from './ui'

/** A recipe made for the food chosen, this time: the recipe as it was stays the saved one. */
export type Adapted = {
  food: string
  recipe: Recipe
  changes: string[]
  /** Swapped on the phone, the AI out of reach: the steps still name the old food. */
  phoneOnly?: boolean
  /** Each line's amount as first written, and for how many servings: "Keep this version" starts
   *  from it, never from an amount already rounded for other servings. */
  written?: { quantity: string | null; servings: number }[]
  /** For each line, the ingredient it first had, when a substitute replaced it. */
  origins?: (Origin | null)[]
  /** Every change so far was to one ingredient: choosing the original again undoes it all. */
  oneLine?: boolean
}

const MAX_CHOICES = 6

/**
 * "Which meat?" on a recipe that only says "meat" (owner requests 2026-12-23): the household's own
 * first, or one typed. The AI then writes the recipe for it: the amount, the cut, the steps, the
 * time and the safe temperature. One of the day's recipe requests; nothing is saved. Meat and fish
 * are always asked; "vegetables" or "cheese" is one line that opens, and several can be picked.
 * Its box also lists what was changed by a substitute (Substitutes).
 */
export function WhichFood({ recipe, adapted, disabled, locked = false, onBusy, onAdapt, onBack, onKeep, keeping = false, servings }: {
  /** The recipe as it is now (already made for another choice, when it has two), at the servings
   *  shown: the amounts in the answer are the ones on the card. */
  recipe: Recipe
  adapted: Adapted | null
  disabled: boolean
  /** Another change is on its way: not the moment to go back or keep. */
  locked?: boolean
  /** An answer is on its way: the recipe is about to change. */
  onBusy: (busy: boolean) => void
  onAdapt: (a: Adapted) => void
  onBack: () => void
  /** A saved recipe: keep the changed one. Left out: no such button. */
  onKeep?: () => void
  keeping?: boolean
  /** Shown on the card: the box says so when its amounts are for another number. */
  servings: number
}) {
  const { t, i18n } = useTranslation()
  // What Chef Popote changed can give a safe temperature: in the unit the card shows (2027-01-02).
  const temperature = useTemperature()
  const { items } = useInventory()
  const [typed, setTyped] = useState('')
  const { busy, problem, change } = useAdapt({ recipe, onBusy, onAdapt })
  const [picked, setPicked] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const id = useId()
  const ask = firstAnyFood(recipe, items ?? [])
  if (!ask && !adapted) return null

  const own = ask ? sortFood(foodsOfKind(ask.kind, items ?? []).filter((i) => !pastDate(i)), i18n.resolvedLanguage) : []
  const choices = [...new Set(own.map((i) => i.name))].slice(0, MAX_CHOICES)

  const several = ask !== null && SEVERAL.includes(ask.kind)
  const cooking = ask !== null && COOKED_BY_KIND.includes(ask.kind)
  /** What the button sends: the ones picked, then the one typed. */
  const wanted = [...picked.filter((n) => choices.includes(n)), typed.trim()].filter((n) => n.length > 1).join(', ')

  async function choose(food: string) {
    if (!ask || busy) return
    const request = t(cooking ? 'whichFood.requestCooked' : 'whichFood.request', { food: food.slice(0, 100), any: ask.name.slice(0, 40) }).slice(0, EDIT_REQUEST_MAX)
    if (await change(food, request)) {
      setTyped('')
      setPicked([])
      setOpen(false)
    }
  }

  return (
    <>
      {adapted && (
        <div role="status" className="flex flex-col gap-1 rounded-card bg-card-raised p-3 text-sm">
          <p className="font-semibold">{t('whichFood.done', { food: adapted.food })}</p>
          {adapted.recipe.servings !== servings && <p className="text-muted">{t('whichFood.forServings', { count: adapted.recipe.servings })}</p>}
          <ul className="list-disc pl-5">
            {adapted.changes.map((c, i) => (
              <li key={i} className="wrap-anywhere">
                {temperatureText(c, temperature)}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-4">
            <Button variant="ghost" onClick={onBack} disabled={busy !== null || locked} className="px-0! text-sm">
              {t('whichFood.back')}
            </Button>
            {onKeep && (
              <Button variant="ghost" busy={keeping} onClick={onKeep} disabled={busy !== null || locked} className="px-0! text-sm">
                {t('substitute.keep')}
              </Button>
            )}
          </div>
        </div>
      )}
      {ask && !cooking && !open && (
        <Button variant="ghost" aria-expanded={false} onClick={() => setOpen(true)} className="self-start px-0! text-sm">
          {t(`whichFood.which.${ask.kind}`)}
          <ChevronRightIcon width={18} height={18} />
        </Button>
      )}
      {ask && (cooking || open) && (
        <section aria-labelledby={`${id}-q`} aria-busy={busy !== null} className={`flex flex-col gap-2 rounded-card border p-3 ${cooking ? 'border-warn' : 'border-border'}`}>
          <p id={`${id}-q`} className="font-semibold">
            {t(`whichFood.which.${ask.kind}`)}
          </p>
          <p className="text-sm text-muted">{t('whichFood.hint')}</p>
          {choices.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {choices.map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={several ? picked.includes(name) : undefined}
                  disabled={disabled || busy !== null}
                  onClick={() => (several ? setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name])) : void choose(name))}
                  className={`min-h-touch rounded-pill px-4 text-sm disabled:opacity-50 ${several && picked.includes(name) ? 'bg-accent font-semibold text-on-accent' : 'bg-card-raised'}`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              if (wanted) void choose(wanted)
            }}
            className="flex gap-2"
          >
            <input
              aria-label={t(choices.length ? 'whichFood.other' : 'whichFood.name')}
              placeholder={t(`whichFood.example.${ask.kind}`)}
              value={typed}
              maxLength={60}
              autoComplete="off"
              disabled={disabled || busy !== null}
              onChange={(e) => setTyped(e.target.value)}
              className="min-h-touch min-w-0 flex-1 rounded-pill border border-border bg-card-raised px-4 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
            />
            <Button type="submit" variant="secondary" busy={busy !== null} disabled={disabled || busy !== null || !wanted} className="shrink-0 px-4!">
              {t('whichFood.use')}
            </Button>
          </form>
          {busy !== null && (
            <p role="status" className="text-sm text-muted">
              {t('whichFood.busy', { food: busy })}
            </p>
          )}
          {problem && (
            <p role="alert" className="text-sm text-warn wrap-anywhere">
              {problem}
            </p>
          )}
        </section>
      )}
    </>
  )
}
