import { useId, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button, Card } from './ui'
import { PasteLinkButton } from './PasteLinkButton'

/**
 * Shown after a recipe search opened in the browser (M10): the recipe found there comes back as a
 * card by sharing the page to the app or pasting its link here (it opens "Recipe from a link").
 */
export function FoundRecipe({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const id = useId()
  const [link, setLink] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const value = link.trim()
    if (value) navigate(`/recipes/link?url=${encodeURIComponent(value)}`)
  }

  return (
    <Card>
      <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
        <h2 id={`${id}-title`} className="font-semibold">
          {t('found.title')}
        </h2>
        <PasteLinkButton onLink={(url) => navigate(`/recipes/link?url=${encodeURIComponent(url)}`)} />
        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor={`${id}-link`}>{t('found.label')}</label>
          <input
            id={`${id}-link`}
            type="url"
            inputMode="url"
            autoComplete="off"
            maxLength={2000}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            className="min-h-touch rounded-pill border border-border bg-card-raised px-4 text-base text-text focus:border-accent focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!link.trim()}>
              {t('link.read')}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('found.close')}
            </Button>
          </div>
        </form>
      </section>
    </Card>
  )
}
