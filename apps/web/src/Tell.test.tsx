// Tell the app (owner request 2026-12-20): one line on Home for food eaten, thrown out or
// bought, and a recipe like a dish eaten out, found and saved when asked.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { dishMatches } from './lib/recipes'
import { todayIso } from './lib/inventory'
import { planText } from './lib/proposals'
import { expiryForChange, expiryForNew } from './lib/shelfLife'
import { ServiceError, type InventoryItem } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe, proposedChange } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

const send = async (text: string) => {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}

describe('tell the app from Home', () => {
  it('food added without a place goes to the fridge, as the review says', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiChanges = [proposedChange({ action: 'add', name: 'Tofu', location: null })]
    renderApp(fake.services)
    await send('I bought tofu')
    expect(await screen.findByText(/Tofu.*Fridge/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.items.map((i) => [i.name, i.location])).toEqual([['Tofu', 'fridge']]))
  })

  it('sends the sentence, which is read at once; eaten and thrown out are counted for the month', async () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'soup', name: 'Soup', category: 'leftovers' },
        { id: 'yog', name: 'Yogurt', category: 'dairy' },
      ],
    })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', itemId: 'soup', name: 'soup', removedAs: 'used' }),
      proposedChange({ action: 'remove', itemId: 'yog', name: 'yogurt', removedAs: 'thrown' }),
    ]
    renderApp(fake.services)
    // Nothing to send while the box is empty.
    expect(await screen.findByRole('button', { name: 'Send' })).toBeDisabled()
    await send('We ate the soup and threw out the yogurt, it was expired')

    expect(await screen.findByRole('heading', { level: 1, name: 'Tell the app' })).toBeInTheDocument()
    expect(fake.state.aiTextCalls).toEqual(['We ate the soup and threw out the yogurt, it was expired'])
    expect(await screen.findByText('Soup: eaten or used up')).toBeInTheDocument()
    expect(screen.getByText('Yogurt: thrown out')).toBeInTheDocument()
    const why = screen.getByRole('group', { name: 'What happened to Yogurt?' })
    expect(within(why).getByRole('button', { name: 'Thrown out' })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 changes' }))
    await waitFor(() => expect(fake.state.items).toEqual([]))
    expect(fake.state.outcomes).toEqual({ used: 1, thrown: 1 })
    expect(await screen.findByRole('heading', { level: 1, name: 'Inventory' })).toBeInTheDocument()
  })

  it('each change says where the food is: the same food can be in two places (owner request 2026-12-23)', async () => {
    const items = [
      { id: 'f', name: 'Chicken', quantity: 2, unit: 'lb', location: 'fridge' as const },
      { id: 'z', name: 'Chicken', quantity: 4, unit: 'lb', location: 'freezer' as const },
      { id: 'r', name: 'Rice', quantity: 1, unit: 'kg', location: 'pantry' as const },
    ]
    const fake = createFakeServices({ signedIn: true, household: true, items })
    fake.state.aiChanges = [
      proposedChange({ action: 'update', itemId: 'z', name: 'chicken', quantity: 1, unit: 'lb' }),
      proposedChange({ action: 'move', itemId: 'f', name: 'chicken', location: 'freezer' }),
      proposedChange({ action: 'add', itemId: 'r', name: 'rice', quantity: 2, unit: 'kg' }),
      proposedChange({ action: 'add', itemId: null, name: 'Milk', quantity: 2, unit: 'L', location: 'fridge' }),
    ]
    renderApp(fake.services)
    await send('1 lb left of the frozen chicken, the other goes to the freezer, bought rice and milk')
    expect(await screen.findByRole('checkbox', { name: 'Chicken: 1 lb left' })).toHaveAccessibleDescription('Freezer')
    expect(screen.getByRole('checkbox', { name: 'Move Chicken → Freezer' })).toHaveAccessibleDescription('Now: Fridge')
    expect(screen.getByRole('checkbox', { name: 'Add 2 kg to Rice' })).toHaveAccessibleDescription('Pantry')
    // New food: its place is in the sentence already.
    expect(screen.getByRole('checkbox', { name: 'Add Milk 2 L → Fridge' })).toHaveAccessibleDescription('')
  })

  it('the reason can be changed, or cleared so it is not counted', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'm', name: 'Milk' }, { id: 'b', name: 'Bread' }] })
    fake.state.aiChanges = [
      proposedChange({ action: 'remove', itemId: 'm', name: 'milk', removedAs: 'used' }),
      proposedChange({ action: 'remove', itemId: 'b', name: 'bread', removedAs: 'used' }),
    ]
    renderApp(fake.services)
    await send('no more milk or bread')
    const milk = await screen.findByRole('group', { name: 'What happened to Milk?' })
    fireEvent.click(within(milk).getByRole('button', { name: 'Thrown out' }))
    expect(screen.getByText('Milk: thrown out')).toBeInTheDocument()
    const bread = screen.getByRole('group', { name: 'What happened to Bread?' })
    fireEvent.click(within(bread).getByRole('button', { name: 'Eaten or used' }))
    expect(screen.getByText('Remove Bread (finished)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 2 changes' }))
    await waitFor(() => expect(fake.state.items).toEqual([]))
    expect(fake.state.outcomes).toEqual({ used: 0, thrown: 1 })
  })

  it('a dish eaten out: finds recipes like it and saves the first one when asked', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiRecipeWish = { dish: 'butter chicken', save: true }
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Butter chicken' }), fakeRecipe({ title: 'Chicken tikka' })])
    renderApp(fake.services)
    await send('We ate butter chicken at a restaurant, find a similar recipe and save it')

    expect(await screen.findByRole('heading', { name: 'A recipe like “butter chicken”' })).toBeInTheDocument()
    expect(await screen.findByText(/“Butter chicken” is saved in your recipes\./)).toBeInTheDocument()
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'chat', text: expect.stringContaining('butter chicken') })
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([['Butter chicken', false]])
    expect(screen.getByRole('link', { name: 'See saved recipes' })).toHaveAttribute('href', '/recipes/saved')
    // The other ideas are folded under the closest one.
    expect(screen.getByText('1 other idea')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Chicken tikka', hidden: true })).toBeInTheDocument()
    // Nothing for the inventory: no empty "no change" message.
    expect(screen.queryByText('No inventory change found in that sentence.')).not.toBeInTheDocument()
  })

  it('a recipe not asked to be saved is only shown; the inventory changes stay on the page after Confirm', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' }] })
    fake.state.aiRecipeWish = { dish: 'pâté chinois', save: false }
    fake.state.aiChanges = [proposedChange({ action: 'add', itemId: 'milk', name: 'milk', quantity: 2, unit: 'L' })]
    fake.state.recipeAnswers.push([fakeRecipe({ title: 'Pâté chinois' })])
    renderApp(fake.services)
    await send('We had pâté chinois at friends, find a recipe like it. We also bought 2 L of milk')
    expect(await screen.findByRole('heading', { name: 'Pâté chinois' })).toBeInTheDocument()
    expect(fake.state.savedRecipes).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByText('Inventory updated.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.quantity)).toEqual([3])
    expect(screen.getByRole('heading', { name: 'Pâté chinois' })).toBeInTheDocument()
  })

  it('opened food: the day is saved with a sooner date; one of three cans is opened, two stay closed (2026-12-23)', async () => {
    const day = (n: number) => { const d = new Date(); return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)) }
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'cream', name: 'Sour cream', category: 'dairy', location: 'fridge', quantity: 1, unit: 'tub', expiresOn: day(30), expiryEstimated: true },
        { id: 'milk', name: 'Milk', category: 'dairy', location: 'fridge', quantity: 2, unit: 'L', expiresOn: day(2), expiryEstimated: false },
        { id: 'broth', name: 'Chicken broth', category: 'canned', location: 'pantry', quantity: 3, unit: 'cans', expiresOn: day(500), expiryEstimated: true },
      ],
    })
    fake.state.aiChanges = [
      proposedChange({ action: 'update', itemId: 'cream', name: 'sour cream', openedDaysAgo: 0 }),
      proposedChange({ action: 'update', itemId: 'milk', name: 'milk', quantity: 1, unit: 'L', openedDaysAgo: 1 }),
      proposedChange({ action: 'update', itemId: 'broth', name: 'broth', openedDaysAgo: 0 }),
    ]
    renderApp(fake.services)
    await send('I opened the sour cream and a can of broth, and the milk yesterday, 1 L left')
    expect((await screen.findByText('Opened today · 2 others stay closed')).parentElement).toHaveTextContent('Chicken broth')
    expect(screen.getByText('Opened today').parentElement).toHaveTextContent('Sour cream')
    expect(screen.getByText(/^Opened on \w+ \d+$/).parentElement).toHaveTextContent('Milk: 1 L left')
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 3 changes' }))
    await waitFor(() => expect(fake.state.items).toHaveLength(4))
    const item = (id: string) => fake.state.items.find((i) => i.id === id)!
    expect(item('cream')).toMatchObject({ quantity: 1, openedOn: day(0), expiryEstimated: true })
    expect(item('cream').expiresOn).toBe(day(14))
    // The owner's own date stays.
    expect(item('milk')).toMatchObject({ quantity: 1, openedOn: day(-1), expiresOn: day(2), expiryEstimated: false })
    expect(item('broth')).toMatchObject({ quantity: 2, expiresOn: day(500) })
    expect(item('broth').openedOn ?? null).toBeNull()
    expect(fake.state.items.find((i) => i.name === 'Chicken broth' && i.id !== 'broth')).toMatchObject({ quantity: 1, unit: 'cans', openedOn: day(0) })
  })

  it('opening one of several packages never gives it a later date than the others (2026-12-23)', () => {
    const today = new Date(2026, 11, 23)
    const tubs = fakeItem({ id: 'y', name: 'Yogurt', canonicalName: 'yogurt', category: 'dairy', quantity: 3, unit: 'tubs', expiresOn: '2026-12-24', expiryEstimated: false })
    const change = { ...proposedChange({ action: 'update', itemId: 'y', name: 'yogurt', openedDaysAgo: 0 }), key: 'c0', include: true }
    const { ops } = planText([change], [tubs], today)
    expect(ops).toMatchObject([
      { kind: 'update', patch: { quantity: 2 } },
      { kind: 'add', item: { quantity: 1, openedOn: '2026-12-23', expiresOn: '2026-12-24', expiryEstimated: false } },
    ])
    // Far from their date, the opened one is estimated on its own, sooner.
    const [, far] = planText([change], [{ ...tubs, expiresOn: '2027-06-01' }], today).ops
    expect(far.kind === 'add' && expiryForNew(far.item, today).expiresOn! < '2027-06-01').toBe(true)
    expect(far.kind === 'add' && far.item.expiresOn).toBeUndefined()
    // Slices of ham are one food, not eight packages.
    expect(planText([change], [{ ...tubs, name: 'Ham', quantity: 8, unit: 'slices' }], today).ops).toEqual([{ kind: 'update', source: 'c0', id: 'y', patch: { openedOn: '2026-12-23' } }])
    // New food that takes the old one's place, opened: the day is kept. Added to food already there: only the amount.
    const bought = { ...proposedChange({ action: 'add', itemId: 'y', name: 'yogurt', quantity: 1, unit: 'tubs', openedDaysAgo: 0 }), key: 'c0', include: true }
    expect(planText([{ ...bought, replaces: 'y' }], [tubs], today).ops).toMatchObject([{ patch: { quantity: 1, openedOn: '2026-12-23', expiryEstimated: true } }])
    expect(planText([bought], [tubs], today).ops).toEqual([{ kind: 'update', source: 'c0', id: 'y', patch: { quantity: 4, unit: 'tubs' }, base: 3 }])
  })

  it('the opened one counts from the day its package was added: a correction dates it like a single package (2026-12-23)', () => {
    const today = new Date(2026, 11, 23)
    // Added long enough ago that the closed tubs' own date comes first, and lately.
    const tubs = fakeItem({ id: 'y', name: 'Yogurt', canonicalName: 'yogurt', category: 'dairy', location: 'fridge', quantity: 3, unit: 'tubs' })
    for (const added of ['2026-12-05', '2026-12-20']) {
      // A local noon: the same day in every time zone.
      const from = { ...tubs, addedAt: new Date(`${added}T12:00:00`).toISOString(), ...expiryForNew({ ...tubs, expiresOn: undefined }, new Date(`${added}T12:00:00`)) }
      const change = { ...proposedChange({ action: 'update', itemId: 'y', name: 'yogurt', openedDaysAgo: 0 }), key: 'c0', include: true }
      const add = planText([change], [from], today).ops[1]
      if (add.kind !== 'add') throw new Error('expected an add')
      const opened = fakeItem({ ...add.item, id: 'o', ...expiryForNew(add.item, today) })
      expect(opened.expiresOn! <= from.expiresOn!, added).toBe(true)
      expect(expiryForChange(opened, { openedOn: null }, today).expiresOn, added).toBe(from.expiresOn)
      const single = { ...from, ...expiryForChange(from, { openedOn: '2026-12-23' }, today), openedOn: '2026-12-23' }
      for (const patch of [{ openedOn: '2026-12-22' }, { name: 'Milk', canonicalName: 'milk' }])
        expect(expiryForChange(opened, patch, today).expiresOn, `${added} ${JSON.stringify(patch)}`).toBe(expiryForChange(single, patch, today).expiresOn)
    }
  })

  it('packages with a typed date: “Not opened” never goes past it (2026-12-23)', () => {
    const today = new Date(2026, 11, 23)
    const change = { ...proposedChange({ action: 'update', itemId: 'y', openedDaysAgo: 0 }), key: 'c0', include: true }
    for (const [name, added, typed] of [['Cottage cheese', '23', '2026-12-28'], ['Milk', '23', '2026-12-27'], ['Ricotta', '23', '2026-12-31'], ['Cheddar', '20', '2027-01-20']]) {
      const from = fakeItem({ id: 'y', name, category: 'dairy', location: 'fridge', quantity: 3, unit: 'tubs', addedAt: `2026-12-${added}T17:00:00Z`, expiresOn: typed, expiryEstimated: false })
      const add = planText([change], [from], today).ops[1]
      if (add.kind !== 'add') throw new Error('expected an add')
      const opened = fakeItem({ ...add.item, id: 'o', ...expiryForNew(add.item, today) })
      expect(opened.expiresOn! <= typed, name).toBe(true)
      expect((expiryForChange(opened, { openedOn: null }, today).expiresOn ?? opened.expiresOn)! <= typed, name).toBe(true)
    }
  })

  it('an opened jar saved in two tries is not “bought”: its line stays on the shopping list', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 's', name: 'Salsa', canonicalName: 'salsa', category: 'condiments', location: 'pantry', quantity: 3, unit: 'jars' }] })
    fake.state.shoppingItems = [{ id: 'l', name: 'Salsa', quantity: null, recipeTitle: null, checked: false, createdAt: '2026-12-18T00:00:00Z' }]
    fake.state.aiChanges = [proposedChange({ action: 'update', itemId: 's', name: 'salsa', openedDaysAgo: 0 })]
    const add = fake.services.inventory.add
    vi.spyOn(fake.services.inventory, 'add').mockRejectedValueOnce(new ServiceError('network')).mockImplementation(add)
    renderApp(fake.services)
    await send('I opened the salsa')
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm 1 change' }))
    await waitFor(() => expect(fake.state.items.map((i) => i.quantity).sort()).toEqual([1, 2]))
    expect(await screen.findByRole('heading', { name: 'Inventory' })).toBeInTheDocument()
    expect(fake.state.shoppingItems[0].checked).toBe(false)
  })

  it('is not on Home for a member who can only see recipes', async () => {
    renderApp(createFakeServices({ signedIn: true, household: true, myRole: 'recipes' }).services)
    expect(await screen.findByRole('heading', { name: /^Welcome/ })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Tell the app what you ate, threw out or bought' })).not.toBeInTheDocument()
  })

  it('says when the day’s recipe requests are used up', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.aiRecipeWish = { dish: 'poutine', save: true }
    fake.state.recipeAnswers.push(new ServiceError('household_limit'))
    renderApp(fake.services)
    await send('poutine at the restaurant, save a recipe like it')
    expect(await screen.findByRole('alert')).toHaveTextContent(/recipe/i)
    expect(fake.state.savedRecipes).toEqual([])
  })
})

