import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { clearAllCaches } from './lib/cache'
import { carryOrigins, isMeatOrFish, recipeSubstitutes, replaceRequest, substitutesFor } from './lib/substitutes'
import { SWAPS } from './lib/substitutes.table'
import { EDIT_REQUEST_MAX, ServiceError, type Recipe, type RecipeIngredient } from './services/types'
import { createFakeServices, fakeItem, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  clearAllCaches()
  await i18n.changeLanguage('en')
})

const g = (name: string, quantity: string | null = null): RecipeIngredient => ({ name, quantity, status: 'missing', itemId: null })
const swaps = (name: string, o: { quantity?: string; items?: ReturnType<typeof fakeItem>[]; disliked?: string[]; baking?: boolean; others?: string[]; fr?: boolean; own?: string } = {}) => {
  const ingredient = { ...g(name, o.quantity ?? null), ...(o.own ? { substitute: { name: o.own, itemId: null } } : {}) }
  const recipe = fakeRecipe({ ingredients: [ingredient, ...(o.others ?? []).map((n) => g(n))], ...(o.baking ? { tags: { dish: 'baking', methods: [], meatless: true } } : {}) })
  return substitutesFor(ingredient, recipe, o.items ?? [], o.disliked ?? [], o.fr ? 'fr' : 'en')
}
const names = (...a: Parameters<typeof swaps>) => swaps(...a).map((s) => s.name)

