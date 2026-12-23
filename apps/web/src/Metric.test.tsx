import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { hasImperial, metricQuantity, metricText, toMetric } from './lib/metric'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  await act(() => i18n.changeLanguage('en'))
})

describe('metric: converting American amounts', () => {
  it('turns cups and spoons into millilitres with the Canadian kitchen equivalents', () => {
    const en = (s: string) => metricText(s, 'en')
    expect(en('1 cup flour')).toBe('250 mL flour')
    expect(en('1/3 cup')).toBe('75 mL')
    expect(en('¾ cup sugar')).toBe('175 mL sugar')
    expect(en('1 1/2 cups milk')).toBe('375 mL milk')
    expect(en('2-3 cups broth')).toBe('500-750 mL broth')
    expect(en('½ tsp salt')).toBe('2 mL salt')
    expect(en('¼ teaspoon pepper')).toBe('1 mL pepper')
    expect(en('2 tablespoons butter')).toBe('30 mL butter')
    expect(en('1 quart stock')).toBe('1 L stock')
    expect(en('6 cups')).toBe('1.5 L')
    expect(metricText('6 cups', 'fr')).toBe('1,5 L')
  })

  it('turns ounces and pounds into grams, and °F into °C', () => {
    expect(metricText('8 oz cream cheese', 'en')).toBe('225 g cream cheese')
    expect(metricText('1 (14 oz) can tomatoes', 'en')).toBe('1 (400 g) can tomatoes')
    expect(metricText('8 fl oz cream', 'en')).toBe('250 mL cream')
    expect(metricText('2 lb chicken', 'en')).toBe('900 g chicken')
    expect(metricText('3 lbs potatoes', 'fr')).toBe('1,4 kg potatoes')
    expect(metricText('Bake at 350°F for 30 minutes.', 'en')).toBe('Bake at 180 °C for 30 minutes.')
    expect(metricText('Preheat the oven to 425 degrees F.', 'en')).toBe('Preheat the oven to 220 °C.')
    expect(metricText('Add ½ cup of water and 2 cups rice.', 'fr')).toBe('Add 125 ml of water and 500 ml rice.')
  })

  it('under 200 °F, food safety temperatures are converted to the exact degree', () => {
    for (const [f, c] of [[100, 38], [110, 43], [145, 63], [158, 70], [160, 71], [165, 74], [180, 82], [199, 93], [200, 90], [350, 180]]) {
      expect(metricText(`Cook to ${f} °F.`, 'en')).toBe(`Cook to ${c} °C.`)
    }
    expect(metricText('Cuire à 165 degrés F', 'fr')).toBe('Cuire à 74 °C')
    expect(metricText('165 °F (74 °C)', 'en')).toBe('165 °F (74 °C)')
    expect(metricText('74 °C (165 °F)', 'en')).toBe('74 °C (165 °F)')
    // Both ends of a range, the oven's too.
    expect(metricText('Water at 105-115 °F', 'en')).toBe('Water at 41-46 °C')
    expect(metricText('Cook to 160 to 165 °F', 'en')).toBe('Cook to 71 to 74 °C')
    expect(metricText('Bake at 350-375 °F', 'en')).toBe('Bake at 180-190 °C')
    expect(metricText('350°F ou 400°F', 'fr')).toBe('180 ou 200 °C')
    expect(hasImperial(fakeRecipe({ steps: ['Cook to 165 °F.'] }))).toBe(true)
  })

  it('"1-1/2" is a mixed number; "1-2" and "1/2-3/4" are ranges', () => {
    expect(metricText('1-1/2 cups milk', 'en')).toBe('375 mL milk')
    expect(metricText('1-½ cups', 'en')).toBe('375 mL')
    expect(metricText('1-2 cups', 'en')).toBe('250-500 mL')
    expect(metricText('1/2-3/4 cup', 'en')).toBe('125-175 mL')
  })

  it('reads French measures; leaves metric amounts, other words and amounts without a unit alone', () => {
    expect(metricText('1 tasse de lait', 'fr')).toBe('250 ml de lait')
    expect(metricText('2 c. à soupe d’huile', 'fr')).toBe('30 ml d’huile')
    expect(metricText('1 c. à thé de sel', 'fr')).toBe('5 ml de sel')
    expect(metricText('2 à 3 tasses', 'fr')).toBe('500-750 ml')
    expect(metricText('1 cup (250 mL) milk', 'en')).toBe('1 cup (250 mL) milk')
    expect(metricText('250 mL (1 cup) milk', 'en')).toBe('250 mL (1 cup) milk')
    expect(metricText('Bake at 180 °C (350 °F).', 'en')).toBe('Bake at 180 °C (350 °F).')
    expect(metricText('12 cupcakes, 2 eggs', 'en')).toBe('12 cupcakes, 2 eggs')
    expect(metricText('Cook 20 minutes at 99 F', 'en')).toBe('Cook 20 minutes at 99 F')
    expect(metricQuantity('500 g, about 1 lb', 'en')).toBe('500 g, about 1 lb')
    expect(metricQuantity(null, 'en')).toBeNull()
    expect(metricQuantity('to taste', 'en')).toBe('to taste')
  })

  it('a recipe: quantities and steps; nothing to change means none', () => {
    const r = fakeRecipe({
      ingredients: [
        { name: 'Milk', quantity: '2 cups', status: 'have', itemId: 'milk' },
        { name: 'Eggs', quantity: '2', status: 'missing', itemId: null },
      ],
      steps: ['Heat the oven to 375°F.', 'Mix.'],
    })
    expect(hasImperial(r)).toBe(true)
    const m = toMetric(r, 'en')
    expect(m.ingredients.map((g) => g.quantity)).toEqual(['500 mL', '2'])
    expect(m.steps).toEqual(['Heat the oven to 190 °C.', 'Mix.'])
    expect(m.ingredients[0]).toMatchObject({ name: 'Milk', status: 'have', itemId: 'milk' })
    expect(hasImperial(fakeRecipe())).toBe(false)
  })
})