describe('tell the app in French', () => {
  it('names the reason with Québec typography', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'y', name: 'Yogourt' }] })
    fake.state.aiChanges = [proposedChange({ action: 'remove', itemId: 'y', name: 'yogourt', removedAs: 'thrown' })]
    renderApp(fake.services)
    fireEvent.change(await screen.findByRole('textbox', { name: 'Dites à l’app ce que vous avez mangé, jeté ou acheté' }), {
      target: { value: 'On a jeté le yogourt' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    expect(await screen.findByText('Yogourt : jeté')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /^Qu’est-il arrivé à «\sYogourt\s»\s\?$/ })).toBeInTheDocument()
    await waitFor(() => expect(fake.state.aiTextCalls).toEqual(['On a jeté le yogourt']))
  })
})

// A dish cooked at home (owner request 2026-12-21): the recipes that could be it, the closest
// one picked, and what is left of each ingredient fixed before the inventory changes.
describe('tell the app: a dish cooked at home', () => {
  const soupItems: Partial<InventoryItem>[] = [
    { id: 'pizza', name: 'Frozen cheese pizza', category: 'frozen', location: 'freezer', quantity: 1, unit: 'pcs' },
    { id: 'car', name: 'Carrots', category: 'produce', quantity: 6, unit: 'pcs' },
    { id: 'oni', name: 'Onions', category: 'produce', quantity: 3, unit: 'pcs' },
    { id: 'bro', name: 'Chicken broth', category: 'canned', quantity: 1, unit: 'L' },
    { id: 'gar', name: 'Garlic', category: 'produce', quantity: 1, unit: 'head' },
  ]
  const soup = (title: string, carrots = '4') =>
    fakeRecipe({
      title,
      servings: 4,
      ingredients: [
        { name: 'Carrots', quantity: carrots, status: 'have', itemId: 'car' },
        { name: 'Onion', quantity: '1', status: 'have', itemId: 'oni' },
        { name: 'Chicken broth', quantity: '1 L', status: 'have', itemId: 'bro' },
        { name: 'Salt', quantity: null, status: 'staple', itemId: null },
      ],
    })
  const row = (name: string) => screen.getByText(name, { selector: 'span.block' }).closest('li') as HTMLElement

  it('finds recipes for the dish, the closest is picked and its ingredients come off with the sentence’s changes', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: soupItems })
    fake.state.aiChanges = [proposedChange({ action: 'remove', itemId: 'pizza', name: 'frozen cheese pizza', removedAs: 'used' })]
    fake.state.aiCooked = ['carrot soup']
    fake.state.recipeAnswers = [[soup('Carrot soup'), soup('Carrot and ginger soup', '6')]]
    renderApp(fake.services)
    await send('We made a carrot soup for supper with a frozen cheese pizza')

    expect(await screen.findByRole('heading', { level: 2, name: 'What you cooked' })).toBeInTheDocument()
    const dish = screen.getByRole('region', { name: 'You cooked: carrot soup' })
    // No saved recipe for it: recipes are looked for at once, for this dish.
    const closest = await within(dish).findByRole('radio', { name: /^Carrot soup/ })
    expect(fake.state.recipeCalls.at(-1)).toMatchObject({ mode: 'chat', text: expect.stringContaining('carrot soup') })
    expect(within(dish).getByRole('radio', { name: /^Carrot and ginger soup/ })).toBeInTheDocument()

    // The pizza is in the sentence's changes, saved on its own.
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 change' }))
    expect(await screen.findByText('Inventory updated.', { exact: false })).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.id)).not.toContain('pizza')

    fireEvent.click(closest)
    expect(within(dish).getByRole('textbox', { name: /Portions made/ })).toHaveValue('4')
    expect(within(row('Carrots')).getByRole('textbox', { name: 'Left (pcs)' })).toHaveValue('2')
    expect(within(row('Onions')).getByRole('textbox', { name: 'Left (pcs)' })).toHaveValue('2')
    expect(within(row('Chicken broth')).getByRole('textbox', { name: 'Left (L)' })).toHaveValue('0')
    // Food the recipe didn't list can be added: the garlic went in too.
    fireEvent.change(within(dish).getByRole('searchbox', { name: 'Also used something else?' }), { target: { value: 'gar' } })
    fireEvent.click(within(dish).getByRole('button', { name: 'Add Garlic' }))
    expect(within(row('Garlic')).getByText('Fridge · Had 1 head')).toBeInTheDocument()
    fireEvent.click(within(dish).getByRole('button', { name: 'All used: Garlic' }))

    fireEvent.click(within(dish).getByRole('button', { name: 'Update the inventory' }))
    expect(await within(dish).findByText('Inventory updated: 4 items.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => [i.id, i.quantity])).toEqual([['car', 2], ['oni', 2]])
    // A recipe that was not saved can be kept for next time.
    fireEvent.click(within(dish).getByRole('button', { name: 'Save this recipe' }))
    await waitFor(() => expect(fake.state.savedRecipes.map((s) => s.recipe.title)).toEqual(['Carrot soup']))
  })

  it('more portions take more off; an item the sentence already took care of is left out', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: soupItems })
    // The AI also took the onions off: the cooked dish must not take them off twice.
    fake.state.aiChanges = [proposedChange({ action: 'remove', itemId: 'oni', name: 'onions', removedAs: 'used' })]
    fake.state.aiCooked = ['carrot soup']
    fake.state.recipeAnswers = [[soup('Carrot soup')]]
    renderApp(fake.services)
    await send('We made a carrot soup with the onions')
    const dish = await screen.findByRole('region', { name: 'You cooked: carrot soup' })
    fireEvent.click(await within(dish).findByRole('radio', { name: /^Carrot soup/ }))
    expect(screen.queryByText('Onions', { selector: 'span.block' })).not.toBeInTheDocument()

    const portions = within(dish).getByRole('textbox', { name: /Portions made/ })
    fireEvent.change(portions, { target: { value: '6' } })
    expect(within(row('Carrots')).getByRole('textbox', { name: 'Left (pcs)' })).toHaveValue('0')
    fireEvent.change(portions, { target: { value: '0' } })
    expect(within(dish).getByText(/^From 1 to/)).toBeInTheDocument()
    fireEvent.change(portions, { target: { value: '2' } })
    expect(within(row('Carrots')).getByRole('textbox', { name: 'Left (pcs)' })).toHaveValue('4')
  })

  it('a saved recipe for the dish comes first and nothing is asked of the AI; skipping takes nothing off (French)', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    const fake = createFakeServices({ signedIn: true, household: true, items: soupItems })
    fake.state.savedRecipes = [
      { id: 's1', recipe: soup('Potage de carottes et gingembre'), starred: false, createdAt: '2026-12-01T00:00:00Z' },
      { id: 's2', recipe: soup('Gâteau aux carottes'), starred: false, createdAt: '2026-12-01T00:00:00Z' },
    ]
    fake.state.aiChanges = []
    fake.state.aiCooked = ['potage aux carottes']
    renderApp(fake.services)
    fireEvent.change(await screen.findByRole('textbox', { name: /Dites à l’app/ }), { target: { value: 'On a fait un potage aux carottes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))

    const dish = await screen.findByRole('region', { name: 'Vous avez cuisiné\u00a0: potage aux carottes' })
    expect(within(dish).getByRole('radio', { name: /^Potage de carottes et gingembre/ })).toBeInTheDocument()
    expect(within(dish).getByText('Recette enregistrée')).toBeInTheDocument()
    expect(within(dish).queryByRole('radio', { name: /Gâteau/ })).not.toBeInTheDocument()
    expect(within(dish).getByRole('button', { name: 'Trouver d’autres recettes' })).toBeInTheDocument()
    expect(fake.state.recipeCalls).toEqual([])
    // Nothing else in the sentence: no list of changes, no Confirm button.
    expect(screen.queryByRole('button', { name: /Confirmer/ })).not.toBeInTheDocument()

    fireEvent.click(within(dish).getByRole('button', { name: 'Passer\u00a0: ne rien retirer' }))
    expect(within(dish).getByRole('status')).toHaveTextContent('Rien à changer dans l’inventaire.')
    expect(fake.state.items).toHaveLength(soupItems.length)
  })
})

describe('dishMatches', () => {
  it('matches a dish to recipe titles, plural and accents aside', () => {
    expect(dishMatches('Potage de carottes et gingembre', 'potage aux carottes')).toBe(true)
    expect(dishMatches('Cream of carrot soup', 'carrot soup')).toBe(true)
    expect(dishMatches('Roasted tomatoes', 'roasted tomato')).toBe(true)
    expect(dishMatches('Pâtes au pesto', 'pates pesto')).toBe(true)
    expect(dishMatches('Carrot cake', 'carrot soup')).toBe(false)
    expect(dishMatches('Potage aux carottes', 'soupe')).toBe(false)
    expect(dishMatches('Anything', 'the')).toBe(false)
  })
})
