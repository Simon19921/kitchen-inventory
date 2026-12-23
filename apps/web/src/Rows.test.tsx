import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import i18n from './i18n'
import { ExpiryLabel } from './components/ExpiryLabel'
import { formatQuantity, todayIso } from './lib/inventory'

const milk = { name: 'Milk', canonicalName: 'milk', category: 'dairy', location: 'fridge', openedOn: null, quantity: 1, unit: null } as const

describe('what a row says', () => {
  it('halves and quarters of counted things as fractions; weights and volumes as numbers', () => {
    const say = (quantity: number, unit: string | null, locale = 'en') => formatQuantity({ quantity, unit }, locale)
    expect(say(0.5, 'block')).toBe('½ block')
    expect(say(1.5, null)).toBe('1 ½')
    expect(say(2.75, 'bag')).toBe('2 ¾ bags')
    expect(say(0.25, 'pot', 'fr-CA')).toContain('¼')
    expect(say(0.5, 'kg')).toBe('0.5 kg')
    expect(say(0.5, 'L', 'fr-CA')).toBe('0,5 L')
    expect(say(0.33, 'jar')).toBe('0.33 jar')
    expect(say(2, 'jar')).toBe('2 jars')
  })

  it('days up to two months, then months and years', async () => {
    const on = (days: number) => {
      const d = new Date()
      return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12))
    }
    const text = (days: number) => {
      const { container, unmount } = render(<ExpiryLabel item={{ ...milk, expiresOn: on(days) }} />)
      const said = container.textContent
      unmount()
      return said
    }
    expect(text(59)).toBe('Expires in 59 days')
    expect(text(60)).toBe('Expires in 2 months')
    expect(text(180)).toBe('Expires in 6 months')
    expect(text(730)).toBe('Expires in 2 years')
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(text(180)).toBe('Expire dans 6 mois')
    await act(() => i18n.changeLanguage('en'))
    expect(screen.queryByText('Expire dans 6 mois')).not.toBeInTheDocument()
  })
})