describe('metric: on the recipe card', () => {
  const american = fakeRecipe({
    title: 'Pancakes',
    ingredients: [
      { name: 'Flour', quantity: '1 1/2 cups', status: 'missing', itemId: null },
      { name: 'Milk', quantity: '1 cup', status: 'missing', itemId: null },
    ],
    steps: ['Heat a pan.', 'Cook ¼ cup of batter at a time.'],
  })

  it('shows a recipe in cups in metric, and as written with the switch; servings still scale', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [{ id: 's1', recipe: american, starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Pancakes/ }))
    const card = screen.getByRole('article', { name: 'Pancakes' })
    // One button that says what tapping it gives.
    expect(within(card).queryByRole('button', { name: 'In metric' })).not.toBeInTheDocument()
    expect(within(card).getByText('Flour (375 mL)')).toBeInTheDocument()
    expect(within(card).getByText('Cook 60 mL of batter at a time.')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'More servings' }))
    expect(within(card).getByText('Milk (315 mL)')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'Original units' }))
    expect(within(card).getByText('Milk (1 ¼ cup)')).toBeInTheDocument()
    expect(within(card).getByText('Cook ¼ cup of batter at a time.')).toBeInTheDocument()

    // The list gets what is shown.
    fireEvent.click(within(card).getByRole('button', { name: 'In metric' }))
    fireEvent.click(within(card).getByRole('button', { name: 'Add 2 to list: the missing items' }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity])).toEqual([['Flour', '470 mL'], ['Milk', '315 mL']]))
    // The saved recipe stays as written.
    expect(fake.state.savedRecipes[0].recipe.ingredients[0].quantity).toBe('1 1/2 cups')
  })

  it('no switch for a metric recipe, nor for a person who chose imperial units; French reads ml', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.savedRecipes = [
      { id: 's1', recipe: american, starred: false, createdAt: '2026-12-01T00:00:00Z' },
      { id: 's2', recipe: fakeRecipe({ title: 'Soup' }), starred: false, createdAt: '2026-12-02T00:00:00Z' },
    ]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Soup/ }))
    expect(within(screen.getByRole('article', { name: 'Soup' })).queryByRole('button', { name: 'Original units' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Pancakes/ }))
    await act(() => i18n.changeLanguage('fr-CA'))
    const card = screen.getByRole('article', { name: 'Pancakes' })
    expect(within(card).getByRole('button', { name: 'Unités d’origine' })).toBeInTheDocument()
    expect(within(card).getByText('Flour (375 ml)')).toBeInTheDocument()
  })

  it('a person with imperial units sees the recipe as written', async () => {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile = { ...fake.state.profile!, units: 'imperial' }
    fake.state.savedRecipes = [{ id: 's1', recipe: american, starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Pancakes/ }))
    const card = screen.getByRole('article', { name: 'Pancakes' })
    expect(within(card).queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(within(card).getByText('Flour (1 1/2 cups)')).toBeInTheDocument()
  })
})