describe('which substitutes (owner request 2026-12-23)', () => {
  it('matches the ingredient strictly, whatever its state words, in English and French', () => {
    for (const n of ['Butter', 'Unsalted butter', 'Butter, melted', 'Beurre non salé', 'beurre fondu']) expect(names(n), n).toContain('vegetable oil')
    for (const n of ['Milk', '2% milk', 'Lait 2 %']) expect(names(n), n).toContain('lactose-free milk')
    expect(names('35% cooking cream')).toEqual(['evaporated milk', 'coconut milk', '15% cream'])
    expect(names('Crème 35 % à cuisson', { fr: true })).toContain('lait évaporé')
    expect(names('Fresh diced tomatoes')).toContain('crushed tomatoes')
    expect(names('Tomatoes')).toEqual([])
    expect(names('Frais basilic')).toEqual(['dried basil'])
    for (const n of ['Peanut butter', 'Beurre d’arachide']) expect(names(n), n).not.toContain('vegetable oil')
    for (const n of ['Coconut milk', 'Lait de coco', 'Almond flour', 'Pain à l’ail', 'Sucre glace', 'Ground almonds', 'Farine de sarrasin', 'Meat', 'Cheese']) expect(names(n), n).toEqual([])
    expect(names('Ground ginger')).toEqual([])
    expect(names('Ginger')).toEqual(['ground ginger'])
  })

  it('works out the amount, and says none when it isn’t a simple multiple', () => {
    expect(swaps('Butter', { quantity: '1 cup' }).map((s) => s.quantity)).toEqual(['1 cup', '¾ cup', '¾ cup', '1 cup'])
    expect(swaps('Dried thyme', { quantity: '1 tsp' })[0]).toMatchObject({ name: 'thyme', quantity: '3 tsp' })
    expect(swaps('Garlic', { quantity: '2 cloves' })[0]).toMatchObject({ quantity: null, note: expect.stringContaining('per clove') })
    expect(swaps('Butter', { quantity: 'a knob' }).map((s) => s.quantity)).toEqual(['a knob', null, null, 'a knob'])
  })

  it('puts what the household has first, under its own name for the same kind of food', () => {
    const items = [
      fakeItem({ id: 'o', name: 'Olive oil', category: 'condiments' }),
      fakeItem({ id: 'c', name: 'Coconut oil', category: 'condiments' }),
      fakeItem({ id: 'h', name: 'Havarti', category: 'dairy' }),
      fakeItem({ id: 'p', name: 'Pecans', category: 'snacks' }),
    ]
    expect(swaps('Butter', { items }).map((s) => [s.name, Boolean(s.have)])).toEqual([['olive oil', true], ['coconut oil', true], ['margarine', false], ['vegetable oil', false]])
    expect(swaps('Cheddar', { items })[0]).toMatchObject({ name: 'Havarti', have: { id: 'h' } })
    expect(swaps('Walnuts', { items })[0]).toMatchObject({ name: 'pecans', have: { id: 'p' } })
  })

  it('says beans must be canned or cooked, and never swaps dry ones: dry kidney beans undercooked are unsafe', () => {
    const items = [fakeItem({ id: 'pinto', name: 'Pinto beans', category: 'canned' }), fakeItem({ id: 'dry', name: 'Dried kidney beans', category: 'grains' })]
    for (const name of ['Lentils', 'Chickpeas', 'Black beans']) {
      const found = swaps(name, { items })
      expect(found.map((s) => s.name), name).toContain('kidney beans')
      expect(found.every((s) => s.note === 'Canned or already cooked.' && s.have?.id !== 'dry'), name).toBe(true)
    }
    expect(names('Dried lentils', { items })).toEqual([])
  })

  it('knows dry beans in French, by either name of the household’s food', () => {
    const dry = [fakeItem({ id: 'd1', name: 'Haricots rouges secs', category: 'grains' }), fakeItem({ id: 'd2', name: 'Dried kidney beans', canonicalName: 'kidney beans', category: 'grains' })]
    for (const name of ['Chickpeas', 'Canned chickpeas', 'Lentils']) expect(swaps(name, { items: dry }).some((s) => s.have), name).toBe(false)
    for (const name of ['Pois chiches secs', 'Haricots secs', 'Raw kidney beans', 'Haricots rouges crus']) expect(names(name), name).toEqual([])
  })

  it('leaves to the AI what changes the cooking: meat, fish, eggs, beans', () => {
    const merguez = [fakeItem({ name: 'Firm tofu', category: 'produce' }), fakeItem({ name: 'Merguez', category: 'meat' })]
    for (const s of [...swaps('Chicken', { items: merguez }), ...swaps('Eggs', { baking: true }), ...swaps('Lentils'), ...swaps('Firm tofu', { own: 'Merguez', items: merguez })]) expect(s.local, s.name).toBe(false)
    expect(swaps('Butter').every((s) => s.local)).toBe(true)
  })

  it('swaps ground meat for ground, a cut for a cut', () => {
    const items = [fakeItem({ name: 'Chicken breasts', category: 'meat' }), fakeItem({ name: 'Ground pork', category: 'meat' }), fakeItem({ name: 'Pork chops', category: 'meat' })]
    const mine = (name: string) => swaps(name, { items }).filter((s) => s.have).map((s) => s.name)
    expect(mine('Ground beef')).toEqual(['Ground pork'])
    expect(mine('Beef sirloin')).toEqual(['Chicken breasts', 'Pork chops'])
  })

  it('takes a word inside another food’s name for nothing', () => {
    const items = [
      fakeItem({ name: 'Pinto beans', category: 'canned' }), fakeItem({ name: 'Penne', category: 'grains' }), fakeItem({ name: 'Fresh basil', category: 'produce' }),
      fakeItem({ name: 'Graines de coriandre', category: 'condiments' }), fakeItem({ name: 'Pecans', category: 'snacks' }),
    ]
    for (const n of ['Haricots jaunes', 'Wax beans', 'Fèves germées', 'Fèves de cacao', 'Pasta water', 'Eau de cuisson des pâtes', 'Dill pickles', 'Diced tomatoes with basil', 'Mint chocolate', 'Coriandre moulue', 'Pain aux noix', 'Muesli aux noix'])
      expect(swaps(n, { items }).filter((s) => s.have).map((s) => s.name), n).toEqual([])
    expect(swaps('Basil', { items: items.slice(3) }).some((s) => s.have)).toBe(false)
    expect(names('Spaghetti', { items })).toEqual(['Penne'])
    for (const n of ['Frozen yogurt', 'Petit suisse', 'Yogourt glacé']) expect(names(n, { items: [fakeItem({ name: 'Gruyère', category: 'dairy' })] }), n).toEqual([])
    expect(names('Cornstarch', { quantity: '1 cup' })).toEqual([])
    expect(names('Cornstarch', { quantity: '1 tbsp' })).toEqual(['flour'])
  })

  it('never offers a vegetable for another, a cured meat for a cut, nor the recipe’s own foods', () => {
    const items = [fakeItem({ name: 'Carrots', category: 'produce' }), fakeItem({ id: 'ham', name: 'Ham', category: 'meat' }), fakeItem({ id: 'beef', name: 'Beef', category: 'meat' })]
    expect(names('Lettuce', { items })).toEqual([])
    expect(names('Chicken', { items })).toEqual(['Beef', 'turkey', 'pork tenderloin', 'firm tofu'])
    expect(names('Chicken breast')[0]).toBe('chicken thighs')
    const pates = ['Pâté de campagne', 'Pâtés au poulet', 'Pâté au saumon'].map((name, i) => fakeItem({ id: `p${i}`, name, category: i === 2 ? 'seafood' : 'meat' }))
    for (const food of ['Poulet', 'Filet de porc', 'Saumon']) expect(names(food, { items: pates }).filter((n) => n.startsWith('Pât')), food).toEqual([])
    expect(names('Bacon', { items })).toEqual(['pancetta', 'smoked ham'])
    expect(names('Butter', { others: ['Margarine'] })).not.toContain('margarine')
    expect(names('Milk', { items: [fakeItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy' })] })[0]).toBe('lactose-free milk')
    expect(swaps('Milk', { items: [fakeItem({ name: 'Milk 2%', canonicalName: 'milk', category: 'dairy' })] }).some((s) => s.have)).toBe(false)
  })

  it('leaves out disliked foods, food past its date and baking swaps elsewhere', () => {
    expect(names('Chicken', { disliked: ['tofu'] })).not.toContain('firm tofu')
    expect(names('Butter', { disliked: ['huile de coco'] })).not.toContain('coconut oil')
    const old = [fakeItem({ name: 'Margarine', category: 'dairy', expiresOn: '2020-01-01' })]
    expect(swaps('Butter', { items: old }).some((s) => s.have)).toBe(false)
    expect(names('Havarti', { items: [fakeItem({ name: 'Gouda', category: 'dairy', expiresOn: '2020-01-01' })] })).toEqual([])
    expect(names('Eggs')).toEqual([])
    expect(names('Eggs', { baking: true })).toEqual(['ground flaxseed and water', 'unsweetened applesauce'])
    // Cornstarch thickens a sauce; it never replaces a cake's flour, even in a recipe without tags.
    expect(names('Flour', { quantity: '2 tbsp' })).toEqual(['cornstarch'])
    expect(names('Farine', { quantity: '30 ml', fr: true })).toEqual(['fécule de maïs'])
    for (const quantity of ['250 g', '2 cups', '1,5 kg', undefined]) expect(names('Flour', { quantity })).toEqual([])
    expect(names('Flour', { baking: true })).toEqual(['whole wheat flour'])
    expect(names('Yogurt')).toEqual(['sour cream'])
  })

  it('adds the AI’s own, once, and keeps at most 6', () => {
    expect(names('Harissa', { own: 'Sriracha' })).toEqual(['Sriracha'])
    expect(names('Butter', { own: 'Margarine' })).toEqual(['margarine', 'vegetable oil', 'olive oil', 'coconut oil'])
    const cheeses = ['Gouda', 'Brie', 'Feta', 'Oka', 'Havarti', 'Provolone', 'Camembert', 'Emmental', 'Bocconcini', 'Parmesan'].map((name) => fakeItem({ name, category: 'dairy' }))
    expect(swaps('Cheddar', { items: cheeses })).toHaveLength(6)
  })

  it('keeps the request within the limit with the longest names, rules whole', () => {
    for (const dict of [en, fr]) {
      const t = (key: string, v: Record<string, string>) => dict.substitute[key.split('.')[1] as 'request'].replace(/\{\{(\w+)\}\}/g, (_, k) => v[k])
      const long = replaceRequest(t, 'a'.repeat(120), 'b'.repeat(120), '12 1/2 tablespoons, packed and levelled')
      expect(long.length).toBeLessThanOrEqual(EDIT_REQUEST_MAX)
      expect(long.endsWith(dict.substitute.request.slice(-40))).toBe(true)
      expect(long).toContain('aaaaaaaaaa')
      expect(long).toContain('bbbbbbbbbb')
      expect(replaceRequest(t, 'Butter', 'oil', null)).toContain('oil')
    }
  })

  it('knows meat and fish, but not their broth, and every table name is used once', () => {
    for (const n of ['Chicken', 'Dindon haché', 'Bacon', 'Saumon', 'Shrimp', 'Ground beef']) expect(isMeatOrFish(n), n).toBe(true)
    for (const n of ['Chicken broth', 'Bouillon de boeuf', 'Tofu', 'Butter', 'Fish sauce']) expect(isMeatOrFish(n), n).toBe(false)
    const all = SWAPS.flatMap((e) => e.names)
    expect(all.filter((n, i) => all.indexOf(n) !== i)).toEqual([])
  })
})

const tart: Recipe = fakeRecipe({
  title: 'Tart', servings: 4,
  ingredients: [g('Butter', '1 cup'), g('Sugar', '100 g'), g('Lettuce', '1')],
  steps: ['Melt the butter.'],
})

// A recipe changed this time is kept until the app closes: each test has its own (by its minutes).
let minutes = 30

function open(recipe: Recipe = tart, items: Parameters<typeof createFakeServices>[0] = {}) {
  const fake = createFakeServices({ signedIn: true, household: true, ...items })
  fake.state.savedRecipes = [{ id: 'sv', recipe: { ...recipe, minutes: ++minutes }, starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
  renderApp(fake.services, '/recipes/saved')
  return fake
}
const card = async (title = 'Tart') => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${title}`) }))
const line = (name: RegExp) => screen.getByRole('button', { name })
const panel = (name: string) => screen.getByRole('region', { name: `Replace: ${name}` })
const changed = (p: Partial<Recipe>) => ({ recipe: { ...tart, ...p }, changes: ['Vegetable oil instead of butter.'] })

describe('a line already replaced', () => {
  const origin = { ingredient: g('Butter', '1 cup'), servings: 4 }
  const before = [g('Butter', '1 cup'), g('Sugar', '100 g')]

  it('finds the replaced line wherever the answer put it, and marks none when unsure', () => {
    const swapped = { food: 'vegetable oil', origin }
    expect(carryOrigins(before, [], [g('Sugar'), g('Salt'), g('Vegetable oil')], swapped)).toEqual([null, null, origin])
    expect(carryOrigins(before, [], [g('Canola'), g('Sugar')], swapped)).toEqual([origin, null])
    expect(carryOrigins(before, [], [g('Flaxseed'), g('Water'), g('Sugar')], { food: 'egg replacer', origin })).toEqual([null, null, null])
    // Another change keeps it; the original back in place needs no mark.
    expect(carryOrigins([g('Oil'), g('Sugar')], [origin, null], [g('Honey'), g('oil')])).toEqual([null, origin])
    expect(carryOrigins([g('Oil'), g('Sugar')], [origin, null], before, { food: 'Butter', origin })).toEqual([null, null])
  })

  it('works out the amounts at the servings shown, and leaves meat to the AI both ways', () => {
    const oil = fakeRecipe({ servings: 4, ingredients: [g('Vegetable oil', '¾ cup')] })
    expect(recipeSubstitutes(oil, 8, false, [], [], 'en', [origin])[0].map((s) => [s.name, s.quantity])).toEqual([['Butter', '2\u00a0cup'], ['margarine', '2\u00a0cup'], ['olive oil', '1\u00a0½\u00a0cup'], ['coconut oil', '2\u00a0cup']])
    const seitan = fakeRecipe({ servings: 4, ingredients: [g('Seitan', '500 g')] })
    expect(recipeSubstitutes(seitan, 4, false, [], [], 'en', [{ ingredient: g('Chicken', '500 g'), servings: 4 }])[0].some((s) => s.local)).toBe(false)
    const bacon = fakeRecipe({ servings: 4, ingredients: [g('Bacon', '100 g')] })
    expect(recipeSubstitutes(bacon, 4, false, [], [], 'en', [origin])[0].some((s) => s.local)).toBe(false)
  })
})

describe('substituting on the card', () => {
  it('marks only what can be replaced, one list at a time', async () => {
    open()
    await card()
    const butter = await screen.findByRole('button', { name: /^Butter \(250\smL\), replace$/ })
    expect(screen.queryByRole('button', { name: /^Lettuce/ })).not.toBeInTheDocument()
    fireEvent.click(butter)
    expect(butter).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel('Butter')).getByRole('button', { name: /Vegetable oil.*(190|175)\smL/ })).toBeInTheDocument()
    fireEvent.click(line(/^Sugar .*replace/))
    expect(screen.queryByRole('region', { name: 'Replace: Butter' })).not.toBeInTheDocument()
    fireEvent.click(line(/^Sugar .*replace/))
    expect(screen.queryByRole('region', { name: 'Replace: Sugar' })).not.toBeInTheDocument()
  })

  it('leaves out a disliked food', async () => {
    const fake = open()
    fake.state.disliked = [{ id: 'd', name: 'Margarine' }]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    await waitFor(() => expect(within(panel('Butter')).queryByRole('button', { name: /Margarine/ })).not.toBeInTheDocument())
  })

  it('changes the steps and the shopping list, twice in a row, and goes back', async () => {
    const fake = open()
    fake.state.editAnswers = [
      changed({ ingredients: [g('Vegetable oil', '188 mL'), g('Sugar', '100 g'), g('Lettuce', '1')], steps: ['Warm the oil.'] }),
      { recipe: { ...tart, ingredients: [g('Vegetable oil', '188 mL'), g('Honey', '75 g'), g('Lettuce', '1')], steps: ['Warm the oil and honey.'] }, changes: ['Honey instead of sugar.'] },
    ]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    fireEvent.click(within(panel('Butter')).getByRole('button', { name: /Vegetable oil/ }))
    expect(screen.getByRole('button', { name: 'Cooking mode' })).toBeDisabled()
    expect(await screen.findByText('Adjusted for this time: vegetable oil')).toBeInTheDocument()
    expect(fake.state.editCalls[0].request).toContain('Replace “Butter” with “vegetable oil” (use about ¾ cup)')
    expect(fake.state.editCalls[0].recipe.servings).toBe(4)
    expect(screen.getByText('Warm the oil.')).toBeInTheDocument()

    fireEvent.click(line(/^Sugar .*replace/))
    fireEvent.click(within(panel('Sugar')).getByRole('button', { name: /Honey/ }))
    expect(await screen.findByText('Adjusted for this time: vegetable oil, honey')).toBeInTheDocument()
    expect(fake.state.editCalls[1].recipe.ingredients[0].name).toBe('Vegetable oil')
    expect(screen.getByText('Vegetable oil instead of butter.')).toBeInTheDocument()
    expect(screen.getByText('Honey instead of sugar.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Add 3 to list: the missing items' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => i.name)).toEqual(['Vegetable oil', 'Honey', 'Lettuce']))

    fireEvent.click(screen.getByRole('button', { name: 'Back to the original' }))
    expect(await screen.findByText('Melt the butter.')).toBeInTheDocument()
    expect(line(/^Butter .*replace/)).toBeInTheDocument()
  })

  it('keeps the button on a replaced ingredient, with the original’s list and amounts', async () => {
    const fake = open()
    const oil = [g('Vegetable oil', '188 mL'), g('Sugar', '100 g'), g('Lettuce', '1')]
    fake.state.editAnswers = [
      changed({ ingredients: oil, steps: ['Warm the oil.'] }),
      changed({ ingredients: [oil[0], g('Honey', '75 g'), oil[2]] }),
      changed({ ingredients: [g('Olive oil', '188 mL'), g('Honey', '75 g'), oil[2]] }),
    ]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    fireEvent.click(within(panel('Butter')).getByRole('button', { name: /Vegetable oil/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^Vegetable oil .*replace/ }))
    const offered = () => within(panel('Vegetable oil')).getAllByRole('listitem').map((li) => li.textContent?.replace(/\s/g, ' '))
    expect(offered()).toEqual(['Butter · 250 mL', 'Margarine · 250 mL', expect.stringMatching(/^Olive oil · 1\d\d mL/), 'Coconut oil · 250 mL'])

    // Another ingredient changes: this one still knows where it comes from.
    fireEvent.click(line(/^Sugar .*replace/))
    fireEvent.click(within(panel('Sugar')).getByRole('button', { name: /Honey/ }))
    await screen.findByText(/^Adjusted for this time: vegetable oil, honey/)
    fireEvent.click(line(/^Vegetable oil .*replace/))
    fireEvent.click(within(panel('Vegetable oil')).getByRole('button', { name: /Olive oil/ }))
    await waitFor(() => expect(fake.state.editCalls).toHaveLength(3))
    expect(fake.state.editCalls[2].request).toContain('Replace “Vegetable oil” with “olive oil” (use about ¾ cup)')
    fireEvent.click(await screen.findByRole('button', { name: /^Olive oil .*replace/ }))
    expect(within(panel('Olive oil')).getByRole('button', { name: /^Butter/ })).toBeInTheDocument()
  })

  it('goes back to the only ingredient replaced without a request, also after a typed one', async () => {
    const fake = open()
    fake.state.editAnswers = [changed({ ingredients: [g('Applesauce', '1 cup'), g('Sugar', '100 g'), g('Lettuce', '1')], steps: ['Stir the applesauce.'] })]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    fireEvent.change(screen.getByLabelText('Something else'), { target: { value: 'applesauce' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
    fireEvent.click(await screen.findByRole('button', { name: /^Applesauce .*replace/ }))
    fireEvent.click(within(panel('Applesauce')).getByRole('button', { name: /^Butter/ }))
    expect(await screen.findByText('Melt the butter.')).toBeInTheDocument()
    expect(screen.queryByText(/Adjusted for this time/)).not.toBeInTheDocument()
    expect(fake.state.editCalls).toHaveLength(1)
  })

  it('offline, swaps the line on the phone and says the steps still name the old one', async () => {
    const fake = open(tart, { items: [{ id: 'o', name: 'Vegetable oil', category: 'condiments' }] })
    fake.state.editAnswers = [new ServiceError('network')]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    // No connection: the list and the shopping button are off, the swap still works.
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => void window.dispatchEvent(new Event('offline')))
    fireEvent.click(within(panel('Butter')).getByRole('button', { name: /Vegetable oil.*You have it/ }))
    expect(await screen.findByText('Butter replaced by vegetable oil')).toBeInTheDocument()
    expect(screen.getByText('The steps still name the old ingredient.')).toBeInTheDocument()
    expect(screen.getByText('Vegetable oil (175 mL)')).toBeInTheDocument()
    expect(screen.getByText('Melt the butter.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add 2 to list: the missing items' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Keep this version' })).not.toBeInTheDocument()
    onLine.mockRestore()
    act(() => void window.dispatchEvent(new Event('online')))
  })

  it('changes nothing for meat or a typed one without the AI, and gives the AI’s reason', async () => {
    const stew = fakeRecipe({ title: 'Tart', ingredients: [g('Chicken', '500 g')], steps: ['Cook.'] })
    const fake = open(stew)
    fake.state.editAnswers = [new ServiceError('ai_unavailable'), new ServiceError('household_limit'), { recipe: null, reason: 'Too soft for a stew.' }]
    await card()
    fireEvent.click(await screen.findByRole('button', { name: /^Chicken .*replace/ }))
    fireEvent.click(within(panel('Chicken')).getByRole('button', { name: /Firm tofu/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(en.whichFood.later)
    fireEvent.change(screen.getByLabelText('Something else'), { target: { value: 'seitan' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(await screen.findByText(en.recipes.limit)).toBeInTheDocument()
    expect(fake.state.editCalls[1].request).toContain('with “seitan”')
    fireEvent.click(screen.getByRole('button', { name: 'Use it' }))
    expect(await screen.findByText('Too soft for a stew.')).toBeInTheDocument()
    expect(screen.queryByText(/Adjusted for this time/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Chicken \(500 g\)/ })).toBeInTheDocument()
  })

  it('keeps this version over the saved recipe, at its own servings', async () => {
    const saved = { ...tart, note: 'Less salt.' }
    const fake = open(saved)
    await card()
    fireEvent.click(await screen.findByRole('button', { name: 'More servings' }))
    const now = [g('Vegetable oil', '¾ cup'), g('Sugar', '125 g'), g('Lettuce', '1 ¼')]
    fake.state.editAnswers = [changed({ title: 'Oil tart', servings: 5, ingredients: now, steps: ['Warm the oil.'] })]
    fireEvent.click(line(/^Butter .*replace/))
    fireEvent.click(within(panel('Butter')).getByRole('button', { name: /Vegetable oil/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep this version' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe.title).toBe('Oil tart'))
    const kept = fake.state.savedRecipes[0].recipe
    expect(kept.servings).toBe(4)
    expect(kept.note).toBe('Less salt.')
    expect(kept.ingredients.map((i) => i.quantity)).toEqual(['⅔ cup', '100 g', '1'])
    await waitFor(() => expect(screen.queryByText(/Adjusted for this time/)).not.toBeInTheDocument())
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe).toMatchObject({ title: 'Tart', ingredients: tart.ingredients, steps: tart.steps }))
    expect(await screen.findByRole('button', { name: 'Keep this version' })).toBeInTheDocument()
  })

  /** Swaps an ingredient; the AI's answer is what it would write. */
  const swap = async (from: RegExp, to: RegExp) => {
    fireEvent.click(await screen.findByRole('button', { name: from }))
    fireEvent.click(within(screen.getByRole('region', { name: /^Replace: / })).getByRole('button', { name: to }))
    await screen.findByText(/Adjusted for this time/)
  }

  it('keeps the amounts of a food named twice, and of lines left alone through two servings', async () => {
    const cake = { ...tart, ingredients: [g('Flour', '2 tbsp'), g('Butter', '⅓ cup'), g('Sugar', '¼ tsp'), g('Flour', '3 cups')] }
    const fake = open(cake)
    await card()
    // The AI gets the lines as sent and changes one: here at 1 serving, then at 4.
    fake.services.recipes.changeWithAi = async (_h, sent, request) => ({
      changes: [request],
      reason: null,
      usage: null,
      recipe: { ...sent, ingredients: sent.ingredients.map((x) => (request.includes('“Butter”') && x.name === 'Butter' ? g('Margarine', x.quantity) : request.includes('“Sugar”') && x.name === 'Sugar' ? g('Honey', x.quantity) : x)) },
    })
    for (let i = 0; i < 3; i++) fireEvent.click(await screen.findByRole('button', { name: 'Fewer servings' }))
    await swap(/^Butter .*replace/, /^Margarine/)
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'More servings' }))
    expect(screen.getByText('Amounts for 1 serving:')).toBeInTheDocument()
    await swap(/^Sugar .*replace/, /^Honey/)
    fireEvent.click(await screen.findByRole('button', { name: 'Keep this version' }))
    await waitFor(() => expect(fake.state.savedRecipes[0].recipe.ingredients.map((i) => i.name)).toEqual(['Flour', 'Margarine', 'Honey', 'Flour']))
    const kept = fake.state.savedRecipes[0].recipe.ingredients.map((i) => i.quantity)
    expect([kept[0], kept[3]]).toEqual(['2 tbsp', '3 cups'])
  })

  it('never keeps a swap the AI didn’t write in the steps', async () => {
    const fake = open()
    fake.state.editAnswers = [new ServiceError('household_limit')]
    await card()
    await swap(/^Butter .*replace/, /^Vegetable oil/)
    expect(screen.getByText('The steps still name the old ingredient.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Keep this version' })).not.toBeInTheDocument()
  })

  it('never writes over a recipe changed on another phone', async () => {
    const fake = open()
    fake.state.editAnswers = [changed({})]
    await card()
    await swap(/^Butter .*replace/, /^Vegetable oil/)
    fake.state.savedRecipes = [{ ...fake.state.savedRecipes[0], recipe: { ...fake.state.savedRecipes[0].recipe, note: 'Their note.' } }]
    fireEvent.click(screen.getByRole('button', { name: 'Keep this version' }))
    await waitFor(() => expect(screen.getByText('Their note.')).toBeInTheDocument())
    expect(screen.getByText(en.errors.saved_changed)).toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe).toMatchObject({ note: 'Their note.', ingredients: tart.ingredients })
  })

  it('keeps and undoes on a second tap when the answer was lost', async () => {
    const fake = open()
    fake.state.editAnswers = [changed({ ingredients: [g('Vegetable oil', '188 mL'), g('Sugar', '100 g'), g('Lettuce', '1')], steps: ['Warm the oil.'] })]
    const real = fake.services.recipes.updateSaved
    let lose = true
    fake.services.recipes.updateSaved = async (id, recipe) => {
      const s = await real(id, recipe)
      if (!lose) return s
      lose = false
      throw new ServiceError('network')
    }
    await card()
    await swap(/^Butter .*replace/, /^Vegetable oil/)
    fireEvent.click(screen.getByRole('button', { name: 'Keep this version' }))
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep this version' }))
    const undo = await screen.findByRole('button', { name: 'Undo' })
    expect(screen.queryByText(en.errors.saved_changed)).not.toBeInTheDocument()

    lose = true
    fireEvent.click(undo)
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'Keep this version' })).toBeInTheDocument()
    expect(screen.queryByText(en.errors.saved_changed)).not.toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe).toMatchObject({ ingredients: tart.ingredients, steps: tart.steps })
  })

  it('offers to keep only over the very same recipe, not one that shares the name', async () => {
    const fake = createFakeServices({ signedIn: true, household: true, items: [{ id: 'r', name: 'Rice', category: 'grains' }] })
    const mine = { ...tart, steps: ['Grandma’s way.'], note: 'Ours.' }
    fake.state.savedRecipes = [{ id: 'sv', recipe: mine, starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    fake.state.recipeAnswers = [[{ ...tart, minutes: 21 }]]
    fake.state.editAnswers = [changed({})]
    renderApp(fake.services, '/recipes')
    await swap(/^Butter .*replace/, /^Vegetable oil/)
    expect(screen.queryByRole('button', { name: 'Keep this version' })).not.toBeInTheDocument()
    expect(fake.state.savedRecipes[0].recipe).toEqual(mine)
  })

  it('says why it couldn’t be kept', async () => {
    const fake = open()
    fake.state.savedRecipes = [...fake.state.savedRecipes, { ...fake.state.savedRecipes[0], id: 'other', recipe: fakeRecipe({ title: 'Oil tart' }) }]
    fake.state.editAnswers = [changed({ title: 'Oil tart' })]
    await card('Tart')
    fireEvent.click(await screen.findByRole('button', { name: /^Butter .*replace/ }))
    fireEvent.click(within(panel('Butter')).getByRole('button', { name: /Vegetable oil/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keep this version' }))
    expect(await screen.findByText(en.errors.saved_exists)).toBeInTheDocument()
    expect(screen.getByText(/Adjusted for this time/)).toBeInTheDocument()
  })

  it('in French, with the household’s food', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile.preferredLanguage = 'fr-CA'
    fake.state.savedRecipes = [{ id: 'sv', recipe: fakeRecipe({ title: 'Tarte', ingredients: [g('Beurre', '125 ml')] }), starred: false, createdAt: new Date().toISOString() }] as typeof fake.state.savedRecipes
    await act(() => i18n.changeLanguage('fr-CA'))
    renderApp(fake.services, '/recipes/saved')
    await card('Tarte')
    fireEvent.click(await screen.findByRole('button', { name: 'Beurre (125 ml), remplacer' }))
    const list = screen.getByRole('region', { name: /^Remplacer\s: Beurre$/ })
    fireEvent.click(within(list).getByRole('button', { name: /Huile végétale/ }))
    await waitFor(() => expect(fake.state.editCalls[0]?.request).toMatch(/Remplace «\sBeurre\s» par «\shuile végétale\s»/))
  })
})
