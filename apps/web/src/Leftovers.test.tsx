import { beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { leftoverItem, leftoverServings, leftoversToEat, portionsAsked, suggestedPortions } from './lib/leftovers'
import { estimateExpiry } from './lib/shelfLife'
import { formatQuantity } from './lib/inventory'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const addDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

describe('leftovers: helpers', () => {
  it('a long recipe title still fits in the inventory name (review of 2026-12-30)', () => {
    const name = `Leftovers: ${'Slow cooker honey garlic chicken thighs with potatoes and green beans, the easy weeknight family dinner everyone loves'}`
    expect(name.length).toBeGreaterThan(120)
    expect(leftoverItem(name, 2, 'fridge').name).toHaveLength(120)
    expect(leftoverItem('Leftovers: Chili', 2, 'fridge').name).toBe('Leftovers: Chili')
  })

  it('suggests the portions made beyond the usual ones', () => {
    expect(suggestedPortions(6, 2)).toBe(4)
    expect(suggestedPortions(2, 2)).toBe(0)
    // Less than the household eats: none, never a negative number.
    expect(suggestedPortions(2, 4)).toBe(0)
    expect(suggestedPortions(4, null)).toBe(0)
    expect(suggestedPortions(40, 2)).toBe(12)
  })

  it('a leftover keeps like leftovers whatever the dish is called, not like its raw meat or dry rice', () => {
    for (const name of ['Leftovers: Beef chili', 'Restes : Chili au bœuf', 'Leftovers: Salmon with rice']) {
      const item = leftoverItem(name, 2, 'fridge')
      expect(estimateExpiry(item, 'fridge', '2026-12-20')).toBe('2026-12-27')
      expect(estimateExpiry(item, 'freezer', '2026-12-20')).toBe('2027-02-18')
    }
  })

  it('portions read as portions in both languages', () => {
    expect(formatQuantity({ quantity: 2, unit: 'portion' }, 'en')).toBe('2 portions')
    expect(formatQuantity({ quantity: 1, unit: 'portion' }, 'fr-CA')).toBe('1 portion')
  })

  it('lists the leftovers in the fridge, the ones going bad first first', () => {
    const items = [
      fakeItem({ id: 'a', name: 'Restes : Lasagne', category: 'leftovers', location: 'fridge', expiresOn: '2026-12-23' }),
      fakeItem({ id: 'b', name: 'Restes : Chili', category: 'leftovers', location: 'fridge', expiresOn: '2026-12-21' }),
      fakeItem({ id: 'c', name: 'Restes : Soupe', category: 'leftovers', location: 'freezer', expiresOn: '2027-02-01' }),
      fakeItem({ id: 'd', name: 'Milk', category: 'dairy', location: 'fridge', expiresOn: '2026-12-21' }),
    ]
    expect(leftoversToEat(items).map((i) => i.id)).toEqual(['b', 'a'])
  })
})

describe('leftovers: after I made it', () => {
  const recipe = fakeRecipe({
    title: 'Beef chili',
    servings: 6,
    ingredients: [{ name: 'Ground beef', quantity: '500 g', status: 'have', itemId: 'beef' }],
  })

  it('offers to keep the leftovers in portions, suggests what goes beyond the usual portions, and can undo', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'beef', name: 'Ground beef', quantity: 1, unit: 'kg', location: 'fridge' }] })
    fake.state.recipeAnswers = [[recipe]]
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Beef chili' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))

    const ask = await within(card).findByRole('region', { name: 'Any leftovers?' })
    // No usual portions set: nothing is suggested, and nothing is added without a tap.
    expect(within(ask).getByRole('radio', { name: 'None' })).toBeChecked()
    expect(within(ask).queryByRole('button', { name: /Add/ })).not.toBeInTheDocument()

    fireEvent.click(within(ask).getByRole('radio', { name: '2' }))
    fireEvent.click(within(ask).getByRole('button', { name: 'Add 2 portions of leftovers' }))

    expect(await within(card).findByText('Added to the fridge: Restes : Beef chili, 2 portions. Home will remind you to eat them.')).toBeInTheDocument()
    const added = fake.state.items.find((i) => i.category === 'leftovers')!
    // The name is in the household's language (French here); the leftovers keeping time.
    expect(added).toMatchObject({ name: 'Restes : Beef chili', quantity: 2, unit: 'portion', location: 'fridge', expiresOn: addDays(7) })

    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.some((i) => i.category === 'leftovers')).toBe(false))
    expect(within(card).getByRole('region', { name: 'Any leftovers?' })).toBeInTheDocument()
  })

  it('suggests the extra portions when the recipe makes more than the household eats', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'beef', name: 'Ground beef', quantity: 1, unit: 'kg', location: 'fridge' }] })
    fake.state.mine!.household.defaultServings = 2
    fake.state.recipeAnswers = [[recipe]]
    renderApp(fake.services, '/recipes')
    const card = await screen.findByRole('article', { name: 'Beef chili' })
    // The card opens at the usual 2 portions; cooking for 6 leaves 4.
    fireEvent.click(within(card).getByRole('button', { name: /more servings/i }))
    fireEvent.click(within(card).getByRole('button', { name: /more servings/i }))
    fireEvent.click(within(card).getByRole('button', { name: /more servings/i }))
    fireEvent.click(within(card).getByRole('button', { name: /more servings/i }))
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    const ask = await within(card).findByRole('region', { name: 'Any leftovers?' })
    expect(within(ask).getByRole('radio', { name: '4' })).toBeChecked()
    fireEvent.click(within(ask).getByRole('radio', { name: 'Freezer' }))
    fireEvent.click(within(ask).getByRole('button', { name: 'Add 4 portions of leftovers' }))
    expect(await within(card).findByText('Added to the freezer: Restes : Beef chili, 4 portions.')).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.category === 'leftovers')).toMatchObject({ quantity: 4, location: 'freezer' })
  })
})

