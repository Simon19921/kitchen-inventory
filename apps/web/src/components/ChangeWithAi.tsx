import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EDIT_REQUEST_MAX, ServiceError, type AIUsage, type Recipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'
import { aiLanguage } from '../lib/aiLanguage'
import { Button } from './ui'

type Done = { changes: string[]; usage: AIUsage | null; undo: () => void }

/**
 * Change a recipe by asking (owner request 2026-12-22): "Make it vegetarian, for 6 people" at the
 * top of the editor. The AI fills in the form with every change that follows, and says what it
 * changed; nothing is saved before Save. Each request is one of the day's recipe requests.
 */
export function ChangeWithAi({ recipe, disabled, onBusy, onChange }: {
  /** The recipe as the form has it now. */
  recipe: () => Recipe
  disabled: boolean
  onBusy: (busy: boolean) => void
  /** Fills in the form; gives back what undoes it. */
  onChange: (recipe: Recipe) => () => void
}) {
  const { t, i18n } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const [request, setRequest] = useState('')
  const [busy, setBusy] = useState(false)
  // Every change made here, the last one shown: Undo goes back one at a time.
  const [done, setDone] = useState<Done[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const result = useRef<HTMLDivElement>(null)
  const id = useId()
  const last = done.at(-1)

  async function change() {
    setBusy(true)
    onBusy(true)
    setProblem(null)
    try {
      const a = await recipes.changeWithAi(household.id, recipe(), request, aiLanguage(i18n.resolvedLanguage))
      if (a.recipe) {
        const undo = onChange(a.recipe)
        setDone((d) => [...d, { changes: a.changes, usage: a.usage, undo }])
        setRequest('')
        requestAnimationFrame(() => result.current?.focus())
      } else setProblem(a.reason ?? t('changeRecipe.notDone'))
    } catch (err) {
      const code = err instanceof ServiceError ? err.code : 'unknown'
      setProblem(code === 'household_limit' ? t('recipes.limit') : t(`errors.${code}`))
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  function undo() {
    last?.undo()
    setDone((d) => d.slice(0, -1))
    input.current?.focus()
  }

  return (
    <section className="flex flex-col gap-2 rounded-card bg-card p-3">
      <label htmlFor={`${id}-request`} className="font-semibold">
        {t('changeRecipe.label')}
      </label>
      <textarea
        ref={input}
        id={`${id}-request`}
        aria-describedby={`${id}-hint`}
        value={request}
        rows={2}
        maxLength={EDIT_REQUEST_MAX}
        placeholder={t('changeRecipe.placeholder')}
        onChange={(e) => setRequest(e.target.value)}
        className="min-h-touch min-w-0 rounded-card border border-border bg-card-raised px-3 py-2 text-base text-text placeholder:text-muted focus:border-accent focus:outline-none"
      />
      <p id={`${id}-hint`} className="text-sm text-muted">
        {t('changeRecipe.hint')}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-warn wrap-anywhere">
          {problem}
        </p>
      )}
      <Button variant="secondary" busy={busy} disabled={disabled || request.trim().length < 2} onClick={() => void change()}>
        {t(busy ? 'changeRecipe.busy' : 'changeRecipe.send')}
      </Button>
      {last && !busy && (
        <div ref={result} tabIndex={-1} role="group" aria-labelledby={`${id}-done`} className="flex flex-col gap-1 rounded-card bg-card-raised p-3 focus:outline-none">
          <p id={`${id}-done`} className="font-medium">
            {t('changeRecipe.done')}
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {last.changes.map((c, i) => (
              <li key={i} className="wrap-anywhere">
                {c}
              </li>
            ))}
          </ul>
          {last.usage && <p className="text-sm text-muted">{t('recipes.usage', last.usage)}</p>}
          <Button variant="ghost" onClick={undo} className="self-start px-0!">
            {t('changeRecipe.undo')}
          </Button>
        </div>
      )}
    </section>
  )
}
