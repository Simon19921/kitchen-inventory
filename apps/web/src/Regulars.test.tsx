import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import type { ShoppingItem } from './services/types'
import { aisleOf, orderedAisles } from './lib/aisles'
import { manualPrice } from './lib/prices'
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
    expect(within(box).getByRole('button', { name: 'Add the 2 running out' })).toBeVisible()
    fireEvent.click(screen.getByText('Regulars (3)'))
    fireEvent.click(await within(box).findByRole('button', { name: 'Add the 2 running out' }))
    expect(await within(box).findByText('2 regulars added to the list.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity, i.checked])).toEqual([
      ['milk', null, false],
      ['Bread', null, true],
      ['Bread', null, false],
      ['Eggs', null, false],
    ])
    expect(within(box).queryByRole('button', { name: /^Add (the|all)/ })).not.toBeInTheDocument()

    fireEvent.change(within(box).getByLabelText('Add a regular'), { target: { value: 'milk' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Add to regulars' }))
    expect(await within(box).findByText('It’s already in your regulars.')).toBeInTheDocument()
    fireEvent.change(within(box).getByLabelText('Add a regular'), { target: { value: 'Bananas' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Add to regulars' }))
    expect(await within(box).findByRole('button', { name: 'Change Bananas' })).toBeInTheDocument()
    expect(within(box).getByRole('button', { name: 'Add the one running out' })).toBeInTheDocument()

    fireEvent.click(within(box).getByRole('button', { name: 'Change Milk, 4 L' }))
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
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter l’article à racheter' }))
    expect(await screen.findByText('1 habituel ajouté à la liste.')).toBeInTheDocument()
    expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Lait'])
  })
})

describe('regulars back in front', () => {
  it('are loaded again, so the other phone’s changes show', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: null }]
    renderApp(fake.services, '/list')
    await screen.findByText('Regulars (1)')
    fake.state.regulars = [...fake.state.regulars, { id: 'r2', name: 'Bread', quantity: null }]
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByText('Regulars (2)')).toBeInTheDocument()
  })
})

describe('a regulars load that answers late', () => {
  it('does not bring back a regular removed meanwhile', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: null }, { id: 'r2', name: 'Bread', quantity: null }]
    const load = fake.services.shopping.regulars
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Change Milk' }))
    let answer = () => {}
    const slow = new Promise<void>((r) => (answer = r))
    const asked = vi.fn(async (id: string) => {
      const before = await load(id)
      await slow
      return before
    })
    fake.services.shopping.regulars = asked
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(asked).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Remove Milk from your regulars' }))
    await screen.findByText('Regulars (1)')
    await act(async () => answer())
    expect(screen.getByText('Regulars (1)')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Change Milk' })).not.toBeInTheDocument()
  })
})

