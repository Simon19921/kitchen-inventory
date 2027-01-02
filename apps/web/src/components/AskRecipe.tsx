import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ASK_QUESTION_MAX, ServiceError, type AIUsage, type Recipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { useMyHousehold } from '../state/household'
import { aiLanguage } from '../lib/aiLanguage'
import { fromMemory, keepInMemory } from '../lib/memory'
import { titleKey } from '../lib/recipes'
import { temperatureText, type TemperatureUnit } from '../lib/temperature'
import { useTemperature } from '../state/temperature'
import { Button, TextField } from './ui'

type Asked = { question: string; answer: string; usage: AIUsage | null }

/** The answer in the unit the card uses (2027-01-01), unless the question asks about a unit ("my
 *  oven is in Fahrenheit") or the answer gives both: then the other unit is what was asked for. */
function shownAnswer(asked: Asked, unit: TemperatureUnit): string {
  const aboutUnits = /fahrenheit|celsius|°/i.test(asked.question) || /(?<![A-Za-zÀ-ÿ])[CF](?![A-Za-zÀ-ÿ'’])/.test(asked.question)
  const both = /\d\s*°\s*C/.test(asked.answer) && /\d\s*°\s*F/.test(asked.answer)
  return aboutUnits || both ? asked.answer : temperatureText(asked.answer, unit)
}

// The last answer stays while the app is open, the same one on the card and in cooking mode.
const KEEP_MS = 2 * 60 * 60 * 1000
const watchers = new Set<() => void>()
function watch(tell: () => void) {
  watchers.add(tell)
  return () => {
    watchers.delete(tell)
  }
}
function keep(key: string, asked: Asked | null) {
  keepInMemory(key, asked)
  for (const tell of watchers) tell()
}

/**
 * Ask about the recipe (2026-12-19): "Can I replace the cream?" on a card, answered in a few lines
 * with what the household has. The recipe is sent as it is shown (servings, metric). Each
 * question is one of the day's recipe requests; the last answer is kept until closed.
 */
export function AskRecipe({ recipe }: { recipe: Recipe }) {
  const { t, i18n } = useTranslation()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const key = `ask:${household.id}:${titleKey(recipe.title)}`
  const asked = useSyncExternalStore(watch, () => fromMemory<Asked>(key, KEEP_MS))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const id = useId()
  // The AI writes °C: the answer is shown in the unit the card uses (2027-01-01).
  const temperature = useTemperature()

  async function ask(e: FormEvent) {
    e.preventDefault()
    const q = question.trim()
    if (q.length < 2) return
    setBusy(true)
    setError(null)
    try {
      const a = await recipes.ask(household.id, recipe, q, aiLanguage(i18n.resolvedLanguage))
      keep(key, { question: q, answer: a.answer, usage: a.usage })
      setQuestion('')
    } catch (err) {
      const code = err instanceof ServiceError ? err.code : 'unknown'
      setError(code === 'household_limit' ? t('recipes.limit') : t(`errors.${code}`))
    } finally {
      setBusy(false)
    }
  }

  if (!open && !asked) {
    return (
      <Button
        ref={openButton}
        variant="ghost"
        onClick={() => {
          setOpen(true)
          requestAnimationFrame(() => input.current?.focus())
        }}
      >
        {t('ask.open')}
      </Button>
    )
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-card bg-card-raised p-3">
      <h4 id={`${id}-title`} className="font-semibold">
        {t('ask.title')}
      </h4>
      <div aria-live="polite" className="flex flex-col gap-1 empty:hidden">
        {asked && (
          <>
            <p className="text-sm text-muted wrap-anywhere">{t('ask.youAsked', { question: asked.question })}</p>
            <p className="whitespace-pre-line wrap-anywhere">{shownAnswer(asked, temperature)}</p>
            {asked.usage && <p className="text-sm text-muted">{t('recipes.usage', asked.usage)}</p>}
          </>
        )}
      </div>
      <form onSubmit={(e) => void ask(e)} className="flex flex-col gap-2">
        <TextField
          ref={input}
          id={`${id}-question`}
          label={t(asked ? 'ask.another' : 'ask.label')}
          placeholder={t('ask.placeholder')}
          hint={t('ask.hint')}
          error={error ?? undefined}
          value={question}
          maxLength={ASK_QUESTION_MAX}
          enterKeyHint="send"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <Button type="submit" busy={busy} disabled={question.trim().length < 2}>
          {t('ask.send')}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setOpen(false)
            keep(key, null)
            setError(null)
            requestAnimationFrame(() => openButton.current?.focus())
          }}
        >
          {t('ask.close')}
        </Button>
      </form>
    </section>
  )
}
