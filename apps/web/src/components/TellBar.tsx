import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useInventory } from '../state/inventory'
import type { TellState } from '../pages/TextUpdatePage'
import { ArrowUpIcon, SparkleIcon } from './icons'

/**
 * Home: one line to tell the app what happened (owner request 2026-12-20): "we ate the chicken
 * and threw out the yogurt", "we bought milk", "we ate butter chicken at a restaurant, find a
 * recipe like it and save it". Send opens the review, which reads it at once.
 */
export function TellBar() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { allowed } = useInventory()
  const [text, setText] = useState('')
  // A member who can only see recipes can't change the inventory.
  if (!allowed) return null

  function send(e: FormEvent) {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    const state: TellState = { text: value, auto: true }
    navigate('/inventory/update', { state })
  }

  return (
    <form
      onSubmit={send}
      aria-label={t('tell.label')}
      className="flex min-h-14 items-center gap-2 rounded-pill border border-border bg-card py-1.5 pr-1.5 pl-4 focus-within:border-accent"
    >
      <SparkleIcon className="shrink-0 text-accent" />
      <label htmlFor="tell-text" className="sr-only">
        {t('tell.label')}
      </label>
      <input
        id="tell-text"
        type="text"
        enterKeyHint="send"
        autoComplete="off"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('tell.placeholder')}
        className="min-h-touch min-w-0 flex-1 bg-transparent text-base text-text placeholder:text-muted focus:outline-none"
      />
      <button
        type="submit"
        disabled={!text.trim()}
        aria-label={t('tell.send')}
        className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent text-on-accent disabled:bg-card-raised disabled:text-muted"
      >
        <ArrowUpIcon />
      </button>
    </form>
  )
}