describe('closing the form of a regular', () => {
  const button = (name: string) => screen.getByRole('button', { name })
  async function open(name = 'Bread') {
    const fake = createFakeServices({ signedIn: true, household: true })
    // The same aisle, so the order on the screen is this one.
    fake.state.regulars = ['Bagels', 'Bread', 'Buns'].map((n, i) => ({ id: `r${i}`, name: n, quantity: null }))
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByText('Regulars (3)'))
    fireEvent.click(await screen.findByRole('button', { name: `Change ${name}` }))
    expect(within(screen.getByRole('form', { name })).getByLabelText('Amount')).toHaveFocus()
    return fake
  }

  it('Cancel and Escape put the focus back on it, and change nothing', async () => {
    const fake = await open()
    fireEvent.click(button('Cancel'))
    expect(button('Change Bread')).toHaveFocus()
    fireEvent.click(button('Change Bread'))
    const amount = within(screen.getByRole('form', { name: 'Bread' })).getByLabelText('Amount')
    fireEvent.change(amount, { target: { value: '2' } })
    fireEvent.keyDown(amount, { key: 'Escape' })
    expect(screen.queryByRole('form', { name: 'Bread' })).not.toBeInTheDocument()
    expect(button('Change Bread')).toHaveFocus()
    expect(fake.state.regulars[1].quantity).toBeNull()
  })

  it('Save puts it back on the regular, under its new name', async () => {
    await open()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Brown bread' } })
    fireEvent.click(button('Save'))
    expect(await screen.findByRole('button', { name: 'Change Brown bread' })).toHaveFocus()
  })

  it('Remove puts it on the next one, or on the one before the last', async () => {
    await open()
    fireEvent.click(button('Remove Bread from your regulars'))
    await screen.findByText('Regulars (2)')
    expect(button('Change Buns')).toHaveFocus()
    fireEvent.click(button('Change Buns'))
    await waitFor(() => expect(button('Remove Buns from your regulars')).toBeEnabled())
    fireEvent.click(button('Remove Buns from your regulars'))
    await screen.findByText('Regulars (1)')
    expect(button('Change Bagels')).toHaveFocus()
  })

  it('a slow save leaves alone the regular opened meanwhile', async () => {
    const fake = await open()
    const update = fake.services.shopping.updateRegular
    let answer = () => {}
    const slow = new Promise<void>((r) => (answer = r))
    fake.services.shopping.updateRegular = async (...args) => {
      await slow
      return update(...args)
    }
    fireEvent.change(within(screen.getByRole('form', { name: 'Bread' })).getByLabelText('Amount'), { target: { value: '2' } })
    fireEvent.click(button('Save'))
    fireEvent.click(button('Change Buns'))
    await act(async () => answer())
    expect(await screen.findByRole('button', { name: 'Change Bread, 2' })).not.toHaveFocus()
    expect(within(screen.getByRole('form', { name: 'Buns' })).getByLabelText('Amount')).toHaveFocus()
  })
})

