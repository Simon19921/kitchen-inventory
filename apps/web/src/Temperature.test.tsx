import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import i18n from './i18n'
import { timersIn } from './lib/cookTimers'
import { inUnits, metricText, toMetric } from './lib/metric'
import { safeTemperature } from './lib/safeTemp'
import { celsiusText, fahrenheitText, inUnit, temperatureTexts, toFahrenheit } from './lib/temperature'
import { saveTemperature } from './state/temperature'
import { createFakeServices, fakeRecipe } from './test/fakeServices'
import { openMore } from './test/more'
import { renderApp } from './test/render'

beforeEach(async () => {
  localStorage.clear()
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
  await act(() => i18n.changeLanguage('en'))
})

describe('temperature: °C as °F', () => {
  it('to the exact degree, and in a step about an oven to the nearest 25 °F, as American ovens are set', () => {
    expect(fahrenheitText('Bake at 180 °C for 30 minutes.')).toBe('Bake at 350 °F for 30 minutes.')
    expect(fahrenheitText('Preheat the oven to 200°C.')).toBe('Preheat the oven to 400 °F.')
    expect(fahrenheitText('Bake at 220C')).toBe('Bake at 425 °F')
    expect(fahrenheitText('Cuire au four à 190 degrés C')).toBe('Cuire au four à 375 °F')
    expect(fahrenheitText('Roast at 160-170 °C')).toBe('Roast at 325-350 °F')
    expect(fahrenheitText('180 degrés Celsius au four')).toBe('350 °F au four')
    // Candy, jam and frying are read on a thermometer: the exact degree.
    expect(fahrenheitText('Cook the syrup to 114 °C.')).toBe('Cook the syrup to 237 °F.')
    expect(fahrenheitText('Jam sets at 104 °C.')).toBe('Jam sets at 219 °F.')
    expect(fahrenheitText('Cuire le sirop à 115 °C.')).toBe('Cuire le sirop à 239 °F.')
    expect(fahrenheitText('Heat the oil to 180 °C.')).toBe('Heat the oil to 356 °F.')
    // Oven words in their other senses, and a jam or syrup under 135 °C even in an oven step.
    expect(fahrenheitText('Cook to 114 °C, then pour into the prepared baking dish.')).toBe('Cook to 237 °F, then pour into the prepared baking dish.')
    expect(fahrenheitText('Boil for four minutes, until 115 °C.')).toBe('Boil for four minutes, until 239 °F.')
    expect(fahrenheitText('Add the roasted nuts at 115 °C.')).toBe('Add the roasted nuts at 239 °F.')
    expect(fahrenheitText('Dry the meringues in the oven at 120 °C.')).toBe('Dry the meringues in the oven at 248 °F.')
    expect(fahrenheitText('Bake 1 h 30 at 180 °C.\nCook the syrup to 114 °C.')).toBe('Bake 1 h 30 at 350 °F.\nCook the syrup to 237 °F.')
    expect(fahrenheitText('Cook the pork to 71 °C.')).toBe('Cook the pork to 160 °F.')
    expect(fahrenheitText('Poultry to 74 °C, a whole bird 82 °C')).toBe('Poultry to 165 °F, a whole bird 180 °F')
    expect(fahrenheitText('Boil (100 °C)')).toBe('Boil (212 °F)')
    expect(fahrenheitText('Chill to 4 °C')).toBe('Chill to 39 °F')
    expect([63, 70, 71, 74, 77, 82].map((c) => toFahrenheit(c))).toEqual([145, 158, 160, 165, 171, 180])
    expect(toFahrenheit(180, true)).toBe(350)
  })

  it('ranges: both ends, whatever joins them', () => {
    expect(fahrenheitText('Water at 41-46 °C')).toBe('Water at 106-115 °F')
    expect(fahrenheitText('180 ou 200 °C au four')).toBe('350 ou 400 °F au four')
    expect(fahrenheitText('Réchauffer l’eau entre 40 et 45 °C')).toBe('Réchauffer l’eau entre 104 et 113 °F')
    expect(fahrenheitText('between 71 and 74 °C')).toBe('between 160 and 165 °F')
    expect(fahrenheitText('5 à 10 °C')).toBe('41 à 50 °F')
    expect(fahrenheitText('Keep out of 4 to 60 °C')).toBe('Keep out of 39 to 140 °F')
    expect(fahrenheitText('62.5 to 65 °C')).toBe('145 to 149 °F')
    expect(fahrenheitText('180/160 °C in the oven')).toBe('350/325 °F in the oven')
    expect(celsiusText('between 325 and 350 °F')).toBe('between 160 and 180 °C')
    // Two oven temperatures far apart are both converted.
    expect(celsiusText('Start at 500°F, then from 500°F to 325°F')).toBe('Start at 260 °C, then from 260 to 160 °C')
    expect(celsiusText('from 450 to 250 °F')).toBe('from 230 to 120 °C')
    expect(fahrenheitText('Baisser le four de 240 à 150 °C')).toBe('Baisser le four de 475 à 300 °F')
    // A step number is not a clock.
    expect(celsiusText('Step 2: 160 to 165 °F')).toBe('Step 2: 71 to 74 °C')
    expect(fahrenheitText('Step 1: 71 to 74 °C')).toBe('Step 1: 160 to 165 °F')
  })

  it('a French time before a temperature stays a time, and its timer the same', () => {
    const steps: [string, string][] = [
      ['Rôtir le poulet 1 h 45 à 180 °C.', 'Rôtir le poulet 1 h 45 à 350 °F.'],
      ['Cuire 1h30 à 180 °C.', 'Cuire 1h30 à 356 °F.'],
      ['Cuire 1 heure 30 à 160 °C.', 'Cuire 1 heure 30 à 320 °F.'],
      ['Cuire 1 h 30 à 90 °C.', 'Cuire 1 h 30 à 194 °F.'],
      ['Cuire 45 à 180 °C au four.', 'Cuire 45 à 350 °F au four.'],
      ['Rôtir le poulet 1H45 à 120 °C.', 'Rôtir le poulet 1H45 à 248 °F.'],
      ['Cuire 1H30 à 90 °C.', 'Cuire 1H30 à 194 °F.'],
      ['Cuire 1 Heure 45 à 120 °C.', 'Cuire 1 Heure 45 à 248 °F.'],
      ['Cuire 1 heure et 45 à 120 °C.', 'Cuire 1 heure et 45 à 248 °F.'],
      ['Cuire 1 h. 45 à 120 °C.', 'Cuire 1 h. 45 à 248 °F.'],
      ['Cuire la dinde 1 h 1/2 à 80 °C.', 'Cuire la dinde 1 h 1/2 à 176 °F.'],
      ['Cuire 1 heure 1/2 à 74 °C.', 'Cuire 1 heure 1/2 à 165 °F.'],
      ['Cuire 3 h 1/2 à 80 °C.', 'Cuire 3 h 1/2 à 176 °F.'],
    ]
    for (const [c, f] of steps) {
      expect(fahrenheitText(c)).toBe(f)
      expect(timersIn(f)).toEqual(timersIn(c))
    }
    expect(celsiusText('Bake 1 h 45 à 350 °F')).toBe('Bake 1 h 45 à 180 °C')
    expect(fahrenheitText('Cuire une heure 45 à 120 °C.')).toBe('Cuire une heure 45 à 248 °F.')
    expect(fahrenheitText('Cuire 1 hre 45 à 120 °C.')).toBe('Cuire 1 hre 45 à 248 °F.')
    expect(celsiusText('Cuire 1H45 à 190 °F.')).toBe('Cuire 1H45 à 88 °C.')
    expect(timersIn('Cuire 1H45 à 88 °C.')).toEqual(timersIn('Cuire 1H45 à 190 °F.'))
  })

  it('leaves alone what is not a cooking temperature, or already gives °F', () => {
    for (const s of ['Bake at 180 °C (350 °F).', '350 °F (180 °C)', 'Cut in 2 cm pieces.', 'Rest 20 C', 'Freeze at -18 °C', 'Freeze at –18 °C', 'Congeler à moins 18 °C', 'Freeze at minus 18 °C', '2 c. à soupe', '1 cup (250 mL) milk', 'Mix.']) {
      expect(fahrenheitText(s)).toBe(s)
    }
    expect(fahrenheitText('Garder à moins de 4 °C')).toBe('Garder à moins de 39 °F')
    expect(fahrenheitText('Cuire le poulet à au moins 74 °C.')).toBe('Cuire le poulet à au moins 165 °F.')
    expect(fahrenheitText('180 °C (356.0 °F)')).toBe('180 °C (356.0 °F)')
    expect(celsiusText('350 °F (176.7 °C)')).toBe('350 °F (176.7 °C)')
    // After a metric amount in brackets, as the metric card did: the list gets the same text as before.
    expect(metricText('1 cup (110°F)', 'en')).toBe('250 mL (110°F)')
    // The same temperature in both units, joined by a slash.
    expect(celsiusText('Bake at 180°/350°F')).toBe('Bake at 180°/350°F')
    expect(celsiusText('180/350 °F')).toBe('180/350 °F')
    expect(fahrenheitText('350/180 °C')).toBe('350/180 °C')
  })

  it('a temperature with no unit leaves the whole recipe’s temperatures as written', () => {
    // 180° next to 425 °F would read as 180 °F: an oven about 100 °C too cool.
    const one = 'Rôtir le poulet 15 min à 220 °C, puis baisser à 180° et cuire 1 h.'
    expect(temperatureTexts([one], 'f')).toEqual([one])
    const two = ['Rôtir 15 min à 220 °C.', 'Baisser à 180 degrés et cuire 1 h.']
    expect(temperatureTexts(two, 'f')).toEqual(two)
    expect(temperatureTexts(['Bake at 400 °F, then 350°.'], 'c')).toEqual(['Bake at 400 °F, then 350°.'])
    // An angle is not a temperature, and a range gives its unit at its end.
    expect(temperatureTexts(['Rotate the pan 180° halfway.', 'Bake at 180 °C.'], 'f')).toEqual(['Rotate the pan 180° halfway.', 'Bake at 350 °F.'])
    expect(temperatureTexts(['Bake at 180° à 200 °C.'], 'f')).toEqual(['Bake at 350 à 400 °F.'])
    const r = fakeRecipe({ steps: two })
    expect(inUnits(r, 'en', 'f').steps).toEqual(two)
    // Oven words that look like an angle, no degree sign, two digits, in one step or in the tip.
    for (const texts of [
      ['Roast the chicken 15 min at 220 °C, then turn the oven down to 180° and cook 1 h.'],
      ['Rôtir 15 min à 220 °C, puis baisser le four à chaleur tournante à 180°.'],
      ['Rotate the chicken and reduce to 180°, after 15 min at 220 °C.'],
      ['Rôtir le poulet 15 min à 220 °C, puis baisser à 180 et cuire 1 h.'],
      ['Roast 15 min at 220 °C, then reduce to 180 for 1 h.'],
      ['Rôtir 15 min à 220 °C.', 'Baisser à 180.'],
      ['Rôtir 15 min à 220 °C, baisser à 180° - 45 min.'],
      ['Rôtir à 190 °C jusqu’à ce que le poulet atteigne 74°.'],
      ['Rôtir au four 20 min à 220 °C, puis 90°.'],
      // Any number from 100 with no unit after it, whatever the words around it.
      ['Rôtir le poulet 15 min à 220 °C, puis baisser à 180 durant 1 h.'],
      ['Rôtir 15 min à 220 °C.', 'Puis baisser à 180 durant 1 h.'],
      ['Rôtir 15 min à 220 °C, baisser à 180 jusqu’à cuisson complète.'],
      ['Rôtir 15 min à 220 °C, puis 180 pendant 1 h.'],
      ['Rôtir 15 min à 220 °C, baisser à 160-170 et cuire 1 h.'],
      ['Roast 15 min at 220 °C, then 180 for 1 h.'],
      ['Roast 15 min at 220 °C, reduce to 180 (fan) for 1 h.'],
      ['Rôtir à 220 °C, à 180 environ 45 min.'],
      ['Roast at 220 °C, turn the oven down to 180 fan for 1 h.'],
      // Words that look like units, a time after a dash, an action after the angle word.
      ['Rôtir le poulet à 220 °C, puis baisser à 180 s’il brunit trop vite et cuire 1 h.'],
      ['Roast the chicken 15 min at 220 °C, then 1 h at 180 in the middle of the oven.'],
      ['Roast at 220 °C, then 180 in a fan oven.'],
      ["Rôtir à 220 °C, 180 c'est mieux."],
      ['Rôtir à 220 °C, puis baisser à 180 - 45 min.'],
      ['Rôtir à 220 °C, puis baisser à 180 – 1 h.'],
      ['Rôtir à 220 °C, baisser à 180 et 20 minutes plus tard arroser.'],
      ['Roast at 220 °C; rotate it, then 180° for 1 h.'],
      // British fan ovens, a falling "range" that is a time, punctuation after the angle word.
      ['Roast the chicken at 200°C/180 fan for 1 h 20.'],
      ['Roast at 200C/180 fan.'],
      ['Rôtir à 200 °C/180 chaleur tournante.'],
      ['Rôtir le poulet 20 min à 220 °C, puis baisser à 180 - 120 min.'],
      ['Rôtir à 220 °C,180 pendant 1 h.'],
      ['Roast the chicken 15 min at 220 °C; rotate it; 180° for 1 h.'],
      ['Rôtir le poulet 15 min à 220 °C; pivoter le plat; 180° pendant 1 h.'],
      ['Roast at 220 °C. Rotate the chicken (180° for 1 h).'],
      ['Roast at 220 °C, rotate the chicken - 180° for 1 h.'],
      // The oven in another step says a two-digit "74°" is heat; "à cœur" as "a coeur".
      ['Rôtir à 190 °C.', 'Vérifier que le poulet est à 74° à cœur.'],
      ['Rôtir au four à 220 °C 15 min.', 'Baisser à 90° et cuire 3 h.'],
    ]) {
      expect(temperatureTexts(texts, 'f')).toEqual(texts)
    }
    expect(inUnits(fakeRecipe({ steps: ['Bake at 200 °C.'], tip: 'Then lower to 180°.' }), null, 'f').steps).toEqual(['Bake at 200 °C.'])
    // Still converted: a range, two oven temperatures, amounts after "à", a cut at 45°.
    expect(temperatureTexts(['Baisser le four de 240 à 150 °C.'], 'f')).toEqual(['Baisser le four de 475 à 300 °F.'])
    expect(temperatureTexts(['Verser à 250 mL.', 'Cuire à 180 °C au four.'], 'f')).toEqual(['Verser à 250 mL.', 'Cuire à 350 °F au four.'])
    expect(temperatureTexts(['Tailler les carottes à 45°.', 'Cuire à 180 °C au four.'], 'f')).toEqual(['Tailler les carottes à 45°.', 'Cuire à 350 °F au four.'])
    expect(temperatureTexts(['Add 454 g of pork.', 'Cook 120 minutes at 160 °C.'], 'f')).toEqual(['Add 454 g of pork.', 'Cook 120 minutes at 320 °F.'])
    expect(temperatureTexts(['Cook 100 to 120 minutes at 160 °C.'], 'f')).toEqual(['Cook 100 to 120 minutes at 320 °F.'])
    expect(temperatureTexts(['Cook 120-150 minutes at 160 °C.'], 'f')).toEqual(['Cook 120-150 minutes at 320 °F.'])
    expect(temperatureTexts(['Mix 200/250 g of flour.', 'Bake at 180 °C.'], 'f')).toEqual(['Mix 200/250 g of flour.', 'Bake at 350 °F.'])
    // A three-digit low end after an hour is a temperature, not minutes.
    expect(fahrenheitText('Cuire 1 h 160 à 170 °C au four.')).toBe('Cuire 1 h 325 à 350 °F au four.')
    expect(temperatureTexts(['Ajouter 1000 mL.', 'Cuire à 180 °C au four.'], 'f')).toEqual(['Ajouter 1000 mL.', 'Cuire à 350 °F au four.'])
    // The household's note is never converted, but a "180" in it keeps the steps as written.
    const noted = fakeRecipe({ steps: ['Bake at 200 °C.'], note: 'Mieux à 180 pendant 1 h' })
    expect(inUnits(noted, null, 'f')).toMatchObject({ steps: ['Bake at 200 °C.'], note: 'Mieux à 180 pendant 1 h' })
    expect(temperatureTexts(['180/160 °C in the oven'], 'f')).toEqual(['350/325 °F in the oven'])
    // Towards °C, a number with no sign doesn't stop the conversion ("makes 100" would otherwise).
    expect(temperatureTexts(['Makes 100 cookies.', 'Bake at 350°F.'], 'c')).toEqual(['Makes 100 cookies.', 'Bake at 180 °C.'])
    expect(inUnits(fakeRecipe({ steps: ['Bake at 200 °C.'], tip: 'Serve at 60 °C.' }), null, 'f').tip).toBe('Serve at 140 °F.')
  })

  it('°F as °C, as the metric card did', () => {
    expect(celsiusText('Bake at 350°F for 30 minutes.')).toBe('Bake at 180 °C for 30 minutes.')
    expect(celsiusText('Cook to 145 °F.')).toBe('Cook to 63 °C.')
    expect(celsiusText('350 degrees Fahrenheit')).toBe('180 °C')
    expect(celsiusText('165 °F (74 °C)')).toBe('165 °F (74 °C)')
    expect(metricText('Bake 1 cup at 350°F', 'en', false)).toBe('Bake 250 mL at 350°F')
  })

  it('steps in the chosen unit; amounts only by the units, as the week plan and every phone give them', () => {
    const r = fakeRecipe({
      ingredients: [
        { name: 'Milk', quantity: '2 cups', status: 'missing', itemId: null },
        { name: 'Water', quantity: '250 mL (110°F)', status: 'missing', itemId: null },
        { name: 'Cream', quantity: '1 cup (45 °C)', status: 'missing', itemId: null },
      ],
      steps: ['Heat the oven to 375°F.', 'Bake at 180 °C.'],
    })
    const shown = (m: 'en' | null, t: 'c' | 'f' | null) => {
      const x = inUnits(r, m, t)
      return [...x.ingredients.map((g) => g.quantity), ...x.steps]
    }
    expect(shown('en', 'c')).toEqual(['500 mL', '250 mL (110°F)', '1 cup (45 °C)', 'Heat the oven to 190 °C.', 'Bake at 180 °C.'])
    expect(shown('en', 'f')).toEqual(['500 mL', '250 mL (110°F)', '1 cup (45 °C)', 'Heat the oven to 375°F.', 'Bake at 350 °F.'])
    expect(shown(null, 'f')).toEqual(['2 cups', '250 mL (110°F)', '1 cup (45 °C)', 'Heat the oven to 375°F.', 'Bake at 350 °F.'])
    expect(shown(null, null)).toEqual(['2 cups', '250 mL (110°F)', '1 cup (45 °C)', 'Heat the oven to 375°F.', 'Bake at 180 °C.'])
    for (const t of ['c', 'f', null] as const) expect(inUnits(r, 'en', t).ingredients).toEqual(toMetric(r, 'en').ingredients)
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

  it('°F chosen: the missing items go to the list in the amount the week plan gives (no line twice)', async () => {
    saveTemperature('f')
    const fake = withChops()
    fake.state.savedRecipes = [{ id: 's1', recipe: { ...chops, ingredients: [{ name: 'Water', quantity: '250 mL (110°F)', status: 'missing', itemId: null }] }, starred: false, createdAt: '2026-12-01T00:00:00Z' }]
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    const card = screen.getByRole('article', { name: 'Chops' })
    expect(within(card).getByText('Heat the oven to 400 °F.')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: /^Add 1 to list/ }))
    await waitFor(() => expect(fake.state.shoppingItems.map((i) => [i.name, i.quantity])).toEqual([['Water', '250 mL (110°F)']]))
  })

  it('Chef Popote’s answer in the chosen unit', async () => {
    saveTemperature('f')
    const fake = withChops()
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    const card = screen.getByRole('article', { name: 'Chops' })
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Ask Chef Popote' }))
    const panel = within(card).getByRole('region', { name: 'A question for Chef Popote' })
    fake.state.askAnswers = ['Yes: cook the chops to 71 °C inside.']
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Your question' }), { target: { value: 'Can I grill them?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }))
    expect(await within(panel).findByText('Yes: cook the chops to 160 °F inside.')).toBeInTheDocument()
    // Asked for the other unit: the answer as written.
    fake.state.askAnswers = ['200 °C is about 400 °F.']
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Another question' }), { target: { value: 'My oven is in Celsius: what is 400 °F?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }))
    expect(await within(panel).findByText('200 °C is about 400 °F.')).toBeInTheDocument()
    // "C’est" is French, not the letter C.
    fake.state.askAnswers = ['Oui, à 71 °C à cœur.']
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Another question' }), { target: { value: 'C’est cuit à quelle température ?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }))
    expect(await within(panel).findByText('Oui, à 160 °F à cœur.')).toBeInTheDocument()
  })

  it('a metric person asking for Fahrenheit gets the number asked for', async () => {
    const fake = withChops()
    renderApp(fake.services, '/recipes/saved')
    fireEvent.click(await screen.findByRole('button', { name: /^Chops/ }))
    const card = screen.getByRole('article', { name: 'Chops' })
    openMore(card)
    fireEvent.click(within(card).getByRole('button', { name: 'Ask Chef Popote' }))
    const panel = within(card).getByRole('region', { name: 'A question for Chef Popote' })
    fake.state.askAnswers = ['Set it to 400 °F.']
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Your question' }), { target: { value: 'My oven is in Fahrenheit, what do I set it to?' } })
    fireEvent.click(within(panel).getByRole('button', { name: 'Ask' }))
    expect(await within(panel).findByText('Set it to 400 °F.')).toBeInTheDocument()
  })
})
