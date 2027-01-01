import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import i18n from './i18n'
import { inUnits, metricText } from './lib/metric'
import { safeTemperature } from './lib/safeTemp'
import { celsiusText, fahrenheitText, inUnit, toFahrenheit } from './lib/temperature'
import { saveTemperature } from './state/temperature'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

describe('temperature: °C as °F', () => {
  it('ovens to the nearest 25 °F, as American ovens are set; water and food safety to the degree', () => {
    expect(fahrenheitText('Bake at 180 °C for 30 minutes.')).toBe('Bake at 350 °F for 30 minutes.')
    expect(fahrenheitText('Preheat the oven to 200°C.')).toBe('Preheat the oven to 400 °F.')
    expect(fahrenheitText('Bake at 220C')).toBe('Bake at 425 °F')
    expect(fahrenheitText('Cuire à 190 degrés C')).toBe('Cuire à 375 °F')
    expect(fahrenheitText('Roast at 160-170 °C')).toBe('Roast at 325-350 °F')
    expect(fahrenheitText('180 ou 200 °C')).toBe('350 ou 400 °F')
    expect(fahrenheitText('Cook the pork to 71 °C.')).toBe('Cook the pork to 160 °F.')
    expect(fahrenheitText('Poultry to 74 °C, a whole bird 82 °C')).toBe('Poultry to 165 °F, a whole bird 180 °F')
    expect(fahrenheitText('Water at 41-46 °C')).toBe('Water at 106-115 °F')
    expect(fahrenheitText('Boil (100 °C)')).toBe('Boil (212 °F)')
    expect([63, 70, 71, 74, 77, 82].map(toFahrenheit)).toEqual([145, 158, 160, 165, 171, 180])
  })

  it('leaves alone what is not a cooking temperature, or already gives °F', () => {
    for (const s of ['Bake at 180 °C (350 °F).', '350 °F (180 °C)', 'Cut in 2 cm pieces.', 'Rest 20 C', 'Chill to 4 °C', 'Freeze at -18 °C', '1 cup (250 mL) milk', 'Mix.']) {
      expect(fahrenheitText(s)).toBe(s)
    }
  })

  it('°F as °C, as the metric card did', () => {
    expect(celsiusText('Bake at 350°F for 30 minutes.')).toBe('Bake at 180 °C for 30 minutes.')
    expect(celsiusText('Cook to 145 °F.')).toBe('Cook to 63 °C.')
    expect(celsiusText('165 °F (74 °C)')).toBe('165 °F (74 °C)')
    expect(metricText('Bake 1 cup at 350°F', 'en', false)).toBe('Bake 250 mL at 350°F')
  })

  it('amounts and temperatures each in their own unit', () => {
    const r = fakeRecipe({ ingredients: [{ name: 'Milk', quantity: '2 cups', status: 'missing', itemId: null }], steps: ['Heat the oven to 375°F.', 'Bake at 180 °C.'] })
    const shown = (m: 'en' | null, t: 'c' | 'f' | null) => {
      const x = inUnits(r, m, t)
      return [x.ingredients[0].quantity, ...x.steps]
    }
    expect(shown('en', 'c')).toEqual(['500 mL', 'Heat the oven to 190 °C.', 'Bake at 180 °C.'])
    expect(shown('en', 'f')).toEqual(['500 mL', 'Heat the oven to 375°F.', 'Bake at 350 °F.'])
    expect(shown(null, 'f')).toEqual(['2 cups', 'Heat the oven to 375°F.', 'Bake at 350 °F.'])
    expect(shown(null, null)).toEqual(['2 cups', 'Heat the oven to 375°F.', 'Bake at 180 °C.'])
  })

  it('the food-safety temperature, the chosen unit first', () => {
    expect(safeTemperature('poultry', 'c')).toBe('74\u00a0°C (165\u00a0°F)')
    expect(safeTemperature('pork', 'f')).toBe('160\u00a0°F (71\u00a0°C)')
    expect(inUnit(74, 'f')).toBe('165\u00a0°F')
  })
})

