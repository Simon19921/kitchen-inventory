import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import type { ShoppingItem } from './services/types'
import { previousMonth, quebecMonth } from './services/supabase'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const line = (id: string, name: string, checked = false): ShoppingItem => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: `2026-12-18T00:00:0${id}Z` })

describe('regulars', () => {
  it('adds the regulars not already on the list in one tap; add and remove regulars', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [
      { id: 'r1', name: 'Milk', quantity: '4 L' },
      { id: 'r2', name: 'Bread', quantity: null },
      { id: 'r3', name: 'Eggs', quantity: null },
    ]
    fake.state.shoppingItems = [line('1', 'milk'), line('2', 'Bread', true)]
    renderApp(fake.services, '/list')

    // The button shows without opening the folded list (owner request 2026-12-19).
    const box = (await screen.findByText('Regulars (3)')).closest('section')!
    expect(box.querySelector('details')).not.toHaveAttribute('open')
    expect(within(box).getByRole('button', { name: 'Add 2 regulars to the list' })).toBeVisible()
    fireEvent.click(screen.getByText('Regulars (3)'))
    fireEvent.click(await within(box).findByRole('button', { name: 'Add 2 regulars to the list' }))
    expect(await within(box).findByText('2 regulars added to the list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity, i.checked])).toEqual([
      ['milk', null, false],
      ['Bread', null, true],
      ['Bread', null, false],
      ['Eggs', null, false],
    ])
    expect(within(box).queryByRole('button', { name: /^Add \d+ regular/ })).not.toBeInTheDocument()

    fireEvent.change(within(box).getByLabelText('Add a regular'), { target: { value: 'milk' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Add to regulars' }))
    expect(await within(box).findByText('It’s already in your regulars.')).toBeInTheDocument()
    fireEvent.change(within(box).getByLabelText('Add a regular'), { target: { value: 'Bananas' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Add to regulars' }))
    expect(await within(box).findByText('Bananas')).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Add 1 regular to the list' })).toBeInTheDocument()

    fireEvent.click(within(box).getByRole('button', { name: 'Remove Milk from your regulars' }))
    await waitFor(() => expect(fake.state.regulars.map((r) => r.name)).toEqual(['Bread', 'Eggs', 'Bananas']))
  })

  it('the "Recipes and list" level uses regulars too; French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes' })
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByText('Habituels'))
    fireEvent.change(await screen.findByLabelText('Ajouter un habituel'), { target: { value: 'Lait' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter aux habituels' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter 1 habituel à la liste' }))
    expect(await screen.findByText('1 habituel ajouté à la liste.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Lait'])
  })
})

describe('this month on Home', () => {
  it('shows what was used up and thrown out this month, once something is counted', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.outcomes = { used: 21, thrown: 1 }
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    expect(month).toHaveTextContent('21 items used up, 1 thrown out')
    expect(month).toHaveTextContent('95% eaten rather than thrown out')
    expect(month).not.toHaveTextContent('last month')
  })

  it('compares the share eaten with last month, in French too (2026-12-21)', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.outcomes = { used: 3, thrown: 1, lastMonth: { used: 6, thrown: 4 } }
    renderApp(fake.services, '/')
    const month = await screen.findByRole('region', { name: 'This month' })
    expect(month).toHaveTextContent('75% eaten rather than thrown out (last month: 60%)')
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(screen.getByRole('region', { name: 'Ce mois-ci' })).toHaveTextContent('75 % mangé plutôt que jeté (mois dernier : 60 %)')
  })

  it('stays hidden while nothing is counted', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('region', { name: 'This month' })).not.toBeInTheDocument()
  })
})

describe('months as the database counts them', () => {
  it('this month is in Québec time; the month before wraps to December', () => {
    expect(quebecMonth(new Date('2027-01-01T03:00:00Z'))).toBe('2026-12-01')
    expect(previousMonth('2027-01-01')).toBe('2026-12-01')
    expect(previousMonth('2026-11-01')).toBe('2026-10-01')
  })
})

