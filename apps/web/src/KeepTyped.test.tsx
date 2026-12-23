import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { categoryFromTags } from './lib/barcode'
import { clearMemory } from './lib/memory'
import { createFakeServices, fakeItem, fakeRecipe, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'
import { render } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { Root } from './Root'
import { ServiceError, type Services } from './services/types'
import { nextDays } from './lib/week'

beforeEach(async () => {
  localStorage.clear()
  clearMemory()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})
const home = () => createFakeServices({ signedIn: true, household: true })
const tab = (name: string) => fireEvent.click(within(screen.getByRole('navigation')).getByRole('link', { name }))
/** With the browser's own history, so Back works as on the phone. */
function renderWithHistory(services: Services, path: string) {
  window.history.pushState(null, '', path)
  return render(
    <BrowserRouter>
      <Root services={services} />
    </BrowserRouter>,
  )
}
/** Android's Back. */
const back = () => act(async () => {
  window.history.back()
  await new Promise((r) => setTimeout(r, 30))
})

describe('a form left without saving', () => {
  it('add item: a save without an answer is still known after Back, not counted twice', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'p', name: 'Peas', canonicalName: 'peas', category: 'frozen', location: 'freezer', quantity: 1, unit: 'kg' })]
    renderWithHistory(fake.services, '/inventory/new?in=freezer')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Peas' } })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Where' })).getByRole('radio', { name: 'Freezer' }))
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'g' } })
    fake.state.lostAnswers = 1
    fake.state.noReads = true
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    act(() => fake.remoteChange({ type: 'upsert', item: fake.state.items[0] }))
    tab('Home')
    await screen.findByRole('heading', { name: /^Welcome/ })
    await back()
    fireEvent.click(await screen.findByRole('button', { name: 'Add to inventory' }))
    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.quantity)).toEqual([1.5])
  })

  it('edit a recipe: what was typed is still compared with the version it was typed over', async () => {
    const fake = home()
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Old soup' }), starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderWithHistory(fake.services, '/recipes/saved/sv/edit')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'My soup' } })
    tab('Home')
    await screen.findByRole('heading', { name: /^Welcome/ })
    fake.state.savedRecipes = [{ ...fake.state.savedRecipes[0], recipe: { ...fake.state.savedRecipes[0].recipe, note: 'Their note.' } }]
    act(() => void window.dispatchEvent(new Event('offline')))
    act(() => void window.dispatchEvent(new Event('online')))
    await act(() => new Promise((r) => setTimeout(r, 30)))
    await back()
    expect(await screen.findByLabelText('Name')).toHaveValue('My soup')
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }))
    expect(await screen.findByText(/changed on another phone while you were editing/)).toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe.title).toBe('Old soup')
  })

  it('add item: Back brings back what was typed; opened anew, it is empty', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'e', name: 'Eggs' })]
    renderWithHistory(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: 'Add item' }))
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Rice' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } })
    tab('List')
    await waitFor(() => expect(screen.queryByLabelText('Unit')).not.toBeInTheDocument())
    await back()
    expect(await screen.findByLabelText('Name')).toHaveValue('Rice')
    expect(screen.getByLabelText('Quantity')).toHaveValue('2')
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
    fireEvent.click(await screen.findByRole('link', { name: 'Add item' }))
    expect(await screen.findByLabelText('Name')).toHaveValue('')
  })

  it('an item only looked at shows how it is now, not how it was', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'e', name: 'Eggs', quantity: 12, unit: 'pcs' })]
    renderWithHistory(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: /Eggs/ }))
    expect(await screen.findByLabelText('Quantity')).toHaveValue('12')
    tab('List')
    await waitFor(() => expect(screen.queryByLabelText('Unit')).not.toBeInTheDocument())
    act(() => fake.remoteChange({ type: 'upsert', item: { ...fake.state.items[0], quantity: 6 } }))
    await back()
    expect(await screen.findByLabelText('Quantity')).toHaveValue('6')
  })

  it('Tell the app: the proposed changes are still there, but not once they are being saved', async () => {
    const fake = home()
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Pears', quantity: 4, unit: 'pcs' })]
    renderWithHistory(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText(/What did you eat/), { target: { value: 'We bought 4 pears' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('button', { name: 'Confirm 1 change' })
    tab('List')
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Confirm 1 change' })).not.toBeInTheDocument())
    await back()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    tab('List')
    await waitFor(() => expect(fake.state.items.map((i) => i.name)).toContain('Pears'))
    await back()
    expect(screen.queryByRole('button', { name: 'Confirm 1 change' })).not.toBeInTheDocument()
  })
})

describe('Undo', () => {
  it('a meal taken off the plan comes back with its leftovers lunch', async () => {
    const fake = home()
    const [today, tomorrow] = nextDays()
    fake.state.savedRecipes = [{ id: 's1', recipe: fakeRecipe({ title: 'Chili' }), starred: false, cookedCount: 0, lastCookedAt: null, createdAt: '2026-12-01T00:00:00Z' } as never]
    fake.state.mealPlan = [
      { id: 'p1', day: today, savedId: 's1', meal: 'supper', leftovers: false },
      { id: 'p2', day: tomorrow, savedId: 's1', meal: 'lunch', leftovers: true },
    ]
    renderApp(fake.services, '/recipes/week')
    fireEvent.click((await screen.findAllByRole('button', { name: /^Take Chili off the plan/ }))[0])
    expect(await screen.findByText('Chili is off the plan.')).toBeInTheDocument()
    expect(fake.state.mealPlan).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.mealPlan.map((p) => [p.day, p.meal, p.leftovers])).toEqual([[today, 'supper', false], [tomorrow, 'lunch', true]]))
    await waitFor(() => expect(screen.queryByText('Chili is off the plan.')).not.toBeInTheDocument())
  })

  it('leftovers frozen by mistake go back to the fridge with their date', async () => {
    const fake = home()
    const date = nextDays()[2]
    fake.state.items = [fakeItem({ id: 'l', name: 'Chili', category: 'leftovers', canonicalName: 'leftovers', location: 'fridge', expiresOn: date, expiryEstimated: true })]
    renderApp(fake.services, '/')
    fireEvent.click(await screen.findByRole('button', { name: /Leftovers/ }))
    fireEvent.click(screen.getByRole('button', { name: /^Freeze/ }))
    await waitFor(() => expect(fake.state.items[0].location).toBe('freezer'))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ location: 'fridge', expiresOn: date }))
  })

  it('food removed from its page: the next screen offers Undo, and to buy it again', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'e', name: 'Eggs' }), fakeItem({ id: 'm', name: 'Milk' })]
    renderApp(fake.services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: /Eggs/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(screen.getByRole('button', { name: /Threw it out/ }))
    expect(await screen.findByText('Eggs: thrown out.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add to the shopping list' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((l) => l.name)).toEqual(['Eggs']))
    expect(await screen.findByText('On the shopping list.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('link', { name: /Eggs/ })).toBeInTheDocument()
  })

  it('opened from Home, Undo is on Home and leaves with the next screen', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'e', name: 'Eggs', expiresOn: nextDays()[1] })]
    renderApp(fake.services, '/')
    fireEvent.click(await screen.findByRole('link', { name: /Eggs/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(screen.getByRole('button', { name: /Added by mistake/ }))
    expect(await screen.findByText('Eggs: removed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    tab('List')
    await waitFor(() => expect(screen.queryByText('Eggs: removed.')).not.toBeInTheDocument())
  })

  it('after Undo on Home, neither Home nor the inventory says it was used up again', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'm', name: 'Milk', expiresOn: nextDays()[1] })]
    renderApp(fake.services, '/')
    fireEvent.click(await screen.findByRole('link', { name: /Milk/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(screen.getByRole('button', { name: /Used it all/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    // Said here once, as before.
    expect(await screen.findByText('Milk is back.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /^Inventory/ }))
    expect(await screen.findByRole('link', { name: /^Milk/ })).toBeInTheDocument()
    expect(screen.queryByText('Milk: used it all.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    tab('Home')
    await screen.findByRole('link', { name: /Milk/ })
    expect(screen.queryByText('Milk: used it all.')).not.toBeInTheDocument()
    expect(screen.queryByText('Milk is back.')).not.toBeInTheDocument()
  })

  it.each([
    ['saved: the inventory stops saying it was used up', true],
    ['refused: the inventory still offers Undo', false],
  ])('the inventory opened while Undo on Home is saving; %s', async (_, saved) => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'm', name: 'Milk', expiresOn: nextDays()[1] })]
    const restore = fake.services.inventory.restore
    let answer = () => {}
    vi.spyOn(fake.services.inventory, 'restore').mockImplementationOnce(async (...args) => {
      await new Promise<void>((done) => (answer = done))
      if (!saved) throw new ServiceError('network')
      return restore(...args)
    })
    renderApp(fake.services, '/')
    fireEvent.click(await screen.findByRole('link', { name: /Milk/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(screen.getByRole('button', { name: /Used it all/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    fireEvent.click(screen.getByRole('link', { name: /^Inventory/ }))
    expect(await screen.findByText('Milk: used it all.')).toBeInTheDocument()
    await act(async () => answer())
    if (saved) {
      expect(await screen.findByRole('link', { name: /^Milk/ })).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByText('Milk: used it all.')).not.toBeInTheDocument())
    } else {
      expect(screen.getByText('Milk: used it all.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(await screen.findByText('Milk is back.')).toBeInTheDocument()
    }
  })
})

describe('Tell the app: we bought milk', () => {
  async function tell(fake: ReturnType<typeof home>) {
    renderApp(fake.services, '/inventory/update')
    fireEvent.change(await screen.findByLabelText(/What did you eat/), { target: { value: 'We bought milk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  }

  it('without an amount, it can be added as another item, and the list line is ticked', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'm', name: 'Milk', quantity: 1, unit: 'L', location: 'fridge' })]
    fake.state.shoppingItems = [{ id: 'l1', name: 'Milk', quantity: null, checked: false } as never]
    fake.state.aiChanges = [proposedChange({ action: 'add', itemId: 'm', name: 'Milk', canonicalName: 'milk', quantity: null, unit: null, location: null })]
    await tell(fake)
    fireEvent.click(await screen.findByRole('button', { name: 'Add it as another item' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByText('Ticked off on the shopping list: Milk.')).toBeInTheDocument()
    expect(fake.state.items.filter((i) => i.name === 'Milk')).toHaveLength(2)
    expect(fake.state.items.find((i) => i.id === 'm')?.quantity).toBe(1)
    expect(fake.state.shoppingItems[0].checked).toBe(true)
  })

  it('food eaten ticks nothing', async () => {
    const fake = home()
    fake.state.items = [fakeItem({ id: 'm', name: 'Milk' })]
    fake.state.shoppingItems = [{ id: 'l1', name: 'Milk', quantity: null, checked: false } as never]
    fake.state.aiChanges = [proposedChange({ action: 'remove', itemId: 'm', name: 'Milk' })]
    await tell(fake)
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.items.some((i) => i.id === 'm')).toBe(false))
    expect(fake.state.shoppingItems[0].checked).toBe(false)
  })
})

describe('where a new food goes', () => {
  const checked = () => within(screen.getByRole('radiogroup', { name: 'Where' })).getByRole('radio', { checked: true })

  it('follows its name until a place is picked', async () => {
    renderApp(home().services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Rice' } })
    expect(checked()).toHaveAccessibleName('Pantry')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Milk' } })
    expect(checked()).toHaveAccessibleName('Fridge')
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Where' })).getByRole('radio', { name: 'Freezer' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Rice' } })
    expect(checked()).toHaveAccessibleName('Freezer')
  })

  it('stays in the place whose list it was added from', async () => {
    renderApp(home().services, '/inventory/new?in=fridge')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Rice' } })
    expect(checked()).toHaveAccessibleName('Fridge')
  })

  it.each([
    [['en:plant-based-foods-and-beverages', 'en:fruits-and-vegetables-based-foods', 'en:canned-foods', 'en:canned-tomatoes', 'en:vegetables'], 'canned'],
    [['en:plant-based-foods', 'en:legumes-and-their-products', 'en:spreads', 'en:peanut-butters'], 'condiments'],
    [['en:beverages', 'en:fruits-and-vegetables-based-foods', 'en:fruit-juices'], 'beverages'],
    [['en:snacks', 'en:cereals-and-potatoes', 'en:chips-and-fries'], 'snacks'],
    [['en:seafood', 'en:canned-foods', 'en:canned-tunas'], 'canned'],
    [['en:fruits', 'en:fresh-fruits'], 'fruit'],
    [['en:cereals-and-potatoes', 'en:pastas'], 'grains'],
  ])('barcode tags %j are %s', (tags, category) => expect(categoryFromTags(tags)).toBe(category))
})

describe('scrolling', () => {
  it('a new screen opens at its top; Back returns to where the list was', async () => {
    let y = 0
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(((_x: number, top: number) => (y = top)) as never)
    const fake = home()
    fake.state.items = [fakeItem({ id: 'e', name: 'Eggs' })]
    renderWithHistory(fake.services, '/inventory')
    const link = await screen.findByRole('link', { name: /Eggs/ })
    y = 700
    fireEvent.scroll(window)
    fireEvent.click(link)
    await screen.findByLabelText('Name')
    expect(y).toBe(0)
    await back()
    await screen.findByRole('link', { name: /Eggs/ })
    expect(y).toBe(700)
    scrollTo.mockRestore()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0, writable: true })
  })
})

describe('a saved recipe being typed', () => {
  it('Back brings back what was typed', async () => {
    const fake = home()
    renderWithHistory(fake.services, '/recipes/saved/new')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Tourtière' } })
    tab('List')
    await waitFor(() => expect(screen.queryByLabelText('Name')).not.toBeInTheDocument())
    await back()
    expect(await screen.findByLabelText('Name')).toHaveValue('Tourtière')
  })
})
