import { ServiceError } from './services/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { todayIso, daysUntil, sortBySoonestExpiry, parseQuantity, expiringSoon, inTimeFirst, formatQuantity } from './lib/inventory'
import { createFakeServices, fakeItem, moreFoods } from './test/fakeServices'
import { renderApp } from './test/render'
import { RETRY_MS } from './lib/retry'

const isoIn = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days))
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

beforeEach(async () => {
  localStorage.clear()
  setOnline(true)
  await act(() => i18n.changeLanguage('en'))
})

afterEach(() => setOnline(true))

const list = () => screen.getByRole('group', { name: 'Items' })
const names = () => within(list()).getAllByRole('link').map((l) => l.querySelector('.font-semibold')?.textContent)

describe('inventory helpers', () => {
  it('counts days on the local calendar', () => {
    const today = new Date(2026, 11, 17, 23, 30)
    expect(daysUntil('2026-12-17', today)).toBe(0)
    expect(daysUntil('2026-12-18', today)).toBe(1)
    expect(daysUntil('2026-12-15', today)).toBe(-2)
    expect(daysUntil('2027-01-01', today)).toBe(15)
  })

  it('sorts by soonest expiry, undated last, then by name', () => {
    const items = [
      fakeItem({ name: 'Rice' }),
      fakeItem({ name: 'Milk', expiresOn: '2026-12-20' }),
      fakeItem({ name: 'apples' }),
      fakeItem({ name: 'Eggs', expiresOn: '2026-12-18' }),
    ]
    expect(sortBySoonestExpiry(items).map((i) => i.name)).toEqual(['Eggs', 'Milk', 'apples', 'Rice'])
  })

  it('shows the AI’s count units in the phone’s language, plural when several', () => {
    expect(formatQuantity({ quantity: 1, unit: 'bottle' }, 'fr-CA')).toBe('1 bouteille')
    expect(formatQuantity({ quantity: 2, unit: 'bottle' }, 'fr-CA')).toBe('2 bouteilles')
    expect(formatQuantity({ quantity: 6, unit: 'pcs' }, 'fr-CA')).toBe('6 unités')
    expect(formatQuantity({ quantity: 1, unit: 'jar' }, 'fr-CA')).toBe('1 pot')
    expect(formatQuantity({ quantity: 2, unit: 'bottle' }, 'en')).toBe('2 bottles')
    expect(formatQuantity({ quantity: 1.5, unit: 'L' }, 'fr-CA')).toBe('1,5 L')
    expect(formatQuantity({ quantity: 3, unit: 'sachets' }, 'fr-CA')).toBe('3 sachets')
  })

  it('reads quantities typed with a comma or a dot', () => {
    expect(parseQuantity('0,5')).toBe(0.5)
    expect(parseQuantity(' 2 ')).toBe(2)
    expect(parseQuantity('')).toBeNull()
    expect(parseQuantity('two')).toBeNaN()
    expect(parseQuantity(',5')).toBe(0.5)
    expect(parseQuantity('.')).toBeNaN()
    // More than the database holds: said at the field, not "Something went wrong".
    expect(parseQuantity('100000000')).toBeNaN()
  })

  it('in English, a comma before three digits separates thousands; in French it stays the decimal', () => {
    expect(['1,000', '12,500.5', '1,000,000'].map((q) => parseQuantity(q, null, 'en'))).toEqual([1000, 12500.5, 1000000])
    expect(['0,500', '1,5', '1,25'].map((q) => parseQuantity(q, null, 'en'))).toEqual([0.5, 1.5, 1.25])
    expect(parseQuantity('1,000', null, 'fr-CA')).toBe(1)
    expect(parseQuantity('100,000,000', null, 'en')).toBeNaN()
    expect(parseQuantity('1000,000', null, 'en')).toBe(1000)
  })

  it('a scale’s "1,250" is not 1250 kilos, even in English', () => {
    expect(['kg', 'KG', ' L ', 'lb'].map((unit) => parseQuantity('1,250', unit, 'en'))).toEqual([1.25, 1.25, 1.25, 1.25])
    expect(['g', 'ml', 'pack', '', null].map((unit) => parseQuantity('1,250', unit, 'en'))).toEqual([1250, 1250, 1250, 1250, 1250])
    expect(parseQuantity('1,250,000', 'kg', 'en')).toBe(1250000)
  })

  it('expiring soon includes past items and the next few days only', () => {
    const today = new Date(2026, 11, 17)
    const items = [
      fakeItem({ name: 'Old', expiresOn: '2026-12-10' }),
      fakeItem({ name: 'Soon', expiresOn: '2026-12-19' }),
      fakeItem({ name: 'Last day counted', expiresOn: '2026-12-20' }),
      fakeItem({ name: 'Day after', expiresOn: '2026-12-21' }),
      fakeItem({ name: 'Undated' }),
    ]
    expect(expiringSoon(items, 3, today).map((i) => i.name)).toEqual(['Old', 'Soon', 'Last day counted'])
    expect(inTimeFirst(expiringSoon(items, 3, today), today).map((i) => i.name)).toEqual(['Soon', 'Last day counted', 'Old'])
  })
})

