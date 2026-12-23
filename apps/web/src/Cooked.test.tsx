import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { cookedOperations, leftAfter, parseRecipeAmount, planCooked } from './lib/cooked'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

describe('cooked: amounts', () => {
  it('reads recipe amounts in English and French, with fractions and kitchen measures', () => {
    expect(parseRecipeAmount('500 g')).toEqual({ quantity: 500, unit: 'g' })
    expect(parseRecipeAmount('200g')).toEqual({ quantity: 200, unit: 'g' })
    expect(parseRecipeAmount('1,5 kg')).toEqual({ quantity: 1.5, unit: 'kg' })
    expect(parseRecipeAmount('1 1/2 cups')).toEqual({ quantity: 375, unit: 'ml' })
    expect(parseRecipeAmount('½ tasse')).toEqual({ quantity: 125, unit: 'ml' })
    expect(parseRecipeAmount('2 c. à soupe')).toEqual({ quantity: 30, unit: 'ml' })
    expect(parseRecipeAmount('1 tsp')).toEqual({ quantity: 5, unit: 'ml' })
    expect(parseRecipeAmount('2')).toEqual({ quantity: 2, unit: null })
    expect(parseRecipeAmount('2-3 carrots')).toEqual({ quantity: 2, unit: 'carrots' })
    expect(parseRecipeAmount('3 gousses')).toEqual({ quantity: 3, unit: 'gousses' })
    expect(parseRecipeAmount('to taste')).toBeNull()
    expect(parseRecipeAmount(null)).toBeNull()
  })

  it('takes the amount off in the stored unit, never below 0, and only when the units compare', () => {
    const item = (quantity: number | null, unit: string | null, name = 'Food') => ({ quantity, unit, name, canonicalName: null })
    expect(leftAfter(item(1, 'kg'), { quantity: 500, unit: 'g' })).toBe(0.5)
    expect(leftAfter(item(1, 'L'), { quantity: 375, unit: 'ml' })).toBe(0.625)
    expect(leftAfter(item(6, null, 'Eggs'), { quantity: 2, unit: 'eggs' })).toBe(4)
    expect(leftAfter(item(6, 'pcs', 'Œufs'), { quantity: 2, unit: 'œufs' })).toBe(4)
    expect(leftAfter(item(3, 'cans', 'Tomatoes'), { quantity: 1, unit: 'can' })).toBe(2)
    expect(leftAfter(item(2, 'pcs'), { quantity: 5, unit: null })).toBe(0)
    // A head of garlic and 3 cloves, a kilo of rice and cups: the user says what is left.
    expect(leftAfter(item(1, 'head', 'Garlic'), { quantity: 3, unit: 'cloves' })).toBeNull()
    expect(leftAfter(item(2, 'kg', 'Rice'), { quantity: 375, unit: 'ml' })).toBeNull()
    expect(leftAfter(item(null, null), { quantity: 1, unit: null })).toBeNull()
  })

  it('cloves, slices and stalks are not taken off as whole ones: the user says what is left', () => {
    const left = (name: string, quantity: string, item: Parameters<typeof fakeItem>[0]) =>
      planCooked(fakeRecipe({ ingredients: [{ name, quantity, status: 'have', itemId: 'i' }] }), [fakeItem({ id: 'i', unit: null, ...item })])[0].left
    const garlic = { name: 'Garlic', quantity: 1 }
    expect(left('Garlic', '2 garlic cloves', garlic)).toBeNull()
    expect(left('Garlic', '2 whole garlic cloves', garlic)).toBeNull()
    expect(left('Garlic cloves', '2', { ...garlic, unit: 'pcs' })).toBeNull()
    expect(left('Gousses d’ail', '2', { name: 'Ail', quantity: 1 })).toBeNull()
    expect(left('Bread', '2 bread slices', { name: 'Bread', quantity: 1 })).toBeNull()
    // Counted in cloves or slices at home: they compare.
    expect(left('Garlic', '2 garlic cloves', { name: 'Garlic', quantity: 6, unit: 'cloves' })).toBe(4)
    expect(left('Cheese slices', '2', { name: 'Cheese slices', quantity: 10 })).toBe(8)
    // Whole ones still count.
    expect(left('Garlic', '1 garlic', { name: 'Garlic', quantity: 3 })).toBe(2)
    expect(left('Pain tranché', '1', { name: 'Pain', quantity: 2 })).toBe(1)
    expect(left('Céleri en branches', '1', { name: 'Céleri', quantity: 2 })).toBe(1)
    expect(left('Ham slices', '1 pack', { name: 'Ham', quantity: 2, unit: 'pack' })).toBe(1)
  })

  it('a number without a unit is never taken off a weight, even of food with that name', () => {
    const chicken = { quantity: 900, unit: 'g', name: 'Chicken', canonicalName: null }
    expect(leftAfter(chicken, parseRecipeAmount('1 chicken')!)).toBeNull()
    expect(leftAfter(chicken, parseRecipeAmount('2')!)).toBeNull()
  })

  it('what one container lacks comes from the same food only: not past its date, not another leftover', () => {
    const need = (itemId: string, quantity: string) => fakeRecipe({ ingredients: [{ name: 'x', quantity, status: 'have', itemId }] })
    const milk = fakeItem({ id: 'm', name: 'Milk', quantity: 200, unit: 'ml' })
    const old = fakeItem({ id: 'old', name: 'Milk', quantity: 1000, unit: 'ml', expiresOn: '2020-01-01' })
    expect(planCooked(need('m', '500 ml'), [milk, old]).map((r) => r.item.id)).toEqual(['m'])
    const leftover = (id: string, name: string) => fakeItem({ id, name, canonicalName: 'leftovers', category: 'leftovers', quantity: 1, unit: 'portion' })
    expect(planCooked(need('a', '2 portions'), [leftover('a', 'Chili'), leftover('b', 'Soup')]).map((r) => r.item.id)).toEqual(['a'])
  })

  it('what is still missing after a container in another unit is taken from the next', () => {
    const flour = (id: string, quantity: number, unit: string, expiresOn: string) => fakeItem({ id, name: 'Flour', quantity, unit, expiresOn })
    const inventory = [flour('a', 200, 'g', '2099-01-01'), flour('b', 0.3, 'kg', '2099-01-02'), flour('c', 1000, 'g', '2099-01-03')]
    const recipe = fakeRecipe({ ingredients: [{ name: 'flour', quantity: '1 kg', status: 'have', itemId: 'a' }] })
    // 1000 g: 200 from the first, 300 (0.3 kg) from the second, 500 from the third.
    expect(planCooked(recipe, inventory).map((r) => [r.item.id, r.left])).toEqual([['a', 0], ['b', 0], ['c', 500]])
  })

  it('plans one row per item still in the inventory, adding up two uses of one item', () => {
    const inventory = [fakeItem({ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'pcs' }), fakeItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'L' })]
    const rows = planCooked(
      fakeRecipe({
        ingredients: [
          { name: 'Eggs', quantity: '2', status: 'have', itemId: 'eggs' },
          { name: 'Egg yolk', quantity: '1', status: 'have', itemId: 'eggs' },
          { name: 'Milk', quantity: '1 cup', status: 'have', itemId: 'milk' },
          { name: 'Ham', quantity: '100 g', status: 'have', itemId: 'gone' },
          { name: 'Salt', quantity: null, status: 'staple', itemId: null },
        ],
      }),
      inventory,
    )
    expect(rows.map((r) => [r.item.id, r.uses, r.left])).toEqual([
      ['eggs', ['2', '1'], 3],
      ['milk', ['1 cup'], 0.75],
    ])
  })

  it('saves 0 as removed, another amount as an update, and leaves the rest alone', () => {
    const items = [['a', 2], ['b', 2], ['c', 2], ['d', null], ['e', 2], ['f', 2]].map(([id, quantity]) => fakeItem({ id: id as string, quantity: quantity as number | null }))
    const choice = (i: number, leftText: string, include = true) => ({ item: items[i], include, leftText, shownText: '2', shown: 2 })
    expect(
      cookedOperations([choice(0, '0'), choice(1, '0,5'), choice(2, '2'), choice(3, ''), choice(4, '0', false), choice(5, 'abc')], items),
    ).toEqual([
      { kind: 'remove', source: 'a', id: 'a', as: 'used' },
      { kind: 'update', source: 'b', id: 'b', patch: { quantity: 0.5 } },
    ])
  })

  it('an amount left as shown is saved exactly, not as its rounded text', () => {
    const item = fakeItem({ id: 'r', quantity: 1.125, unit: 'kg' })
    // Units that don't compare: the amount shown is the item's own, so nothing changes.
    expect(cookedOperations([{ item, include: true, leftText: '1.125', shownText: '1.125', shown: 1.125 }], [item])).toEqual([])
    expect(cookedOperations([{ item: { ...item, quantity: 1.1254 }, include: true, leftText: '1.125', shownText: '1.125', shown: 1.1254 }], [{ ...item, quantity: 1.1254 }])).toEqual([])
  })

  it('takes what was used off the amount there now, and leaves an item removed meanwhile alone', () => {
    const milk = fakeItem({ id: 'milk', quantity: 2, unit: 'L' })
    const ham = fakeItem({ id: 'ham', quantity: 300, unit: 'g' })
    // Opened at 2 L, the recipe uses 0.25 L; another phone set the milk to 1 L meanwhile.
    expect(
      cookedOperations(
        [
          { item: milk, include: true, leftText: '1.75', shownText: '1.75', shown: 1.75 },
          { item: ham, include: true, leftText: '0', shownText: '200', shown: 200 },
        ],
        [{ ...milk, quantity: 1 }],
      ),
    ).toEqual([{ kind: 'update', source: 'milk', id: 'milk', patch: { quantity: 0.75 } }])
  })

  it('two tries that would leave the same amount: the last one is what was saved', () => {
    const item = fakeItem({ id: 'r', quantity: 10 })
    // First 8 left was typed (not saved), then 6 with 2 more on the other phone: both send 8.
    const choice = { item, include: true, leftText: '6', shownText: '8', shown: 8, tried: [{ left: 8, sent: 8 }, { left: 6, sent: 8 }] }
    expect(cookedOperations([choice], [{ ...item, quantity: 8 }])).toEqual([])
  })

  it('an item removed on another phone does not stop the others from being saved', () => {
    const [gone, milk] = [fakeItem({ id: 'gone', quantity: 2 }), fakeItem({ id: 'milk', quantity: 2 })]
    const used = (item: typeof milk) => ({ item, include: true, leftText: '1', shownText: '2', shown: 2 })
    expect(cookedOperations([used(gone), used(milk)], [milk])).toMatchObject([{ id: 'milk', patch: { quantity: 1 } }])
  })
})