describe('temperature: the setting and the recipe card', () => {
  const chops = fakeRecipe({
    title: 'Chops',
    ingredients: [{ name: 'Pork chops', quantity: '4', status: 'missing', itemId: null }],
    steps: ['Heat the oven to 200 °C.', 'Cook to an internal temperature of 63 °C.'],
  })

  function withChops(units: 'metric' | 'imperial' = 'metric') {
    const fake = createFakeServices({ signedIn: true, household: true })
    fake.state.profile = { ...fake.state.profile!, units }
    fake.state.savedRecipes = [{ id: 's1', recipe: chops, starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    return fake
  }

  it('follows the units until chosen, then is chosen in Settings and said in the menu', async () => {
    renderApp(withChops().services, '/more')
    fireEvent.click(await screen.findByRole('link', { name: /Language, color and units English · Orange · Metric · °C/ }))
    const group = await screen.findByRole('radiogroup', { name: 'Cooking temperatures' })
    expect(within(group).getByRole('radio', { name: 'Celsius (°C)' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(within(group).getByRole('radio', { name: 'Fahrenheit (°F)' }))
    expect(within(group).getByRole('radio', { name: 'Fahrenheit (°F)' })).toHaveAttribute('aria-checked', 'true')
    expect(localStorage.getItem('temperature')).toBe('f')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('link', { name: /Language, color and units English · Orange · Metric · °F/ })).toBeInTheDocument()
  })

  it('an imperial person sees °F without choosing', async () => {
    renderApp(withChops('imperial').services, '/more')
    fireEvent.click(await screen.findByRole('link', { name: /Language, color and units/ }))
    const group = await screen.findByRole('radiogroup', { name: 'Cooking temperatures' })
    expect(within(group).getByRole('radio', { name: 'Fahrenheit (°F)' })).toHaveAttribute('aria-checked', 'true')
  })

  it('°F chosen: the steps, the safety note and cooking mode in °F; the switch shows them as written', async () => {
    saveTemperature('f')
    renderApp(withChops().services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    const card = screen.getByRole('article', { name: 'Chops' })
    expect(within(card).getByText('Heat the oven to 400 °F.')).toBeInTheDocument()
    expect(within(card).getByText('Cook to an internal temperature of 145 °F.')).toBeInTheDocument()
    expect(within(card).getByText(/^Pork: Health Canada recommends 160 °F \(71 °C\)/)).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'Original units' }))
    expect(within(card).getByText('Heat the oven to 200 °C.')).toBeInTheDocument()
    // Only temperatures change here: the switch says which unit it gives.
    fireEvent.click(within(card).getByRole('button', { name: 'In °F' }))
    expect(within(card).getByText('Heat the oven to 400 °F.')).toBeInTheDocument()

    fireEvent.click(within(card).getByRole('button', { name: 'Cooking mode' }))
    const cooking = await screen.findByRole('dialog')
    expect(within(cooking).getByText('Heat the oven to 400 °F.')).toBeInTheDocument()
    expect(within(cooking).getByText(/^Pork: Health Canada recommends 160 °F \(71 °C\)/)).toBeInTheDocument()
    // The saved recipe stays as written.
    expect(chops.steps[0]).toBe('Heat the oven to 200 °C.')
  })

  it('°C (the default for metric): as before, no switch for a recipe already in °C; French too', async () => {
    renderApp(withChops().services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    const card = screen.getByRole('article', { name: 'Chops' })
    expect(within(card).getByText('Heat the oven to 200 °C.')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Original units' })).not.toBeInTheDocument()
    expect(within(card).getByText(/^Pork: Health Canada recommends 71 °C \(160 °F\)/)).toBeInTheDocument()
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(within(card).getByText(/^Porc : Santé Canada recommande 71 °C \(160 °F\)/)).toBeInTheDocument()
  })
})