describe('inventory screen', () => {
  it('starts empty, adds an item, and shows it on Home under Expiring soon', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory')
    expect(await screen.findByText(/Your inventory is empty/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Add item' }))
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: ' Milk 2% ' } })
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'dairy' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'L' } })
    fireEvent.change(screen.getByLabelText('Expiry date'), { target: { value: isoIn(2) } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))

    expect(await screen.findByRole('group', { name: 'Items' })).toBeInTheDocument()
    expect(state.items).toMatchObject([{ name: 'Milk 2%', category: 'dairy', quantity: 2, unit: 'L', location: 'fridge' }])
    const row = within(list()).getByRole('link')
    expect(row).toHaveTextContent('Milk 2%')
    expect(row).toHaveTextContent('Expires in 2 days')
    expect(row).toHaveTextContent('2 L')
    expect(row).toHaveTextContent('· Fridge')

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    fireEvent.click(await screen.findByRole('link', { name: 'Home' }))
    const soon = await screen.findByRole('list', { name: 'Expiring Soon' })
    expect(soon).toHaveTextContent('Milk 2%')
  })

  it('validates the name and the quantity', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText('Quantity'), { target: { value: 'lots' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    expect(await screen.findByText('Enter a name.')).toBeInTheDocument()
    expect(screen.getByText('Enter a number, like 2 or 0.5.')).toBeInTheDocument()
    expect(state.items).toEqual([])
  })

  it.each([
    ['en', 'Name', 'Quantity', 'Add to inventory', 1000],
    ['fr-CA', 'Nom', 'Quantité', 'Ajouter à l’inventaire', 1],
  ])('saves “1,000” as the language reads it (%s)', async (language, name, quantity, save, saved) => {
    await act(() => i18n.changeLanguage(language))
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/inventory/new')
    fireEvent.change(await screen.findByLabelText(name), { target: { value: 'Flour' } })
    fireEvent.change(screen.getByLabelText(quantity), { target: { value: '1,000' } })
    fireEvent.click(screen.getByRole('button', { name: save }))
    await waitFor(() => expect(fake.state.items.map((i) => i.quantity)).toEqual([saved]))
    await act(() => i18n.changeLanguage('en'))
  })

  it('groups by type, soonest expiry first in each, filters by place, and searches without accents', async () => {
    const items = [
      { name: 'Rice', location: 'pantry' as const, category: 'grains' as const },
      { name: 'Pâté', location: 'fridge' as const, expiresOn: isoIn(6) },
      { name: 'Peas', location: 'freezer' as const, expiresOn: isoIn(90) },
      { name: 'Spinach', location: 'fridge' as const, expiresOn: isoIn(1), category: 'produce' as const },
      { name: 'Old yogurt', location: 'fridge' as const, expiresOn: isoIn(-2) },
      ...moreFoods(3, { location: 'freezer', category: 'frozen' }),
    ]
    renderApp(createFakeServices({ signedIn: true, household: true, items }).services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })
    // Vegetables, then grains, then the rest (other), each by soonest expiry.
    expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Vegetables 1', 'Grains and pasta 1', 'Frozen food 3', 'Other 3'])
    expect(names()).toEqual(['Spinach', 'Rice', 'Zz extra 1', 'Zz extra 2', 'Zz extra 3', 'Old yogurt', 'Pâté', 'Peas'])
    expect(within(screen.getByRole('region', { name: /^Other/ })).getAllByRole('link')[0]).toHaveTextContent('Maybe gone bad (2 days past)')

    fireEvent.click(screen.getByRole('radio', { name: 'Fridge 3' }))
    expect(names()).toEqual(['Spinach', 'Old yogurt', 'Pâté'])

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'pate' } })
    expect(names()).toEqual(['Pâté'])

    fireEvent.click(screen.getByRole('radio', { name: 'Pantry 1' }))
    expect(screen.getByText('Nothing matches.')).toBeInTheDocument()
  })

  it('Expires soon: one list, soonest first, with the places and the search; Home’s View all opens it', async () => {
    const items = [
      { name: 'Milk', category: 'dairy' as const, location: 'fridge' as const, expiresOn: isoIn(2) },
      { name: 'Ham', category: 'meat' as const, location: 'fridge' as const, expiresOn: isoIn(-1) },
      { name: 'Peas', category: 'frozen' as const, location: 'freezer' as const, expiresOn: isoIn(3) },
      { name: 'Cheese', category: 'dairy' as const, location: 'fridge' as const, expiresOn: isoIn(9) },
      { name: 'Rice', category: 'grains' as const, location: 'pantry' as const },
      ...moreFoods(3, { location: 'freezer', category: 'frozen' }),
    ]
    localStorage.setItem('inventory.folded', '["dairy"]')
    renderApp(createFakeServices({ signedIn: true, household: true, items }).services, '/')
    await screen.findByText('Ham')
    fireEvent.click(within(screen.getByRole('heading', { name: 'Expiring Soon' }).parentElement!).getByRole('link', { name: 'View all' }))
    const soon = await screen.findByRole('button', { name: 'Expires soon 3' })
    expect(soon).toHaveAttribute('aria-pressed', 'true')
    const shown = () => within(screen.getByRole('list', { name: 'Items' })).getAllByRole('link').map((l) => l.querySelector('.font-semibold')?.textContent)
    expect(shown()).toEqual(['Ham', 'Milk', 'Peas'])
    // The places count what they would show; emptying a place isn't offered here.
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer 1' }))
    expect(shown()).toEqual(['Peas'])
    expect(screen.queryByRole('button', { name: /Empty|Clear/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Pantry 0' }))
    expect(screen.getByText('Nothing expires in the next 3 days.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Expires soon 0' }))
    expect(names()).toEqual(['Rice'])
  })

  it('folds a category (kept on the phone), shows what to use soon in it, unfolds everything for a search', async () => {
    const items = [
      { name: 'Rice', location: 'pantry' as const, category: 'grains' as const },
      { name: 'Pâté', location: 'fridge' as const, expiresOn: isoIn(6) },
      { name: 'Old yogurt', location: 'fridge' as const, expiresOn: isoIn(-2) },
      ...moreFoods(5, { location: 'pantry', category: 'grains' }),
    ]
    const fake = createFakeServices({ signedIn: true, household: true, items })
    const view = renderApp(fake.services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })
    const other = screen.getByRole('button', { name: /^Other 2/ })
    expect(other).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(other)
    expect(other).toHaveAttribute('aria-expanded', 'false')
    const grains = ['Rice', 'Zz extra 1', 'Zz extra 2', 'Zz extra 3', 'Zz extra 4', 'Zz extra 5']
    expect(names()).toEqual(grains)
    expect(other).toHaveTextContent('1 to use soon')

    // Kept for the next visit.
    view.unmount()
    renderApp(fake.services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })
    expect(names()).toEqual(grains)

    // A search shows every match, folded or not.
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'yog' } })
    expect(names()).toEqual(['Old yogurt'])
    expect(screen.queryByRole('button', { name: /^Other/ })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Fold all categories' }))
    expect(within(list()).queryAllByRole('link')).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Unfold all categories' }))
    expect(names()).toEqual([...grains, 'Old yogurt', 'Pâté'])
  })

  it('a new food’s category follows its name until one is picked', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/inventory/new')
    const name = await screen.findByLabelText('Name')
    const category = screen.getByLabelText('Category')
    fireEvent.change(name, { target: { value: 'Bananes' } })
    expect(category).toHaveValue('fruit')
    expect(screen.getByText('Picked from the name. Change it if it’s not right.')).toBeInTheDocument()
    fireEvent.change(name, { target: { value: 'Frozen peas' } })
    expect(category).toHaveValue('frozen')
    fireEvent.change(name, { target: { value: 'Grandma’s thing' } })
    expect(category).toHaveValue('other')
    expect(screen.queryByText(/Picked from the name/)).not.toBeInTheDocument()

    fireEvent.change(name, { target: { value: 'Salmon' } })
    expect(category).toHaveValue('seafood')
    // Picked by hand: the name no longer changes it.
    fireEvent.change(category, { target: { value: 'leftovers' } })
    fireEvent.change(name, { target: { value: 'Salmon and rice' } })
    expect(category).toHaveValue('leftovers')
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(state.items).toMatchObject([{ name: 'Salmon and rice', category: 'leftovers' }]))
  })

  it('edits an item, moves it to the freezer, then removes it after confirming', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'peas', name: 'Peas' }, ...moreFoods(7)] })
    renderApp(services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: /Peas/ }))

    fireEvent.click(await screen.findByRole('radio', { name: 'Freezer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(state.items[0].location).toBe('freezer'))
    fireEvent.click(await screen.findByRole('radio', { name: 'Freezer 1' }))
    expect(names()).toEqual(['Peas'])

    fireEvent.click(screen.getByRole('link', { name: /Peas/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    const panel = screen.getByRole('group', { name: 'Remove from inventory' })
    expect(panel).toHaveTextContent('Why is “Peas” leaving the inventory?')
    fireEvent.click(within(panel).getByRole('checkbox', { name: 'Add it to the shopping list too' }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Threw it out' }))
    await waitFor(() => expect(state.items.map((i) => i.name)).not.toContain('Peas'))
    // Back on the freezer, which is now empty.
    expect(await screen.findByText('Nothing matches.')).toBeInTheDocument()
    expect(state.outcomes).toEqual({ used: 0, thrown: 1 })
    expect(state.shoppingItems.map((i) => i.name)).toEqual(['Peas'])
  })

  it('saving an item removed on another phone says so and takes it off the list', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'peas', name: 'Peas' }] })
    renderApp(services, '/inventory')
    fireEvent.click(await screen.findByRole('link', { name: /Peas/ }))
    fireEvent.click(await screen.findByRole('radio', { name: 'Freezer' }))
    state.items = []
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    // Not saved back: the screen says it is gone, and the list no longer has it.
    expect(await screen.findByText('This item is no longer in the inventory.')).toBeInTheDocument()
    expect(state.items).toEqual([])
  })

  it('running low adds the food to the list once; used up is counted, added by mistake is not', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'milk', name: 'Milk' }, { id: 'kale', name: 'Kale' }] })
    renderApp(services, '/inventory/milk')
    fireEvent.click(await screen.findByRole('button', { name: 'Running low? Add to the shopping list' }))
    expect(await screen.findByText('On the shopping list.')).toBeInTheDocument()
    expect(state.shoppingItems.map((i) => i.name)).toEqual(['Milk'])
    expect(state.items).toHaveLength(2)

    // Already on the list: no second line is offered.
    fireEvent.click(screen.getByRole('button', { name: 'Remove from inventory' }))
    let panel = screen.getByRole('group', { name: 'Remove from inventory' })
    expect(within(panel).queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.click(within(panel).getByRole('button', { name: 'Used it all' }))
    await waitFor(() => expect(state.items.map((i) => i.id)).toEqual(['kale']))
    expect(state.outcomes).toEqual({ used: 1, thrown: 0 })

    fireEvent.click(await screen.findByRole('link', { name: /Kale/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Remove from inventory' }))
    panel = screen.getByRole('group', { name: 'Remove from inventory' })
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'Remove from inventory' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove from inventory' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Remove from inventory' })).getByRole('button', { name: 'Added by mistake' }))
    await waitFor(() => expect(state.items).toEqual([]))
    expect(state.outcomes).toEqual({ used: 1, thrown: 0 })
    expect(state.shoppingItems).toHaveLength(1)
  })

  it('shows changes made on another device without reloading', async () => {
    const { services, remoteChange } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'a', name: 'Apples' }] })
    renderApp(services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })

    act(() => remoteChange({ type: 'upsert', item: fakeItem({ id: 'b', name: 'Bread', expiresOn: isoIn(1) }) }))
    expect(names()).toEqual(['Bread', 'Apples'])

    act(() => remoteChange({ type: 'remove', id: 'a' }))
    expect(names()).toEqual(['Bread'])
  })

  /** The list answers only when let go, each call with what the server had when asked. */
  function held(fake: ReturnType<typeof createFakeServices>) {
    const real = fake.services.inventory.list
    const answers: (() => void)[] = []
    fake.services.inventory.list = async (id) => {
      const asked = await real(id)
      await new Promise<void>((r) => answers.push(r))
      return asked
    }
    return answers
  }

  it('a change from another phone that arrives while the list loads is not lost', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'a', name: 'Apples' }] })
    const answers = held(fake)
    renderApp(fake.services, '/inventory')
    await waitFor(() => expect(answers.length).toBeGreaterThan(0))
    act(() => fake.remoteChange({ type: 'upsert', item: fakeItem({ id: 'b', name: 'Bread' }) }))
    await act(async () => answers.splice(0).forEach((r) => r()))
    expect(names()).toEqual(['Apples', 'Bread'])
  })

  it('a slow, older load never replaces a newer one', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'a', name: 'Apples' }] })
    const answers = held(fake)
    renderApp(fake.services, '/inventory')
    await waitFor(() => expect(answers.length).toBeGreaterThan(0))
    const older = answers.splice(0)
    fake.state.items = [...fake.state.items, fakeItem({ id: 'b', name: 'Bread', householdId: 'h1' })]
    setOnline(false)
    setOnline(true)
    await waitFor(() => expect(answers.length).toBeGreaterThan(0))
    await act(async () => answers.splice(0).forEach((r) => r()))
    await act(async () => older.forEach((r) => r()))
    expect(names()).toEqual(['Apples', 'Bread'])
  })

  it('renaming an item drops the simple name a scan gave it; other edits keep it', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'a', name: 'Milk 2%', canonicalName: 'milk' }, { id: 'b', name: 'Peas', canonicalName: 'pea' }],
    })
    renderApp(fake.services, '/inventory/a')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Oat drink' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.find((i) => i.id === 'a')).toMatchObject({ name: 'Oat drink', canonicalName: null })

    fireEvent.click(screen.getByRole('link', { name: /Peas/ }))
    fireEvent.change(await screen.findByLabelText('Unit'), { target: { value: 'g' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('group', { name: 'Items' })
    expect(fake.state.items.find((i) => i.id === 'b')).toMatchObject({ unit: 'g', canonicalName: 'pea' })
  })

  it('says an item is gone when someone else removed it while it was open', async () => {
    const { services, remoteChange } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'a', name: 'Apples' }] })
    renderApp(services, '/inventory/a')
    expect(await screen.findByLabelText('Name')).toHaveValue('Apples')
    act(() => remoteChange({ type: 'remove', id: 'a' }))
    expect(screen.getByText('This item is no longer in the inventory.')).toBeInTheDocument()
  })

  it('uses French labels, with the right plurals', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const items = [{ name: 'Lait', expiresOn: isoIn(1) }, { name: 'Œufs', expiresOn: isoIn(5) }]
    renderApp(createFakeServices({ signedIn: true, household: true, items }).services, '/inventory')
    const rows = within(await screen.findByRole('group', { name: 'Aliments' })).getAllByRole('link')
    expect(rows[0]).toHaveTextContent('Expire demain')
    expect(rows[1]).toHaveTextContent('Expire dans 5 jours')
    expect(screen.getByRole('link', { name: 'Ajouter un aliment' })).toBeInTheDocument()
  })
})