describe('leftovers: Home', () => {
  const open = () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'chili', name: 'Restes : Chili', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge', expiresOn: addDays(1) },
        { id: 'soup', name: 'Restes : Soupe', category: 'leftovers', quantity: 1, unit: 'portion', location: 'fridge', expiresOn: addDays(2) },
        { id: 'frozen', name: 'Restes : Lasagne', category: 'leftovers', quantity: 3, unit: 'portion', location: 'freezer', expiresOn: addDays(50) },
      ],
    })
    renderApp(fake.services, '/')
    return fake
  }

  /** The list is folded: opens it and returns the region. */
  const unfold = async (name: string) => {
    const card = await screen.findByRole('region', { name })
    fireEvent.click(within(card).getByRole('button', { expanded: false }))
    return card
  }

  it('the “recipes and list” level sees the leftovers without buttons it can’t use', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, myRole: 'recipes', items: [{ id: 'chili', name: 'Restes : Chili', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge', expiresOn: addDays(1) }] })
    renderApp(fake.services, '/')
    const card = await unfold('Leftovers to eat')
    expect(within(card).getByRole('link', { name: /Restes : Chili/ })).toBeInTheDocument()
    expect(within(card).getAllByRole('button')).toHaveLength(1)
  })

  it('one leftover is just its name, without a count', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, items: [{ id: 'chili', name: 'Chili', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge', expiresOn: addDays(1) }] }).services, '/')
    const card = await screen.findByRole('region', { name: 'Leftovers to eat' })
    expect(within(card).getByRole('button', { expanded: false }).textContent).toBe('Leftovers to eatChili')
  })

  it('folded at first: the row says how many and which; opening is remembered on the phone', async () => {
    open()
    const card = await screen.findByRole('region', { name: 'Leftovers to eat' })
    const row = within(card).getByRole('button', { expanded: false })
    expect(row).toHaveTextContent('Leftovers to eat2: Restes : Chili, Restes : Soupe')
    expect(within(card).queryByRole('listitem')).not.toBeInTheDocument()
    fireEvent.click(row)
    expect(within(card).getAllByRole('listitem')).toHaveLength(2)
    expect(localStorage.getItem('leftovers:open:home')).toBe('1')
    cleanup()
    open()
    expect(within(await screen.findByRole('region', { name: 'Leftovers to eat' })).getAllByRole('listitem')).toHaveLength(2)
  })

  it('lists the leftovers in the fridge with their portions and date', async () => {
    open()
    const card = await unfold('Leftovers to eat')
    const rows = within(card).getAllByRole('listitem')
    expect(rows.map((r) => within(r).getByRole('link').textContent)).toEqual(['Restes : Chili2 portions · Expires tomorrow', 'Restes : Soupe1 portion · Expires in 2 days'])
  })

  it('Ate a portion takes one off; the last one counts as used up', async () => {
    const fake = open()
    const card = await unfold('Leftovers to eat')
    fireEvent.click(within(card).getByRole('button', { name: 'Ate a portion: Restes : Chili' }))
    expect(await within(card).findByText('Restes : Chili: 1 portion left.')).toBeInTheDocument()
    expect(fake.state.items.find((i) => i.id === 'chili')?.quantity).toBe(1)

    fireEvent.click(within(card).getByRole('button', { name: 'Ate a portion: Restes : Soupe' }))
    expect(await within(card).findByText('Restes : Soupe: all eaten.')).toBeInTheDocument()
    expect(fake.state.items.some((i) => i.id === 'soup')).toBe(false)
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 0 })
    // Undo brings back the one portion there was, not an empty leftover.
    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'soup')?.quantity).toBe(1))
  })

  it('Undo tapped twice on a slow connection adds one portion back, not two', async () => {
    const fake = open()
    const card = await unfold('Leftovers to eat')
    fireEvent.click(within(card).getByRole('button', { name: 'Ate a portion: Restes : Chili' }))
    await within(card).findByText('Restes : Chili: 1 portion left.')
    const update = fake.services.inventory.update
    let answer = () => {}
    const slow = new Promise<void>((r) => (answer = r))
    // Saved at once and seen on the live feed; only the answer is slow.
    fake.services.inventory.update = async (...args) => {
      const saved = await update(...args)
      act(() => fake.remoteChange({ type: 'upsert', item: saved }))
      await slow
      return saved
    }
    const undo = within(card).getByRole('button', { name: 'Undo' })
    await act(async () => void fireEvent.click(undo))
    await act(async () => void fireEvent.click(undo))
    await act(async () => answer())
    await waitFor(() => expect(within(card).queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument())
    expect(fake.state.items.find((i) => i.id === 'chili')?.quantity).toBe(2)
  })

  it('leftovers not counted in portions can only be all eaten; Undo puts back either way', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'broth', name: 'Broth', category: 'leftovers', quantity: 1.5, unit: 'L', location: 'fridge' },
        { id: 'stew', name: 'Stew', category: 'leftovers', quantity: 3, unit: 'portion', location: 'fridge' },
        { id: 'pie', name: 'Pie', category: 'leftovers', quantity: null, unit: null, location: 'fridge' },
      ],
    })
    renderApp(fake.services, '/')
    const card = await unfold('Leftovers to eat')
    expect(within(card).queryByRole('button', { name: 'Ate a portion: Broth' })).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'All eaten: Pie' })).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'All eaten: Broth' }))
    await within(card).findByText('Broth: all eaten.')
    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'broth')?.quantity).toBe(1.5))
    expect(fake.state.outcomes.used).toBe(0)

    fireEvent.click(await within(card).findByRole('button', { name: 'Ate a portion: Stew' }))
    await within(card).findByText('Stew: 2 portions left.')
    fireEvent.click(within(card).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items.find((i) => i.id === 'stew')?.quantity).toBe(3))
  })

  it('Undo of Freeze puts opened leftovers back as they were', async () => {
    const was = { location: 'fridge' as const, openedOn: addDays(-5), expiresOn: addDays(1), expiryEstimated: true }
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'stew', name: 'Stew', category: 'leftovers', quantity: 3, unit: 'portion', ...was }] })
    renderApp(fake.services, '/')
    const card = await unfold('Leftovers to eat')
    fireEvent.click(within(card).getByRole('button', { name: 'Freeze: Stew' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ location: 'freezer', daysLeft: 1 }))
    fireEvent.click(await within(card).findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.items[0]).toMatchObject({ ...was, daysLeft: null }))
  })

  it('Freeze moves them to the freezer, off the card, with a new date', async () => {
    const fake = open()
    const card = await unfold('Leftovers to eat')
    fireEvent.click(within(card).getByRole('button', { name: 'Freeze: Restes : Chili' }))
    expect(await within(card).findByText('Restes : Chili moved to the freezer: they keep about 2 months.')).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem')).toHaveLength(1)
    expect(fake.state.items.find((i) => i.id === 'chili')?.location).toBe('freezer')
  })

  it('in French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open()
    const card = await unfold('Restes à manger')
    expect(within(card).getByRole('button', { name: 'Portion mangée\u00a0: Restes : Chili' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Congeler\u00a0: Restes : Soupe' })).toBeInTheDocument()
  })
})

