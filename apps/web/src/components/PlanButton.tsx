import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ServiceError, type Recipe } from '../services/types'
import { Button } from './ui'
import { CalendarIcon } from './icons'
import { dayInSentence, dayLabel, nextDays } from '../lib/week'
import { mealFor } from '../lib/plan'
import { usePlan } from '../state/plan'

/**
 * "Plan it" on a recipe card: pick one of the next 7 days. The recipe is saved for the
 * household first if it isn't yet (the week plan only holds saved recipes).
 */
export function PlanButton({ recipe }: { recipe: Recipe }) {
  const { t, i18n } = useTranslation()
  const plan = usePlan()
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick(day: string) {
    setBusy(day)
    setError(null)
    try {
      await plan.add(recipe, day, { meal: mealFor(recipe) })
      setPicking(false)
      setMessage(t('plan.done', { day: dayInSentence(day, i18n.language) }))
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(null)
    }
  }

  // Laid out by the card's wrapping row: the button sits in it, the day picker and the messages
  // take the whole width under it (basis-full, after the row's other buttons).
  return (
    <>
      <Button
        variant="ghost"
        aria-expanded={picking}
        disabled={!plan.canEdit}
        onClick={() => {
          setMessage(null)
          setPicking((p) => !p)
        }}
        className="flex-auto px-2! text-sm whitespace-nowrap"
      >
        <CalendarIcon width={20} height={20} />
        {t('plan.button')}
      </Button>
      {picking && (
        <fieldset className="order-last flex min-w-0 basis-full flex-col gap-2 rounded-card bg-card-raised p-3">
          <legend className="float-left mb-1 font-medium">{t('plan.pickDay')}</legend>
          {/* Two columns, one when the days don't fit in two; Cancel takes the eighth place. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(max(7rem,calc(50%-0.25rem)),1fr))] gap-2">
            {nextDays().map((day) => (
              <Button key={day} variant="secondary" busy={busy === day} disabled={!plan.canEdit || busy !== null} onClick={() => void pick(day)} className="px-2!">
                {dayLabel(day, i18n.language, true)}
              </Button>
            ))}
            <Button variant="ghost" onClick={() => setPicking(false)} className="px-2!">
              {t('common.cancel')}
            </Button>
          </div>
        </fieldset>
      )}
      {message && (
        <p role="status" className="order-last basis-full text-center text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="order-last basis-full text-sm text-warn">
          {error}
        </p>
      )}
    </>
  )
}