describe('clear a place (big cleanup)', () => {
  const stocked = () =>
    createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'p1', name: 'Peas', location: 'freezer' },
        { id: 'p2', name: 'Pizza', location: 'freezer' },
        { id: 'm1', name: 'Milk', location: 'fridge' },
      ],
    })

  it('is only offered on one place, never on All', async () => {
    const fake = stocked()
    fake.state.items.push(...moreFoods(5).map((p) => fakeItem({ ...p, householdId: fake.state.items[0].householdId })))
    renderApp(fake.services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })
    expect(screen.queryByRole('button', { name: /^Clear/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Pantry 0' }))
    expect(screen.queryByRole('button', { name: /^Clear/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Freezer 2' }))
    expect(screen.getByRole('button', { name: 'Clear the freezer…' })).toBeInTheDocument()
  })

  it.each([
    [true, 'auto'],
    [false, 'smooth'],
  ])('glides to the confirmation only if the phone allows motion (reduced: %s)', async (calm, behavior) => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: calm && query.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
    try {
      renderApp(stocked().services, '/inventory?in=freezer')
      fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
      expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior })
    } finally {
      vi.unstubAllGlobals()
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('needs the place typed before it removes anything, then offers Undo and a scan', async () => {
    const { services, state } = stocked()
    renderApp(services, '/inventory?in=freezer')
    fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))

    const dialog = screen.getByRole('alertdialog', { name: 'Clear the freezer?' })
    expect(dialog).toHaveAccessibleDescription('This removes all 2 items from the freezer, for everyone in the household.')
    const word = within(dialog).getByLabelText('To confirm, type “Freezer”')
    expect(word).toHaveFocus()
    const go = within(dialog).getByRole('button', { name: 'Remove 2 items' })
    expect(go).toBeDisabled()
    fireEvent.change(word, { target: { value: 'fridge' } })
    expect(go).toBeDisabled()
    fireEvent.change(word, { target: { value: ' FREEZER ' } })
    expect(go).toBeEnabled()

    fireEvent.click(go)
    expect(await screen.findByRole('status')).toHaveTextContent('2 items removed from the freezer.')
    expect(state.items.map((i) => i.name)).toEqual(['Milk'])
    expect(screen.getByRole('radio', { name: 'Freezer 0' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Scan the freezer now' })).toHaveAttribute('href', '/scan?in=freezer')

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText('2 items are back in the freezer.')).toBeInTheDocument()
    expect(state.items.map((i) => i.name).sort()).toEqual(['Milk', 'Peas', 'Pizza'])
    expect(names()).toEqual(['Peas', 'Pizza'])
  })

  it('an Undo that stops partway still shows the food that did come back', async () => {
    const { services, state } = stocked()
    const restore = services.inventory.restore
    services.inventory.restore = async (ids) => {
      await restore(ids.slice(0, 1))
      throw new ServiceError('network')
    }
    renderApp(services, '/inventory?in=freezer')
    fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
    fireEvent.change(screen.getByLabelText('To confirm, type “Freezer”'), { target: { value: 'freezer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove 2 items' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(state.items).toHaveLength(2)
    expect(names()).toHaveLength(1)
  })

  it('cancel keeps everything', async () => {
    const { services, state } = stocked()
    renderApp(services, '/inventory?in=freezer')
    fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
    fireEvent.change(screen.getByLabelText('To confirm, type “Freezer”'), { target: { value: 'freezer' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(state.items).toHaveLength(3)
    // The typed word does not stay: a second try starts locked again.
    fireEvent.click(screen.getByRole('button', { name: 'Clear the freezer…' }))
    expect(screen.getByRole('button', { name: 'Remove 2 items' })).toBeDisabled()
  })

  it('works in French, with or without accents', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const { services, state } = stocked()
    renderApp(services, '/inventory?in=freezer')
    fireEvent.click(await screen.findByRole('button', { name: 'Vider le congélateur…' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Vider le congélateur\u00a0?' })
    expect(dialog).toHaveAccessibleDescription('Ceci retire les 2 aliments du congélateur, pour tout le foyer.')
    fireEvent.change(within(dialog).getByLabelText('Pour confirmer, écrivez « Congélateur »'), { target: { value: 'congelateur' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retirer 2 aliments' }))
    expect(await screen.findByRole('status')).toHaveTextContent('2 aliments retirés du congélateur.')
    expect(state.items).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Prendre le congélateur en photo' })).toBeInTheDocument()
  })

  it('says so when the connection drops, and removes nothing', async () => {
    const { services, state } = stocked()
    renderApp(services, '/inventory?in=freezer')
    fireEvent.click(await screen.findByRole('button', { name: 'Clear the freezer…' }))
    fireEvent.change(screen.getByLabelText('To confirm, type “Freezer”'), { target: { value: 'Freezer' } })
    state.writesBeforeFailure = 0
    fireEvent.click(screen.getByRole('button', { name: 'Remove 2 items' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.')
    expect(state.items).toHaveLength(3)
    expect(names()).toEqual(['Peas', 'Pizza'])
  })

  it('is hidden offline', async () => {
    renderApp(stocked().services, '/inventory?in=freezer')
    await screen.findByRole('button', { name: 'Clear the freezer…' })
    setOnline(false)
    expect(screen.queryByRole('button', { name: 'Clear the freezer…' })).not.toBeInTheDocument()
  })
})

describe('sync status and offline use', () => {
  it('shows the real sync state on Home', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services)
    const status = await screen.findByRole('region', { name: 'Update status' })
    await waitFor(() => expect(status).toHaveTextContent('Up to date'))
    // All well: one quiet line.
    expect(status).toHaveTextContent(/Up to date · today at/)

    setOnline(false)
    expect(status).toHaveTextContent('Offline')
    expect(status).toHaveTextContent('Changes are paused')
  })

  it('a load that failed is tried again by itself, though the phone has a connection', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const fake = createFakeServices({ signedIn: true, household: true, items: [{ name: 'Cheese', location: 'fridge' }] })
      const { inventory, shopping } = fake.services
      const [items, lines] = [inventory.list, shopping.list]
      let reads = 0
      const lost = async () => (reads++, Promise.reject(new ServiceError('network')))
      inventory.list = lost
      shopping.list = lost
      renderApp(fake.services, '/inventory')
      expect(await screen.findByText(/You are offline/)).toBeInTheDocument()
      const before = reads
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS))
      // One more try each; still nothing, and the page says the same.
      expect(reads).toBe(before + 2)
      expect(screen.getByText(/You are offline/)).toBeInTheDocument()
      // Out of sight: no tries.
      const look = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS * 3))
      expect(reads).toBe(before + 2)
      look.mockRestore()
      const again = vi.fn(lines)
      inventory.list = items
      shopping.list = again
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS))
      expect(await screen.findByText('Cheese')).toBeInTheDocument()
      expect(screen.queryByText(/You are offline/)).not.toBeInTheDocument()
      // Back to normal: nothing more is asked.
      await act(() => vi.advanceTimersByTimeAsync(RETRY_MS * 3))
      expect(again).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('opens offline with the last saved household and inventory, read-only', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ name: 'Cheese', location: 'fridge' }] })
    const first = renderApp(fake.services, '/inventory')
    await screen.findByRole('group', { name: 'Items' })
    await waitFor(() => expect(screen.getByRole('link', { name: 'Add item' })).toBeInTheDocument())
    first.unmount()

    // Next start: no connection at all.
    fake.state.offline = true
    setOnline(false)
    renderApp(fake.services, '/inventory')
    expect(await screen.findByText('Cheese')).toBeInTheDocument()
    expect(screen.getByText(/You are offline/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Add item' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: /Cheese/ }))
    expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled()

    // Back online: editing comes back.
    fake.state.offline = false
    setOnline(true)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled())
  })

  it('without saved data, an offline start shows the error screen, not household setup', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.offline = true
    setOnline(false)
    renderApp(fake.services)
    expect(await screen.findByRole('heading', { name: 'Could not load your household' })).toBeInTheDocument()
  })

  it('signing out clears the saved data', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ name: 'Cheese' }] })
    renderApp(fake.services, '/inventory')
    await screen.findByText('Cheese')
    await waitFor(() => expect(Object.keys(localStorage).some((k) => k.startsWith('cache:inventory'))).toBe(true))
    await act(() => fake.services.auth.signOut())
    expect(Object.keys(localStorage).filter((k) => k.startsWith('cache:'))).toEqual([])
  })
})

