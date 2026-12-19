import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ServiceError, type Recipe } from '../services/types'
import { Button } from './ui'
import { CalendarIcon } from './icons'
import { dayLabel, nextDays } from '../lib/week'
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
  const words = { today: t('plan.today'), tomorrow: t('plan.tomorrow') }

  async function pick(day: string) {
    setBusy(day)
    setError(null)
    try {
      await plan.add(recipe, day)
      setPicking(false)
      setMessage(t('plan.done', { day: dayLabel(day, i18n.language, words) }))
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      {picking ? (
        <fieldset className="flex flex-col gap-2 rounded-card bg-card-raised p-3">
          <legend className="float-left mb-1 font-medium">{t('plan.pickDay')}</legend>
          <div className="flex flex-wrap gap-2">
            {nextDays().map((day) => (
              <Button key={day} variant="secondary" busy={busy === day} disabled={!plan.canEdit || busy !== null} onClick={() => void pick(day)} className="px-3">
                {dayLabel(day, i18n.language, words, undefined, true)}
              </Button>
            ))}
          </div>
          <Button variant="ghost" onClick={() => setPicking(false)}>
            {t('common.cancel')}
          </Button>
        </fieldset>
      ) : (
        <Button
          variant="ghost"
          disabled={!plan.canEdit}
          onClick={() => {
            setMessage(null)
            setPicking(true)
          }}
        >
          <CalendarIcon width={20} height={20} />
          {t('plan.button')}
        </Button>
      )}
      {message && (
        <p role="status" className="text-center text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </div>
  )
}
