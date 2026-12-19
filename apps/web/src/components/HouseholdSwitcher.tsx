import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ServiceError } from '../services/types'
import { useOnline } from '../lib/online'
import { useHousehold, useMyHousehold } from '../state/household'

/**
 * For a person in several households (M10): one button per household, the open one marked.
 * Switching loads that household's inventory, lists and recipes on this phone.
 */
export function HouseholdSwitcher() {
  const { t } = useTranslation()
  const { household, all } = useMyHousehold()
  const { switchTo } = useHousehold()
  const online = useOnline()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (all.length < 2) return null

  async function open(id: string) {
    setBusy(id)
    setError(null)
    try {
      await switchTo(id)
    } catch (e) {
      setError(t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`))
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <ul aria-label={t('households.switcherLabel')} className="-mx-page no-scrollbar flex gap-2 overflow-x-auto px-page">
        {all.map((h) => {
          const current = h.id === household.id
          return (
            <li key={h.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={current}
                disabled={current || busy !== null || !online}
                onClick={() => void open(h.id)}
                className={`min-h-touch max-w-56 truncate rounded-pill border bg-card px-4 font-medium ${
                  current ? 'border-accent text-accent' : 'border-border disabled:opacity-50'
                }`}
              >
                {h.name}
              </button>
            </li>
          )
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-warn">
          {error}
        </p>
      )}
    </div>
  )
}