describe('leftovers: added by hand', () => {
  it('These are leftovers fills the category, portions and fridge; they keep a week whatever the dish', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    renderApp(fake.services, '/inventory/new?in=pantry')
    fireEvent.click(await screen.findByRole('button', { name: 'These are leftovers' }))
    await waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus())
    expect(screen.getByLabelText('Category')).toHaveValue('leftovers')
    expect(screen.getByLabelText('Unit')).toHaveValue('portion')
    expect(screen.queryByRole('button', { name: 'These are leftovers' })).not.toBeInTheDocument()
    // Typing a meat dish doesn't change the category back.
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Pulled pork' } })
    expect(screen.getByLabelText('Category')).toHaveValue('leftovers')
    expect(screen.getByText(/Keeps about 7 days in the fridge/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to inventory' }))
    await waitFor(() => expect(fake.state.items).toHaveLength(1))
    expect(fake.state.items[0]).toMatchObject({ name: 'Pulled pork', category: 'leftovers', quantity: 3, unit: 'portion', location: 'fridge', expiresOn: addDays(7) })
  })
})


describe('leftovers: a recipe made from them (owner report 2026-12-31)', () => {
  const have = (itemId: string, quantity: string) => ({ name: itemId, quantity, status: 'have' as const, itemId })

  it('reads the portions an ingredient line asks for', () => {
    expect(portionsAsked('2 portion')).toBe(2)
    expect(portionsAsked('1 ½ portions')).toBe(1.5)
    expect(portionsAsked('2 servings')).toBe(2)
    expect(portionsAsked('3')).toBe(3)
    expect(portionsAsked('1 cup')).toBeNull()
    expect(portionsAsked('2-3 portions')).toBeNull()
    expect(portionsAsked(null)).toBeNull()
  })

  it('makes no more servings than its leftovers allow', () => {
    const items = [
      fakeItem({ id: 'rice', category: 'leftovers', quantity: 2, unit: 'portion', location: 'fridge' }),
      fakeItem({ id: 'chili', category: 'leftovers', quantity: 3, unit: 'portion', location: 'fridge' }),
      fakeItem({ id: 'milk', category: 'dairy', quantity: 1, unit: 'L', location: 'fridge' }),
    ]
    const at2 = (...ingredients: ReturnType<typeof have>[]) => fakeRecipe({ servings: 2, ingredients })
    expect(leftoverServings(at2(have('rice', '2 portion')), items)).toBe(2)
    expect(leftoverServings(at2(have('rice', '1 portion')), items)).toBe(4)
    // The leftover that runs out first decides.
    expect(leftoverServings(at2(have('rice', '2 portion'), have('chili', '1 portion')), items)).toBe(2)
    // Asked for more than there is: still at least 1 serving.
    expect(leftoverServings(at2(have('rice', '8 portion')), items)).toBe(1)
    // Food that can be bought, a leftover in another unit, or none: no limit.
    expect(leftoverServings(at2(have('milk', '1 cup')), items)).toBeNull()
    expect(leftoverServings(at2(have('rice', '1 cup')), items)).toBeNull()
    expect(leftoverServings(fakeRecipe({ servings: 2 }), items)).toBeNull()
  })

  const rice = fakeRecipe({
    title: 'Fried rice, reinvented',
    servings: 2,
    ingredients: [have('rice', '2 portion'), { name: 'Red onion', quantity: '¼ pcs', status: 'have', itemId: 'onion' }],
  })
  const open = (portions: number) => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'rice', name: 'Restes : Riz frit', category: 'leftovers', quantity: portions, unit: 'portion', location: 'fridge', expiresOn: addDays(2) },
        { id: 'onion', name: 'Red onion', quantity: 1, unit: 'pcs', location: 'fridge' },
      ],
    })
    fake.state.mine!.household.defaultServings = 4
    fake.state.recipeAnswers = [[rice]]
    renderApp(fake.services, '/recipes')
  }

  it('opens at the servings the leftovers make, not the usual 4, and asks for no more', async () => {
    open(2)
    const card = await screen.findByRole('article', { name: 'Fried rice, reinvented' })
    const servings = within(card).getByRole('group', { name: 'Servings' })
    expect(within(servings).getByText('2 servings')).toBeInTheDocument()
    expect(within(card).getByText('rice (2 portion)')).toBeInTheDocument()
    expect(within(card).getByText('Red onion (¼ pcs)')).toBeInTheDocument()
    expect(within(servings).getByRole('button', { name: 'More servings' })).toBeDisabled()
    expect(within(card).getByText('Your leftovers are enough for 2 servings.')).toBeInTheDocument()
    // Fewer still works, and the leftover follows.
    fireEvent.click(within(servings).getByRole('button', { name: 'Fewer servings' }))
    expect(within(card).getByText('rice (1 portion)')).toBeInTheDocument()
    expect(within(servings).getByRole('button', { name: 'More servings' })).toBeEnabled()
  })

  it('with 3 portions kept, opens at 3; with plenty, at the usual 4', async () => {
    open(3)
    let card = await screen.findByRole('article', { name: 'Fried rice, reinvented' })
    expect(within(card).getByText('3 servings')).toBeInTheDocument()
    expect(within(card).getByText('rice (3 portion)')).toBeInTheDocument()
    cleanup()
    open(10)
    card = await screen.findByRole('article', { name: 'Fried rice, reinvented' })
    expect(within(card).getByText('4 servings')).toBeInTheDocument()
    expect(within(card).getByText('rice (4 portion)')).toBeInTheDocument()
    expect(within(card).queryByText(/Your leftovers are enough/)).not.toBeInTheDocument()
  })
})
