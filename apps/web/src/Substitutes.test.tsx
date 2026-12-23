import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import en from './i18n/locales/en.json'
import fr from './i18n/locales/fr-CA.json'
import { clearAllCaches } from './lib/cache'
import { isMeatOrFish, replaceRequest, substitutesFor } from './lib/substitutes'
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
    expect(swaps('Walnuts', { items })[0]).toMatchObject({ name: 'Pecans', have: { id: 'p' } })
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

  it('never offers a vegetable for another, a cured meat for a cut, nor the recipe’s own foods', () => {
    const items = [fakeItem({ name: 'Carrots', category: 'produce' }), fakeItem({ id: 'ham', name: 'Ham', category: 'meat' }), fakeItem({ id: 'beef', name: 'Beef', category: 'meat' })]
    expect(names('Lettuce', { items })).toEqual([])
    expect(names('Chicken', { items })).toEqual(['Beef', 'turkey', 'pork tenderloin', 'firm tofu'])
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

  it('adds the AI’s own, once, and keeps at most 8', () => {
    expect(names('Harissa', { own: 'Sriracha' })).toEqual(['Sriracha'])
    expect(names('Butter', { own: 'Margarine' })).toEqual(['margarine', 'vegetable oil', 'olive oil', 'coconut oil'])
    const cheeses = ['Gouda', 'Brie', 'Feta', 'Oka', 'Havarti', 'Provolone', 'Camembert', 'Emmental', 'Bocconcini', 'Parmesan'].map((name) => fakeItem({ name, category: 'dairy' }))
    expect(swaps('Cheddar', { items: cheeses })).toHaveLength(8)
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

describe('substituting on the card', () => {
  it('marks only what can be replaced, one list at a time', async () => {
    open()
    await card()
    const butter = await screen.findByRole('button', { name: 'Butter (250 mL), replace' })
    expect(screen.queryByRole('button', { name: /^Lettuce/ })).not.toBeInTheDocument()
    fireEvent.click(butter)
    expect(butter).toHaveAttribute('aria-expanded', 'true')
    expect(within(panel('Butter')).getByRole('button', { name: /Vegetable oil.*190 mL|Vegetable oil.*175 mL/ })).toBeInTheDocument()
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

    fireEvent.click(screen.getByRole('button', { name: 'Back to the original recipe' }))
    expect(await screen.findByText('Melt the butter.')).toBeInTheDocument()
    expect(line(/^Butter .*replace/)).toBeInTheDocument()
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
    expect(await screen.findByText('Butter replaced by vegetable oil (175 mL)')).toBeInTheDocument()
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
    expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.ai_unavailable)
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