describe('usual amounts and aisles (owner request 2026-12-22)', () => {
  const button = (name: string | RegExp) => screen.getByRole('button', { name })
  const headings = () => [...document.querySelectorAll('main h2[id^="aisle-"]')].map((h) => h.textContent)

  it('a regular is added with its amount, changed later, and goes on the list with it', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/list')
    const box = (await screen.findByText('Regulars')).closest('section')!
    fireEvent.change(await within(box).findByLabelText('Add a regular'), { target: { value: 'Eggs' } })
    fireEvent.change(within(box).getByLabelText('Amount'), { target: { value: '12' } })
    fireEvent.click(button('Add to regulars'))
    fireEvent.click(await screen.findByRole('button', { name: 'Change Eggs, 12' }))
    const form = within(screen.getByRole('form', { name: 'Eggs' }))
    fireEvent.change(form.getByLabelText('Amount'), { target: { value: '18' } })
    fireEvent.click(form.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Change Eggs, 18' })
    fireEvent.click(button('Add the one running out'))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity])).toEqual([['Eggs', '18']]))
  })

  it('saving sends only what was changed here, not what the other phone changed meanwhile', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: '2 L' }]
    const update = vi.spyOn(fake.services.shopping, 'updateRegular')
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Change Milk, 2 L' }))
    fake.state.regulars = [{ id: 'r1', name: 'Milk 2%', quantity: '2 L' }]
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    const form = within(await screen.findByRole('form', { name: 'Milk 2%' }))
    fireEvent.change(form.getByLabelText('Amount'), { target: { value: '4 L' } })
    fireEvent.click(form.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Change Milk 2%, 4 L' })
    expect(update).toHaveBeenCalledWith('r1', { quantity: '4 L' })

    // Nothing changed: the form just closes.
    fireEvent.click(button('Change Milk 2%, 4 L'))
    fireEvent.click(button('Save'))
    expect(screen.queryByRole('form', { name: 'Milk 2%' })).not.toBeInTheDocument()
    expect(update).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['another aisle', { name: 'Milk', aisle: 'pantry' as const }, 'Pantry'],
    ['a name that goes in another aisle', { name: 'Apples' }, 'Fruits and vegetables'],
  ])('what is typed stays when the other phone gives it %s; it moves once the form closes', async (_, theirs, aisle) => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: '2 L' }]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByText('Regulars (1)'))
    fireEvent.click(await screen.findByRole('button', { name: 'Change Milk, 2 L' }))
    fireEvent.change(within(screen.getByRole('form', { name: 'Milk' })).getByLabelText('Amount'), { target: { value: '4 L' } })
    // Bread comes with it, to see that the other phone's changes have arrived.
    fake.state.regulars = [{ id: 'r1', quantity: '2 L', ...theirs }, { id: 'r2', name: 'Bread', quantity: null }]
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await screen.findByRole('button', { name: 'Change Bread' })

    const form = within(screen.getByRole('form', { name: theirs.name }))
    expect(form.getByLabelText('Amount')).toHaveValue('4 L')
    expect(form.getByLabelText('Amount')).toHaveFocus()
    fireEvent.click(form.getByRole('button', { name: 'Save' }))
    const row = await screen.findByRole('button', { name: `Change ${theirs.name}, 4 L` })
    expect(within(row.closest('section')!).getByRole('heading', { level: 3 })).toHaveTextContent(aisle)
    expect(fake.state.regulars[0]).toMatchObject({ ...theirs, quantity: '4 L' })
  })

  it('a new name already used by another regular is refused, and the form stays open', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Milk', quantity: null }, { id: 'r2', name: 'Bread', quantity: null }]
    renderApp(fake.services, '/list')
    fireEvent.click(await screen.findByRole('button', { name: 'Change Bread' }))
    // Nothing to buy yet: the order of the aisles is reached from here.
    expect(screen.getAllByRole('link', { name: 'Aisle order' })).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'milk' } })
    fireEvent.click(button('Save'))
    expect(await screen.findByText('It’s already in your regulars.')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Bread' })).toBeInTheDocument()
  })

  it('both are grouped by aisle; an aisle picked for a regular moves its line too', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.regulars = [{ id: 'r1', name: 'Cookies', quantity: null }, { id: 'r2', name: 'Milk', quantity: null }]
    fake.state.shoppingItems = [line('1', 'Cookies'), line('2', 'Milk')]
    const first = renderApp(fake.services, '/list')
    const box = (await screen.findByText('Regulars (2)')).closest('section')!
    expect(within(box).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Dairy and eggs', 'Bakery'])
    expect(headings()).toEqual(['Dairy and eggs', 'Bakery'])
    fireEvent.click(button('Change Cookies'))
    fireEvent.change(screen.getByLabelText('Aisle'), { target: { value: 'pantry' } })
    fireEvent.click(button('Save'))
    await waitFor(() => expect(headings()).toEqual(['Dairy and eggs', 'Pantry']))
    // In a store without signal: the same, from the phone.
    first.unmount()
    fake.services.shopping.regulars = () => Promise.reject(new Error('offline'))
    renderApp(fake.services, '/list')
    await screen.findByText('Milk')
    expect(headings()).toEqual(['Dairy and eggs', 'Pantry'])
  })

  it('the aisles are put in the store’s order, for the household; the list follows, also without signal', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.shoppingItems = [line('1', 'Milk'), line('2', 'Apples'), line('3', 'Toilet paper')]
    const first = renderApp(fake.services, '/list')
    await screen.findByText('Milk')
    expect(headings()).toEqual(['Fruits and vegetables', 'Dairy and eggs', 'Household and care'])
    fireEvent.click(screen.getByRole('link', { name: 'Aisle order' }))
    expect(await screen.findByRole('button', { name: 'Move Fruits and vegetables up' })).toBeDisabled()
    fireEvent.click(button('Move Dairy and eggs up'))
    fireEvent.click(button('Move Fruits and vegetables down'))
    await waitFor(() => expect(fake.state.aisleOrder.slice(0, 3)).toEqual(['dairy', 'meat', 'produce']))
    expect(screen.getByText('Fruits and vegetables: 3 of 9')).toBeInTheDocument()
    first.unmount()
    fake.services.shopping.aisleOrder = () => Promise.reject(new Error('offline'))
    renderApp(fake.services, '/list')
    await screen.findByText('Milk')
    expect(headings()).toEqual(['Dairy and eggs', 'Fruits and vegetables', 'Household and care'])
  })

  it('a move that can’t be saved goes back and says so; back to the usual order', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aisleOrder = ['frozen']
    renderApp(fake.services, '/list/aisles')
    const rows = () => within(screen.getByRole('list', { name: 'Aisle order' })).getAllByRole('listitem').map((r) => r.textContent)
    await waitFor(() => expect(rows()[0]).toBe('Frozen'))
    const save = fake.services.shopping.setAisleOrder
    fake.services.shopping.setAisleOrder = () => Promise.reject(new Error('down'))
    fireEvent.click(button('Move Frozen down'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(rows()[0]).toBe('Frozen')
    fake.services.shopping.setAisleOrder = save
    fireEvent.click(button('Back to the usual order'))
    await waitFor(() => expect(fake.state.aisleOrder).toEqual([]))
    expect(rows()[0]).toBe('Fruits and vegetables')
  })

  it('places everyday groceries, household goods too, in English and French', () => {
    const at = (names: string) => new Set(names.split('|').map(aisleOf))
    expect(at('Toilet paper|Papier de toilette|Essuie-tout|Dish soap|Savon à vaisselle|Sacs à poubelle|Cat food|Litière|Crème solaire|Piles|Papier d’aluminium|Freezer bags')).toEqual(new Set(['household']))
    expect(at('Potatoes|Tomatoes|Mangoes|Fruits|Légumes|Tomates cerises')).toEqual(new Set(['produce']))
    expect(at('Tomato sauce|Sauce tomate|Canned tomatoes|Soupe|Avoine|Maïs en conserve')).toEqual(new Set(['pantry']))
    expect(at('Pizza|Frites|French fries|Frozen peas')).toEqual(new Set(['frozen']))
    // Made from a food, but kept somewhere else.
    expect(at('Pizza sauce|Sauce à pizza|Fish sauce|Sauce de poisson|Strawberry jam|Confiture de fraises|Compote de pommes|Onion powder|Corn starch|Lait condensé|Chocolat au lait|Gravy')).toEqual(new Set(['pantry']))
    expect(at('Pizza dough|Pâte à pizza|Pain aux raisins|Pain à l’ail')).toEqual(new Set(['bakery']))
    expect(at('Yogourt aux fraises|Fromage à pizza|Chocolate milk')).toEqual(new Set(['dairy']))
    expect(at('Fish sticks|Bâtonnets de poisson|Egg rolls|Frozen strawberries')).toEqual(new Set(['frozen']))
    // Words that only look like household goods.
    expect(aisleOf('Rice paper')).not.toBe('household')
    expect(aisleOf('Sponge cake')).not.toBe('household')
    expect(aisleOf('Lait d’avoine')).toBe('dairy')
  })

  it('an order from another version of the app: unknown aisles are ignored, new ones come last', () => {
    expect(orderedAisles(['frozen', 'garden', 'frozen', 'dairy']).slice(0, 3)).toEqual(['frozen', 'dairy', 'produce'])
    expect(orderedAisles([])).toHaveLength(9)
  })

  it('a price saved for tomatoes before still counts', () => {
    const at = new Date().toISOString()
    localStorage.setItem('cache:prices:h1', JSON.stringify({ maxi: { tomatoe: { price: 3, size: '1 kg', onSale: false, at } } }))
    expect(manualPrice('h1', 'maxi', 'Tomatoes')?.price).toBe(3)
    expect(manualPrice('h1', 'maxi', 'Tomato')?.price).toBe(3)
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

