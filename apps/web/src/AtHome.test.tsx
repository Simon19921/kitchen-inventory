import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const regulars = [
  { id: 'r1', name: 'Milk', quantity: '4 L' },
  { id: 'r2', name: 'Bread', quantity: null },
  { id: 'r3', name: 'Eggs', quantity: '12' },
  { id: 'r4', name: 'Butter', quantity: null },
]
// Milk: under half of the usual 4 L. Eggs: plenty. Butter: only peanut butter.
const items = [
  { name: 'Milk 2%', canonicalName: 'milk', quantity: 1, unit: 'L' },
  { name: 'Eggs', canonicalName: 'eggs', quantity: 10, unit: 'pcs' },
  { name: 'Peanut butter', canonicalName: 'peanut butter', quantity: 1, unit: 'jar' },
]

function setup(options: Parameters<typeof createFakeServices>[0] = {}) {
  const fake = createFakeServices({ signedIn: true, household: true, items, ...options })
  fake.state.regulars = regulars
  return fake
}
const card = async () => (await screen.findByText('Regulars (4)')).closest('section')!
const names = (fake: ReturnType<typeof setup>) => fake.state.shoppingItems.map((i) => i.name)

describe('regulars and what is at home', () => {
  it('the main button adds only what is running out, and names it', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    const box = await card()
    const main = await within(box).findByRole('button', { name: 'Add the 3 running out' })
    expect(within(box).getByText('Milk, Bread, Butter')).toBeInTheDocument()
    fireEvent.click(main)
    expect(await within(box).findByText('3 regulars added to the list.')).toBeInTheDocument()
    expect(names(fake)).toEqual(['Milk', 'Bread', 'Butter'])
    // Only the eggs are left, and they are at home.
    expect(within(box).queryByRole('button', { name: /running out/ })).not.toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Add it anyway' })).toBeInTheDocument()
  })

  it('“Add all” adds every regular, those at home too', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    fireEvent.click(await within(await card()).findByRole('button', { name: 'Add all (4)' }))
    expect(await screen.findByText('4 regulars added to the list.')).toBeInTheDocument()
    expect(names(fake)).toEqual(['Milk', 'Bread', 'Eggs', 'Butter'])
  })

  it('a regular already on the list is not added again', async () => {
    const fake = setup()
    fake.state.shoppingItems = [{ id: 's1', name: 'bread', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    renderApp(fake.services, '/list')
    fireEvent.click(await within(await card()).findByRole('button', { name: 'Add the 2 running out' }))
    expect(await screen.findByText('2 regulars added to the list.')).toBeInTheDocument()
    expect(names(fake)).toEqual(['bread', 'Milk', 'Butter'])
  })

  it('with nothing running out, says so and keeps “Add all”', async () => {
    const fake = setup({ items: ['Milk', 'Bread', 'Eggs', 'Butter'].map((name) => ({ name })) })
    renderApp(fake.services, '/list')
    const box = await card()
    expect(await within(box).findByText('You have all your regulars at home.')).toBeInTheDocument()
    expect(within(box).queryByRole('button', { name: /running out/ })).not.toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Add all (4)' })).toBeInTheDocument()
  })

  it('doesn’t say all is at home when what is missing is on the list', async () => {
    const fake = setup({ items: [{ name: 'Milk' }, { name: 'Eggs' }, { name: 'Butter' }] })
    fake.state.shoppingItems = [{ id: 's1', name: 'Bread', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    renderApp(fake.services, '/list')
    const box = await card()
    expect(await within(box).findByText('What’s running out is on the list already.')).toBeInTheDocument()
    expect(within(box).queryByText('You have all your regulars at home.')).not.toBeInTheDocument()
  })

  it('while the inventory isn’t loaded, adds them all as before', async () => {
    const fake = setup()
    fake.services.inventory.list = () => new Promise(() => {})
    renderApp(fake.services, '/list')
    const box = await card()
    expect(within(box).getByRole('button', { name: 'Add 4 regulars to the list' })).toBeInTheDocument()
    expect(within(box).queryByRole('button', { name: /running out|^Add all/ })).not.toBeInTheDocument()
  })

  it('the open list says what is at home of each', async () => {
    renderApp(setup().services, '/list')
    const box = await card()
    fireEvent.click(screen.getByText('Regulars (4)'))
    const milk = await within(box).findByRole('button', { name: 'Change Milk, 4 L' })
    expect(milk).toHaveAccessibleDescription('At home: 1 L')
    expect(document.getElementById('at-home-r1')).toHaveClass('text-warn')
    expect(within(box).getByRole('button', { name: 'Change Eggs, 12' })).toHaveAccessibleDescription('At home: 10 pcs')
    expect(document.getElementById('at-home-r3')).toHaveClass('text-muted')
    expect(within(box).getByRole('button', { name: 'Change Butter' })).not.toHaveAccessibleDescription()
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(setup().services, '/list')
    const box = (await screen.findByText('Habituels (4)')).closest('section')!
    expect(await within(box).findByRole('button', { name: 'Ajouter les 3 à racheter' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Tout ajouter (4)' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Article'), { target: { value: 'Eggs' } })
    expect(await screen.findByText(/^Vous en avez\s: 10 unités, frigo$/)).toBeInTheDocument()
  })
})

describe('adding a food that is at home', () => {
  it('says so under the fields once the name matches, and still adds it', async () => {
    const fake = setup()
    renderApp(fake.services, '/list')
    await card()
    const field = screen.getByLabelText('Add an item')
    fireEvent.change(field, { target: { value: 'Milk' } })
    // Not at once: the typing has to pause.
    expect(screen.queryByText(/You have some/)).not.toBeInTheDocument()
    expect(await screen.findByText('You have some: 1 L, fridge')).toHaveAttribute('role', 'status')
    fireEvent.change(field, { target: { value: 'Milkshake' } })
    expect(screen.queryByText(/You have some/)).not.toBeInTheDocument()
    fireEvent.change(field, { target: { value: 'Milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await screen.findByText('1 item to buy')
    expect(names(fake)).toEqual(['Milk'])
    expect(screen.queryByText(/You have some/)).not.toBeInTheDocument()
  })
})