describe('settings', () => {
  const alex = { userId: 'u2', displayName: 'Alex', role: 'member' as const }

  it('renames the household and saves the dietary preference', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Rename' }))
    fireEvent.change(screen.getByLabelText('Household name'), { target: { value: 'Le chalet' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the name' }))
    expect(await screen.findByRole('heading', { name: 'Le chalet' })).toBeInTheDocument()
    expect(state.mine?.household.name).toBe('Le chalet')

    // Back to the menu (it shows the new name), then Food and recipes.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('link', { name: /Household Le chalet · 1 member/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: /Food and recipes/ }))
    fireEvent.change(await screen.findByLabelText('Dietary preference'), { target: { value: 'vegetarian' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save the preference' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    expect(state.mine?.household.dietaryPreference).toBe('vegetarian')
  })

  it('the household’s language for food names: shared, saved at once, separate from the app’s language', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more/food')
    const group = await screen.findByRole('radiogroup', { name: 'Language of food names' })
    expect(within(group).getByRole('radio', { name: 'Français' })).toBeChecked()
    fireEvent.click(within(group).getByRole('radio', { name: 'English' }))
    await waitFor(() => expect(state.mine?.household.language).toBe('en'))
    // The fake saves before the screen re-renders: wait for the choice to show.
    await waitFor(() => expect(within(group).getByRole('radio', { name: 'English' })).toBeChecked())
    // The app's own language did not change.
    expect(screen.getByRole('heading', { name: 'Language of food names' })).toBeInTheDocument()
    expect(i18n.language).toBe('en')
  })

  it('after the food language changes, offers to translate the saved names; nothing changes before review', async () => {
    const { services, state } = createFakeServices({
      signedIn: true,
      household: true,
      items: [{ id: 'm', name: 'Lait 2 %' }, { id: 'p', name: 'Pain' }, { id: 'r', name: 'Riz sauvage' }],
    })
    const line = (id: string, name: string, checked = false) => ({ id, name, quantity: null, recipeTitle: null, checked, createdAt: '2026-12-18T00:00:00Z' })
    state.shoppingItems = [line('s1', 'Œufs'), line('s2', 'Lait', true)]
    state.regulars = [{ id: 'g1', name: 'Pain', quantity: '1' }]
    renderApp(services, '/more/food')
    const group = await screen.findByRole('radiogroup', { name: 'Language of food names' })
    fireEvent.click(within(group).getByRole('radio', { name: 'English' }))

    const offer = await screen.findByRole('region', { name: 'Translate the saved names into English?' })
    // Lait 2 %, Pain (item and regular), Riz sauvage, Œufs; the ticked line is left alone.
    expect(offer).toHaveTextContent('The 4 names already saved')
    expect(state.items.map((i) => i.name)).toEqual(['Lait 2 %', 'Pain', 'Riz sauvage'])
    fireEvent.click(within(offer).getByRole('button', { name: 'Translate names' }))

    const review = await screen.findByRole('region', { name: 'Check the new names' })
    expect(state.aiTranslateCalls).toEqual([['Lait 2 %', 'Pain', 'Riz sauvage', 'Œufs']])
    expect(within(review).getAllByRole('checkbox').map((c) => c.closest('label')?.textContent)).toEqual([
      'Lait 2 % becomes Milk 2%',
      'Pain becomes Bread',
      'Œufs becomes Eggs',
    ])
    fireEvent.click(within(review).getByRole('checkbox', { name: 'Œufs becomes Eggs' }))
    fireEvent.click(within(review).getByRole('button', { name: 'Rename 2 names' }))

    expect(await screen.findByText('2 names renamed.')).toBeInTheDocument()
    expect(state.items.map((i) => i.name).sort()).toEqual(['Bread', 'Milk 2%', 'Riz sauvage'])
    expect(state.regulars.map((r) => [r.name, r.quantity])).toEqual([['Bread', '1']])
    expect(state.shoppingItems.map((l) => l.name)).toEqual(['Œufs', 'Lait'])
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByText('2 names renamed.')).not.toBeInTheDocument()
  })

  it('the translate offer can be dismissed, and says so when every name is already in the language', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, items: [{ id: 'r', name: 'Riz sauvage' }] })
    renderApp(services, '/more/food')
    fireEvent.click(within(await screen.findByRole('radiogroup', { name: 'Language of food names' })).getByRole('radio', { name: 'English' }))
    const offer = await screen.findByRole('region', { name: 'Translate the saved names into English?' })
    expect(offer).toHaveTextContent('The name already saved')
    fireEvent.click(within(offer).getByRole('button', { name: 'Translate names' }))
    expect(await screen.findByText('The saved names are already in English.')).toBeInTheDocument()
    expect(state.items[0].name).toBe('Riz sauvage')
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Language of food names' })).getByRole('radio', { name: 'Français' }))
    fireEvent.click(within(await screen.findByRole('region', { name: 'Translate the saved names into French?' })).getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
  })

  it('switches units', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true })
    renderApp(services, '/more/look')
    fireEvent.click(await screen.findByRole('radio', { name: 'Imperial (oz, lb, cups)' }))
    await waitFor(() => expect(state.profile.units).toBe('imperial'))
    expect(screen.getByRole('radio', { name: 'Imperial (oz, lb, cups)' })).toHaveAttribute('aria-checked', 'true')
  })

  it('the owner removes a member after confirming', async () => {
    const { services, state } = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    renderApp(services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Alex' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove Alex' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Remove Alex from the household?')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(state.mine?.members.map((m) => m.userId)).toEqual(['u1']))
    await waitFor(() => expect(screen.queryByText('Alex')).not.toBeInTheDocument())
  })

  it('leaving says who becomes owner, then returns to household setup', async () => {
    const { services } = createFakeServices({ signedIn: true, household: true, otherMembers: [alex] })
    renderApp(services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('Alex becomes the owner')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Set up your household' })).toBeInTheDocument()
  })

  it('the last member is warned that leaving deletes everything', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true }).services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('deletes the household, its inventory and any invitations it sent')
  })

  it('a member who leaves is told they will need a new invitation', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, otherMembers: [alex] }).services, '/more/household')
    fireEvent.click(await screen.findByRole('button', { name: 'Leave household' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('you will need a new invitation')
  })

  it('a member (not owner) cannot remove anyone', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, otherMembers: [{ ...alex, role: 'owner' }] })
    fake.state.mine!.members[0].role = 'member'
    renderApp(fake.services, '/more/household')
    await screen.findByRole('button', { name: 'Leave household' })
    expect(screen.queryByRole('button', { name: 'Remove Alex' })).not.toBeInTheDocument()
  })
})

