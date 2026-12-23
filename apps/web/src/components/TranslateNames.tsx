import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui'
import { useServices } from '../services/ServicesContext'
import { MAX_TRANSLATE_NAMES, ServiceError, type Language } from '../services/types'

/** A saved name and where it is: an inventory item, a line on the list, or a regular. */
type Place = { kind: 'item' | 'line' | 'regular'; id: string }
type Proposal = { from: string; to: string; chosen: boolean }

type Step =
  | { at: 'loading' }
  | { at: 'offer' }
  | { at: 'asking' }
  | { at: 'review'; proposals: Proposal[] }
  | { at: 'saving'; proposals: Proposal[] }
  | { at: 'done'; renamed: number; failed: Proposal[] }
  | { at: 'none' }
  | { at: 'error'; message: string }

/**
 * After the household's language for food changes: offers to translate the names already saved
 * (inventory, unticked list lines, regulars) with the AI. Nothing is renamed before the person
 * checks each new name (owner answer of 2026-12-18).
 */
export function TranslateNames({ householdId, language, onClose }: { householdId: string; language: Language; onClose: () => void }) {
  const { t } = useTranslation()
  const services = useServices()
  const [step, setStep] = useState<Step>({ at: 'loading' })
  const [places, setPlaces] = useState<Map<string, Place[]>>(new Map())
  const into = t(language === 'en' ? 'translate.intoEn' : 'translate.intoFr')

  useEffect(() => {
    let live = true
    Promise.all([services.inventory.list(householdId), services.shopping.list(householdId), services.shopping.regulars(householdId)])
      .then(([items, lines, regulars]) => {
        if (!live) return
        const found = new Map<string, Place[]>()
        const put = (name: string, place: Place) => found.set(name, [...(found.get(name) ?? []), place])
        items.forEach((i) => put(i.name, { kind: 'item', id: i.id }))
        lines.filter((l) => !l.checked).forEach((l) => put(l.name, { kind: 'line', id: l.id }))
        regulars.forEach((r) => put(r.name, { kind: 'regular', id: r.id }))
        setPlaces(found)
        setStep(found.size === 0 ? { at: 'none' } : { at: 'offer' })
      })
      // Nothing to offer if the names can't be read: the language itself is saved.
      .catch(() => live && setStep({ at: 'none' }))
    return () => {
      live = false
    }
  }, [services, householdId])

  if (step.at === 'loading' || step.at === 'none') return null
  const names = [...places.keys()].slice(0, MAX_TRANSLATE_NAMES)

  async function ask() {
    setStep({ at: 'asking' })
    try {
      const r = await services.ai.translateNames(householdId, names)
      const proposals = r.names.map((n) => ({ from: names[n.i], to: n.name, chosen: true }))
      setStep(proposals.length === 0 ? { at: 'done', renamed: 0, failed: [] } : { at: 'review', proposals })
    } catch (e) {
      setStep({ at: 'error', message: t(`errors.${e instanceof ServiceError ? e.code : 'unknown'}`) })
    }
  }

  async function rename(proposals: Proposal[]) {
    setStep({ at: 'saving', proposals })
    let renamed = 0
    const failed: Proposal[] = []
    for (const p of proposals.filter((x) => x.chosen)) {
      try {
        for (const place of places.get(p.from) ?? []) {
          if (place.kind === 'item') await services.inventory.update(place.id, { name: p.to })
          else if (place.kind === 'line') await services.shopping.update(place.id, { name: p.to })
          else {
            // Another regular has the new name already: this one goes.
            await services.shopping.updateRegular(place.id, { name: p.to }).catch(async (e) => {
              if (!(e instanceof ServiceError && e.code === 'regular_exists')) throw e
              await services.shopping.removeRegular(place.id)
            })
          }
        }
        renamed++
      } catch {
        failed.push(p)
      }
    }
    setStep({ at: 'done', renamed, failed })
  }

  const box = 'flex flex-col gap-3 rounded-card border border-border bg-card-raised p-4'
  if (step.at === 'offer' || step.at === 'asking') {
    return (
      <section className={box} aria-labelledby="translate-title">
        <h3 id="translate-title" className="font-semibold">
          {t('translate.title', { language: into })}
        </h3>
        <p className="text-sm text-muted">{t('translate.offer', { count: names.length, language: into })}</p>
        <div className="flex flex-wrap gap-2">
          <Button busy={step.at === 'asking'} onClick={() => void ask()}>
            {t('translate.ask')}
          </Button>
          <Button variant="ghost" disabled={step.at === 'asking'} onClick={onClose}>
            {t('translate.notNow')}
          </Button>
        </div>
      </section>
    )
  }
  if (step.at === 'review' || step.at === 'saving') {
    const chosen = step.proposals.filter((p) => p.chosen).length
    const toggle = (i: number) =>
      step.at === 'review' && setStep({ at: 'review', proposals: step.proposals.map((p, j) => (j === i ? { ...p, chosen: !p.chosen } : p)) })
    return (
      <section className={box} aria-labelledby="translate-title">
        <h3 id="translate-title" className="font-semibold">
          {t('translate.check')}
        </h3>
        <fieldset className="flex min-w-0 flex-col gap-1" disabled={step.at === 'saving'}>
          <legend className="mb-1 text-sm text-muted">{t('translate.checkHint')}</legend>
          {step.proposals.map((p, i) => (
            <label key={p.from} className="flex min-h-touch items-center gap-3 rounded-card px-2 active:bg-card-raised">
              <input type="checkbox" checked={p.chosen} onChange={() => toggle(i)} className="size-5 shrink-0 accent-[var(--color-accent)]" />
              <span className="min-w-0 flex-1 break-words">{t('translate.becomes', { from: p.from, to: p.to })}</span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button busy={step.at === 'saving'} disabled={chosen === 0} onClick={() => void rename(step.proposals)}>
            {t('translate.rename', { count: chosen })}
          </Button>
          <Button variant="ghost" disabled={step.at === 'saving'} onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
      </section>
    )
  }
  return (
    <section className={box} aria-labelledby="translate-title">
      <h3 id="translate-title" className="sr-only">
        {t('translate.title', { language: into })}
      </h3>
      {step.at === 'error' ? (
        <p role="alert" className="text-sm text-warn">
          {step.message}
        </p>
      ) : (
        <p role="status" className="text-sm">
          {step.renamed === 0 && step.failed.length === 0
            ? t('translate.allThere', { language: into })
            : [step.renamed > 0 && t('translate.renamed', { count: step.renamed }), step.failed.length > 0 && t('translate.failed', { count: step.failed.length })]
                .filter(Boolean)
                .join(' ')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {step.at === 'error' && <Button onClick={() => void ask()}>{t('common.retry')}</Button>}
        {step.at === 'done' && step.failed.length > 0 && <Button onClick={() => void rename(step.failed)}>{t('common.retry')}</Button>}
        <Button variant="ghost" onClick={onClose}>
          {t('translate.close')}
        </Button>
      </div>
    </section>
  )
}
