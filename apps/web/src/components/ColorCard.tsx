import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from './ui'
import { ACCENTS, onAccent, readableAccent, saveAccent, savedAccent } from '../lib/theme'

/** Settings → Preferences: the app's accent colour, from a few presets or any colour. */
export function ColorCard() {
  const { t } = useTranslation()
  const [hex, setHex] = useState(savedAccent)
  const preset = ACCENTS.find((a) => a.hex === hex)
  const adjusted = readableAccent(hex) !== hex

  function choose(value: string) {
    const v = value.toLowerCase()
    setHex(v)
    saveAccent(v)
  }

  return (
    <Card className="flex flex-col gap-3">
      <h3 className="font-semibold">{t('theme.label')}</h3>
      <div role="radiogroup" aria-label={t('theme.label')} className="flex flex-wrap gap-3">
        {ACCENTS.map((a) => {
          const active = a.hex === hex
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={t(`theme.${a.id}`)}
              onClick={() => choose(a.hex)}
              style={{ background: a.hex, color: onAccent(a.hex) }}
              className={`grid size-touch place-items-center rounded-pill text-lg font-bold ${
                active ? 'outline-2 outline-offset-2 outline-text' : ''
              }`}
            >
              {active ? '✓' : ''}
            </button>
          )
        })}
        <label
          className={`relative grid size-touch cursor-pointer place-items-center overflow-hidden rounded-pill border border-border ${
            preset ? '' : 'outline-2 outline-offset-2 outline-text'
          }`}
          style={{
            background: preset ? 'conic-gradient(#ff4d4f, #facc15, #4ade80, #2dd4bf, #4da3ff, #a78bfa, #ff5fa2, #ff4d4f)' : hex,
          }}
        >
          <span className="sr-only">{t('theme.custom')}</span>
          <input
            type="color"
            value={hex}
            onChange={(e) => choose(e.target.value)}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
          {!preset && (
            <span aria-hidden="true" className="text-lg font-bold" style={{ color: onAccent(hex) }}>
              ✓
            </span>
          )}
        </label>
      </div>
      <p className="text-sm text-muted">
        {preset ? t('theme.hint') : adjusted ? t('theme.adjusted') : t('theme.customHint')}
      </p>
    </Card>
  )
}