describe('more of a food already in the freezer (2026-12-22)', () => {
  async function addPeas(change: () => void) {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'p1', name: 'Peas', quantity: 1, unit: 'kg', location: 'freezer' }] })
    renderApp(fake.services, '/inventory/new?in=freezer')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'peas' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '500' } })
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'g' } })
    change()
    return fake
  }
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))

  it('adds to it, and says so before saving', async () => {
    const fake = await addPeas(() => undefined)
    expect(await screen.findByText('Adds to Peas (1 kg): 1.5 kg after saving.')).toBeInTheDocument()
    save()
    await waitFor(() => expect(fake.state.items.map((i) => [i.id, i.quantity])).toEqual([['p1', 1.5]]))
  })

  it('stays its own item in another place or with its own date', async () => {
    const fake = await addPeas(() => fireEvent.click(screen.getByRole('radio', { name: 'Fridge' })))
    expect(screen.queryByText(/^Adds to Peas/)).toBeNull()
    save()
    await waitFor(() => expect(fake.state.items).toHaveLength(2))
  })
})

describe('search and filters only once there are many foods', () => {
  const stock = (n: number) => createFakeServices({ signedIn: true, household: true, items: moreFoods(n) })
  const search = () => screen.queryByRole('searchbox', { name: 'Search' })
  const places = () => screen.queryByRole('radiogroup', { name: 'Where' })
  const soon = () => screen.queryByRole('button', { name: /^Expires soon/ })
  const shownAll = () => screen.findByRole('group', { name: 'Items' })

  it('are hidden with 7 foods and shown with 8', async () => {
    const { unmount } = renderApp(stock(7).services, '/inventory')
    await shownAll()
    expect(search()).not.toBeInTheDocument()
    expect(places()).not.toBeInTheDocument()
    expect(soon()).not.toBeInTheDocument()
    unmount()
    localStorage.clear() // Not the 7 kept on the phone.
    renderApp(stock(8).services, '/inventory')
    await shownAll()
    expect(search()).toBeInTheDocument()
    expect(places()).toBeInTheDocument()
    expect(soon()).toBeInTheDocument()
  })

  it('count the whole inventory, not what a filter or a search shows', async () => {
    renderApp(stock(8).services, '/inventory')
    await shownAll()
    fireEvent.change(search()!, { target: { value: 'extra 3' } })
    expect(names()).toEqual(['Zz extra 3'])
    fireEvent.click(screen.getByRole('radio', { name: 'Pantry 0' }))
    fireEvent.change(search()!, { target: { value: '' } })
    fireEvent.click(screen.getByRole('radio', { name: 'All 8' }))
    expect(places()).toBeInTheDocument()
  })

  it.each(['in=freezer', 'soon=1', 'q=extra'])('stay with few foods while ?%s is on, with the way back to all', async (on) => {
    renderApp(stock(3).services, `/inventory?${on}`)
    // Once loaded: all 3 counted.
    expect(await screen.findByRole('button', { name: /^Expires soon/ })).toBeInTheDocument()
    await screen.findByRole('radio', { name: 'All ' + (on === 'soon=1' ? 0 : 3) })
    expect(search()).toBeInTheDocument()
    if (on === 'in=freezer') fireEvent.click(await screen.findByRole('radio', { name: 'All 3' }))
    if (on === 'soon=1') fireEvent.click(soon()!)
    if (on === 'q=extra') fireEvent.change(search()!, { target: { value: '' } })
    await shownAll()
    expect(names()).toHaveLength(3)
    expect(places()).not.toBeInTheDocument()
  })

  it('keep the search under the fingers when the foods drop below 8', async () => {
    const fake = stock(8)
    renderApp(fake.services, '/inventory')
    await shownAll()
    fireEvent.focus(search()!)
    fireEvent.click(screen.getByRole('button', { name: 'Used or thrown out: Zz extra 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Used it all' }))
    await waitFor(() => expect(names()).toHaveLength(7))
    expect(search()).toBeInTheDocument()
  })

  it('do not flash while the inventory loads', () => {
    renderApp(stock(3).services, '/inventory')
    expect(search()).not.toBeInTheDocument()
  })
})
