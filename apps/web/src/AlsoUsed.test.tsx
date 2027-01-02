// "Also used something else?" after cooking (owner request 2027-01-02): a search in place of a
// long dropdown, accents aside, the food grouped by place, a tap adding it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { AlsoUsedPicker } from './components/AlsoUsedPicker'
import { alsoUsedGroups } from './lib/alsoUsed'
import { fakeItem } from './test/fakeServices'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const TODAY = new Date(2027, 0, 2)
const food = [
  fakeItem({ id: 'creme', name: 'Crème sure', category: 'dairy', location: 'fridge', quantity: 1, unit: 'pcs' }),
  fakeItem({ id: 'oeufs', name: 'Œufs', category: 'eggs', location: 'fridge', quantity: 6, unit: 'pcs' }),
  fakeItem({ id: 'ail', name: 'Ail', category: 'produce', location: 'fridge', quantity: 1, unit: null, expiresOn: '2027-01-03' }),
  fakeItem({ id: 'peas', name: 'Petits pois', category: 'frozen', location: 'freezer', quantity: 500, unit: 'g' }),
  fakeItem({ id: 'cumin', name: 'Cumin moulu', category: 'condiments', location: 'pantry', quantity: null }),
  fakeItem({ id: 'gone', name: 'Crème 35 %', category: 'dairy', location: 'fridge', status: 'used_up' }),
]
const names = (groups: ReturnType<typeof alsoUsedGroups>) => groups.map((g) => [g.location, g.items.map((i) => i.name)])

describe('also used: the search', () => {
  it('groups by place (fridge, freezer, pantry), soon to expire first, then by name; used-up food is left out', () => {
    expect(names(alsoUsedGroups(food, '', 'fr-CA', TODAY))).toEqual([
      ['fridge', ['Ail', 'Crème sure', 'Œufs']],
      ['freezer', ['Petits pois']],
      ['pantry', ['Cumin moulu']],
    ])
  })

  it('finds food without minding capitals or accents, and leaves out places with nothing that matches', () => {
    expect(names(alsoUsedGroups(food, 'creme', 'fr-CA', TODAY))).toEqual([['fridge', ['Crème sure']]])
    expect(names(alsoUsedGroups(food, 'OEUF', 'fr-CA', TODAY))).toEqual([['fridge', ['Œufs']]])
    expect(names(alsoUsedGroups(food, 'pois', 'fr-CA', TODAY))).toEqual([['freezer', ['Petits pois']]])
    expect(alsoUsedGroups(food, 'chocolat', 'fr-CA', TODAY)).toEqual([])
  })
})

describe('also used: the picker', () => {
  it('shows nothing until a search or "Show all"; typing lists the matches by place; a tap adds the food and empties the box (French)', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const onAdd = vi.fn()
    render(<AlsoUsedPicker id="pick" items={food.filter((i) => i.status !== 'used_up')} onAdd={onAdd} />)
    const box = screen.getByRole('searchbox', { name: /^Autre chose d’utilisé\s\?$/ })
    expect(box).toHaveAttribute('placeholder', 'Chercher dans l’inventaire')
    expect(screen.queryByRole('button', { name: /^Ajouter/ })).not.toBeInTheDocument()

    fireEvent.change(box, { target: { value: 'creme' } })
    const fridge = screen.getByRole('region', { name: 'Frigo' })
    const add = within(fridge).getByRole('button', { name: /^Ajouter\s:\sCrème sure$/ })
    expect(add).toHaveAccessibleDescription('1 unité')
    expect(screen.queryByRole('region', { name: 'Congélateur' })).not.toBeInTheDocument()
    // Searching hides "Show all": the matches are what counts.
    expect(screen.queryByRole('button', { name: /^Voir tout/ })).not.toBeInTheDocument()

    fireEvent.click(add)
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'creme' }))
    expect(box).toHaveValue('')
    expect(box).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent(/^Ajouté à la liste ci-dessus\s:\sCrème sure\.$/)

    fireEvent.change(box, { target: { value: 'chocolat' } })
    expect(screen.getByText('Aucun aliment ne correspond. Essayez avec moins de lettres.')).toBeInTheDocument()
  })

  it('"Show all" lists every food by place, and hides it again', () => {
    render(<AlsoUsedPicker id="pick" items={food.filter((i) => i.status !== 'used_up')} onAdd={() => undefined} />)
    const all = screen.getByRole('button', { name: 'Show all the inventory (5 items)' })
    expect(all).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(all)
    expect(screen.getAllByRole('heading', { level: 5 }).map((h) => h.textContent)).toEqual(['Fridge', 'Freezer', 'Pantry'])
    expect(within(screen.getByRole('region', { name: 'Pantry' })).getByRole('button', { name: 'Add Cumin moulu' })).toBeInTheDocument()
    const hide = screen.getByRole('button', { name: 'Hide the list' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(hide)
    expect(screen.queryByRole('region', { name: 'Fridge' })).not.toBeInTheDocument()
  })
})