describe('cooked: I made it', () => {
  const recipe = fakeRecipe({
    title: 'Chicken fried rice',
    ingredients: [
      { name: 'Chicken', quantity: '500 g', status: 'have', itemId: 'chicken' },
      { name: 'Rice', quantity: '1 ½ cups', status: 'have', itemId: 'rice' },
      { name: 'Eggs', quantity: '2 eggs', status: 'have', itemId: 'eggs' },
      { name: 'Garlic', quantity: '3 cloves', status: 'have', itemId: 'garlic' },
      { name: 'Leek', quantity: '1', status: 'missing', itemId: null },
    ],
  })
  const open = () => {
    const fake = createFakeServices({
      signedIn: true,
      household: true,
      items: [
        { id: 'chicken', name: 'Chicken', quantity: 1, unit: 'kg', location: 'fridge' },
        { id: 'rice', name: 'Rice', quantity: 2, unit: 'kg', location: 'pantry' },
        { id: 'eggs', name: 'Eggs', quantity: 6, unit: null, location: 'fridge' },
        { id: 'garlic', name: 'Garlic', quantity: 1, unit: 'head', location: 'pantry' },
      ],
    })
    fake.state.recipeAnswers = [[recipe]]
    renderApp(fake.services, '/recipes')
    return fake
  }

  it('after the update, the questions that follow are brought into view and get the focus', async () => {
    open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    const panel = await within(card).findByRole('group', { name: /^Inventory updated/ })
    // Done just after the panel is drawn.
    await waitFor(() => expect(panel).toHaveFocus())
    expect(scroll.mock.contexts).toContain(panel)
    delete (Element.prototype as Partial<Element>).scrollIntoView
  })

  it('the note on what couldn’t be calculated is explained only while a row needs it, in French too', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'J’ai cuisiné' }))
    expect(within(card).getAllByText(/^Pas calculé\s: entrez ce qui reste/)).toHaveLength(2)
    expect(within(card).getByLabelText('Reste (tête)')).toBeInTheDocument()
    expect(within(card).getByLabelText('Reste')).toBeInTheDocument()
    for (const name of [/^Rice/, /^Garlic/]) fireEvent.click(within(card).getByRole('checkbox', { name }))
    expect(within(card).queryByText(/Pas calculé/)).not.toBeInTheDocument()
  })

  it('proposes what is left, saves only after confirming, then offers not to suggest it again', async () => {
    const fake = open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))

    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    expect(within(panel).getByText('Fridge · Had 1 kg · the recipe uses 500 g')).toBeInTheDocument()
    expect(within(panel).getAllByLabelText('Left (kg)').map((i) => (i as HTMLInputElement).value)).toEqual(['0.5', '2'])
    expect(within(panel).getByLabelText('Left')).toHaveValue('4')
    expect(within(panel).getAllByRole('textbox').map((i) => (i as HTMLInputElement).value)).toEqual(['0.5', '2', '4', '1'])
    // Cups of rice and cloves of garlic can't be taken off a kilo or a head: the user is told.
    expect(within(panel).getAllByText('Not worked out: enter what is left, or leave it as it is.')).toHaveLength(2)
    expect(fake.state.items.map((i) => i.quantity)).toEqual([1, 2, 6, 1])

    fireEvent.click(within(panel).getByRole('button', { name: 'All used: Garlic' }))
    fireEvent.click(within(panel).getByRole('checkbox', { name: /^Rice/ }))
    fireEvent.click(within(panel).getByRole('button', { name: 'Update the inventory' }))

    expect(await within(card).findByText('Inventory updated: 3 items.')).toBeInTheDocument()
    expect(fake.state.items.map((i) => [i.name, i.quantity])).toEqual([
      ['Chicken', 0.5],
      ['Rice', 2],
      ['Eggs', 4],
    ])
    expect(within(card).getByText('Did you like it?')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Yes, add to favorites' })).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Don’t suggest again' }))
    await waitFor(() => expect(fake.state.hiddenRecipes.map((h) => h.title)).toEqual(['Chicken fried rice']))
  })

  it('Did you like it? Yes stars it: it is saved as a favorite for the household', async () => {
    const fake = open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Update the inventory' }))
    fireEvent.click(await within(card).findByRole('button', { name: 'Yes, add to favorites' }))
    expect(await within(card).findByText('It’s in your favorites.')).toBeInTheDocument()
    expect(fake.state.savedRecipes.map((s) => [s.recipe.title, s.starred])).toEqual([['Chicken fried rice', true]])
    expect(within(card).getByRole('button', { name: 'Favorite' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(card).getByRole('button', { name: 'Close' }))
    expect(within(card).getByText('In your favorites.')).toBeInTheDocument()
    expect(fake.state.hiddenRecipes).toEqual([])
  })

  it('Cancel changes nothing, and a wrong amount blocks saving', async () => {
    const fake = open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'I made it' }))
    const panel = within(card).getByRole('region', { name: 'What’s left after cooking?' })
    fireEvent.change(within(panel).getAllByRole('textbox')[0], { target: { value: 'half' } })
    expect(within(panel).getByText('Enter a number, like 2 or 0.5.')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Update the inventory' })).toBeDisabled()
    fireEvent.click(within(panel).getByRole('button', { name: 'Cancel' }))
    expect(within(card).queryByRole('region')).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'I made it' })).toBeInTheDocument()
    expect(fake.state.items.map((i) => i.quantity)).toEqual([1, 2, 6, 1])
  })

  it('speaks French', async () => {
    await act(() => i18n.changeLanguage('fr-CA'))
    open()
    const card = await screen.findByRole('article', { name: 'Chicken fried rice' })
    fireEvent.click(within(card).getByRole('button', { name: 'J’ai cuisiné' }))
    const panel = within(card).getByRole('region', { name: /^Que reste-t-il après la recette/ })
    expect(within(panel).getByText('Frigo · Vous aviez 1 kg · la recette utilise 500 g')).toBeInTheDocument()
    expect(within(panel).getAllByRole('textbox').map((i) => (i as HTMLInputElement).value)).toEqual(['0,5', '2', '4', '1'])
    expect(within(panel).getByRole('button', { name: 'Mettre à jour l’inventaire' })).toBeInTheDocument()
  })
})
