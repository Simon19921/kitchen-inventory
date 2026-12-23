import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from './i18n'
import { ExpiryLabel } from './components/ExpiryLabel'
import { datedOn, worthACheck, type DatedFood } from './lib/bestBefore'
import { todayIso } from './lib/inventory'
import type { InventoryItem } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const on = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12))
}
const food = (name: string, category: DatedFood['category'], more: Partial<DatedFood> = {}): DatedFood => ({ name, canonicalName: null, category, location: 'pantry', openedOn: null, expiresOn: on(-5), ...more })

afterEach(() => act(() => i18n.changeLanguage('en')))

describe('past a best-before date', () => {
  it.each([
    food('Spaghetti', 'grains'),
    food('Riz basmati', 'grains'),
    food('Farine', 'grains'),
    food('Pois chiches', 'canned'),
    food('Canned tomatoes', 'canned'),
    food('Ketchup', 'condiments'),
    food('Croustilles', 'snacks'),
    food('Thé vert', 'beverages'),
    food('Barres tendres', 'snacks'),
  ])('$name: worth a check', (f) => expect(worthACheck(f)).toBe(true))

  it.each([
    // Not from a shelf: a risk, or fresh.
    food('Ground beef', 'meat', { location: 'fridge' }),
    food('Poulet', 'meat', { location: 'freezer' }),
    food('Saumon', 'seafood', { location: 'fridge' }),
    food('Lait', 'dairy', { location: 'fridge' }),
    food('Lait UHT', 'dairy'),
    food('Œufs', 'eggs', { location: 'fridge' }),
    food('Lasagne', 'leftovers', { location: 'fridge' }),
    food('Pommes de terre', 'produce'),
    food('Pain', 'bakery'),
    food('Pain', 'grains'),
    food('Garlic in oil', 'condiments'),
    food('Huile à l’ail', 'condiments'),
    food('Something', 'other'),
    // In the fridge it was most likely opened; in the freezer it isn't dry food.
    food('Pois chiches', 'canned', { location: 'fridge' }),
    food('Pâtes fraîches', 'grains', { location: 'fridge' }),
    food('Pois', 'canned', { location: 'freezer' }),
    food('Spaghetti', 'grains', { openedOn: on(-30) }),
    // A real expiry date, by law, or food no factory made safe.
    food('Infant formula', 'beverages'),
    food('Préparation pour nourrissons', 'beverages'),
    food('Purée pour bébé', 'canned'),
    food('Céréales pour bébés', 'grains'),
    food('Baby cereal', 'grains'),
    food('Ensure vanille', 'beverages'),
    food('Substitut de repas', 'beverages'),
    food('Meal replacements', 'beverages'),
    food('Suppléments nutritifs', 'beverages'),
    food('Haricots en conserve maison', 'canned'),
    food('Homemade salsa', 'condiments'),
    food('Ma sauce', 'canned', { canonicalName: 'homemade tomato sauce' }),
  ])('$name ($category, $location): the strong warning stays', (f) => expect(worthACheck(f)).toBe(false))

  it('only once the date is past', () => {
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: on(0) }))).toBe(false)
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: on(-1) }))).toBe(true)
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: null }))).toBe(false)
  })

  it('says it in both languages, and keeps “Maybe gone bad” for the rest', async () => {
    const said = (f: DatedFood) => {
      const { container, unmount } = render(<ExpiryLabel item={f} />)
      const text = container.textContent
      unmount()
      return text
    }
    expect(said(food('Spaghetti', 'grains', { expiresOn: on(-1) }))).toBe('Best before passed (1 day ago): check it')
    expect(said(food('Spaghetti', 'grains'))).toBe('Best before passed (5 days ago): check it')
    expect(said(food('Ground beef', 'meat', { location: 'fridge' }))).toBe('Maybe gone bad (5 days past)')
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(said(food('Spaghetti', 'grains'))).toBe('Meilleur avant dépassé de 5 jours\u00a0: à vérifier')
    expect(said(food('Bœuf haché', 'meat', { location: 'fridge' }))).toBe('Peut-être gâté (dépassé de 5 jours)')
  })

  it('two foods with the same date: the strong warning wins', () => {
    const dry = food('Pasta', 'grains') as InventoryItem
    const fresh = food('Pasta', 'grains', { location: 'fridge' }) as InventoryItem
    expect(datedOn([dry, fresh], on(-5))).toBe(fresh)
    expect(datedOn([dry], on(-5))).toBe(dry)
  })

  it('its page says what to look at, and a swollen can is thrown out', async () => {
    const items = [
      { name: 'Pois chiches', category: 'canned' as const, location: 'pantry' as const, expiresOn: on(-5) },
      { name: 'Ground beef', category: 'meat' as const, location: 'fridge' as const, expiresOn: on(-5) },
    ]
    const fake = createFakeServices({ signedIn: true, household: true, items })
    const { unmount } = renderApp(fake.services, `/inventory/${fake.state.items[0].id}`)
    expect(await screen.findByLabelText('Expiry date')).toHaveAccessibleDescription(/swollen, leaking or dented can: throw it out/)
    unmount()
    renderApp(fake.services, `/inventory/${fake.state.items[1].id}`)
    expect(await screen.findByLabelText('Expiry date')).not.toHaveAccessibleDescription(/still good/)
  })
})
