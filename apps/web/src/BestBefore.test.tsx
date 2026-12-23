import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from './i18n'
import { ExpiryLabel } from './components/ExpiryLabel'
import { datedOn, worthACheck, type DatedFood } from './lib/bestBefore'
import { todayIso } from './lib/inventory'
import type { InventoryItem } from './services/types'
import { createFakeServices } from './test/fakeServices'
import { renderApp } from './test/render'

const on = (days: number) => {
  const d = new Date()
  return todayIso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12))
}
const food = (name: string, category: DatedFood['category'], more: Partial<DatedFood> = {}): DatedFood => ({ name, canonicalName: null, category, location: 'pantry', openedOn: null, expiresOn: on(-5), quantity: 1, unit: null, ...more })

afterEach(() => act(() => i18n.changeLanguage('en')))

describe('past a best-before date', () => {
  const soft: [DatedFood['category'], string[]][] = [
    ['grains', ['Pâtes', 'Spaghetti', 'Spaghettis de blé entier', 'Riz basmati', 'White rice', 'Farine tout usage', 'All-purpose flour', 'Quinoa rouge', 'Rolled oats', 'Flocons d’avoine', 'Gruau', 'Céréales', 'Lentilles vertes', 'Split peas', 'Pois cassés', 'Rice crackers', 'Tortilla chips', 'Basmati rice', 'Haricots noirs secs']],
    ['canned', ['Pois chiches', 'Canned tomatoes', 'Tomates', 'Tomates broyées', 'Tomates en dés 796 ml', 'Maïs', 'Green beans', 'Kidney beans', 'Pêches', 'Ananas en tranches']],
    ['condiments', ['Ketchup', 'Moutarde jaune', 'Soy sauce', 'Sauce soya', 'Beurre d’arachide', 'Miel', 'Sirop d’érable', 'Vinaigre blanc', 'Cassonade', 'Black pepper', 'Poudre à pâte', 'Sel de mer', 'Icing sugar', 'Sucre à glacer']],
    ['snacks', ['Croustilles', 'Tortilla chips', 'Craquelins', 'Chocolate chip cookies', 'Biscuits', 'Bretzels', 'Popcorn', 'Granola']],
    ['beverages', ['Thé', 'THÉ VERT', 'Thé vert', 'Green tea', 'Café moulu', 'Cola']],
  ]
  it.each(soft.flatMap(([category, names]) => names.map((n) => food(n, category))))('$name ($category): worth a check', (f) => expect(worthACheck(f)).toBe(true))

  // Found by a review: each of these once got the softer words (2026-12-23). In any category.
  const strong = [
    // A real expiry date, by law, and food for babies.
    'Infant formula', 'Préparation pour nourrissons', 'Préparation infantile', 'Lait infantile', 'Enfamil', 'Enfagrow', 'Good Start', 'Bon Départ', 'Nutramigen', 'Pablum', 'Similac', 'PediaSure',
    'Purée pour bébé', 'Céréales pour bébés', 'Baby cereal', 'Céréales Gerber', 'Céréales Milupa', 'Biscuits de dentition', 'Mum-Mums', 'Oatmeal & banana',
    'Ensure vanille', 'Boost', 'Substitut de repas', 'Meal replacements', 'Suppléments nutritifs', 'Diète liquide', 'Boisson nutritive', 'Isosource', 'Carnation Breakfast',
    // In oil: botulism.
    'Garlic in oil', 'Garlic olive oil', 'Ail haché dans l’huile', 'Huile à l’ail', 'Huile d’olive à l’ail', 'Huile au basilic', 'Herbs in oil', 'Champignons dans l’huile', 'Tomates séchées dans l’huile', 'Feta in oil', 'Pesto',
    // Cooked, or fresh.
    'Riz frit', 'Fried rice', 'Quinoa cuit', 'Cooked quinoa', 'Quinoa salad', 'Salade de couscous', 'Overnight oats', 'Gruau de nuit', 'Riz de la veille', 'Leftover rice', 'Restes de soupe', 'Riz au poulet', 'Rice pudding', 'Riz au lait',
    'Pâtes fraîches', 'Ravioli frais', 'Tortellini', 'Gnocchi', 'Pizza dough', 'Cookie dough', 'Pâte à biscuits crue', 'Pain', 'Houmous', 'Jus de carotte frais', 'Jus d’orange', 'Smoothie', 'Kombucha', 'Thé glacé',
    // Meat, fish, dairy or tofu, filed under something that keeps.
    'Pâté', 'Pate', 'Pâté de foie', 'Cretons', 'Rillettes', 'Foie gras', 'Smoked salmon', 'Truite fumée', 'Tourtière', 'Tofu', 'Pepperoni', 'Salami', 'Saucisson', 'Jerky', 'Viande séchée', 'Thon', 'Canned tuna', 'Spam',
    'Lait', 'Lait UHT', 'Lait de coco', 'Lait évaporé', 'Crème', 'Eggnog', 'Kéfir', 'Fromage', 'Cheese crackers and cheese', 'Cream cheese', 'Boursin', 'Beurre', 'Tzatziki', 'Aïoli', 'Mayonnaise', 'Sauce Alfredo', 'Œufs marinés',
    // Put up at home.
    'Haricots en conserve maison', 'Homemade salsa', 'Conserves de maman', 'Orignal en conserve', 'Canned moose', 'Homecanned beans', 'Pots Mason', 'Marinades de grand-mère', 'Mom’s ketchup', 'Moutarde de grand-maman',
    // Second review: dough, two foods in one name, baby cereal, drinks that replace a meal, bread.
    'Pâte', 'Pâte à biscuits', 'Pâte à biscuits au chocolat', 'PÂTE À PIZZA', 'Pâte de haricots', 'Pate en conserve', 'Pate en boîte', 'PATE 100 G', 'Pates en conserve',
    'Céréales de riz', 'Rice cereal', 'Céréales d’avoine', 'Oatmeal cereal', 'Barley cereal', 'Céréales de blé', 'Wheat cereal', 'Instant cereal', 'Dry cereal', 'Oat original', 'Rice original',
    'Riz et haricots rouges', 'Rice and beans', 'Pâtes et pois chiches', 'Riz à la tomate', 'Riz tomate', 'Riz sauce soya', 'Rice with corn',
    'Flour tortillas', 'Tortillas de farine', 'Tortillas', 'Pommes de terre au sel', 'The potatoes', 'Potatoes', 'Chocolate icing', 'Glaçage au chocolat',
    'Ketchup vert', 'Green ketchup', 'Haricots verts au vinaigre',
    // Says nothing.
    'Conserves', 'Sauce', 'Something', '', '540 ml',
  ]
  const keeping = ['grains', 'canned', 'condiments', 'snacks', 'beverages'] as const
  it.each(strong)('“%s”: the strong warning stays, whatever it is filed under', (name) => {
    expect(keeping.filter((c) => worthACheck(food(name, c)))).toEqual([])
  })

  it('the place, the category, an opened package and half a can decide too', () => {
    expect(worthACheck(food('Pâtes', 'grains'))).toBe(true)
    for (const c of ['produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'frozen', 'leftovers', 'other'] as const) expect(worthACheck(food('Pâtes', c))).toBe(false)
    expect(worthACheck(food('Pâtes', 'grains', { location: 'fridge' }))).toBe(false)
    expect(worthACheck(food('Pâtes', 'grains', { location: 'freezer' }))).toBe(false)
    expect(worthACheck(food('Pâtes', 'grains', { openedOn: on(-30) }))).toBe(false)
    expect(worthACheck(food('Pois chiches', 'canned', { quantity: 0.5, unit: 'can' }))).toBe(false)
    expect(worthACheck(food('Farine', 'grains', { quantity: 1.5, unit: 'kg' }))).toBe(true)
    // Fresh vegetables are only food that keeps in a can.
    expect(worthACheck(food('Tomates', 'condiments'))).toBe(false)
  })

  it('both names count: the AI’s simple one can hide what matters, and the other way around', () => {
    expect(worthACheck(food('Riz', 'grains', { canonicalName: 'rice' }))).toBe(true)
    expect(worthACheck(food('Ail dans l’huile', 'condiments', { canonicalName: 'olive oil' }))).toBe(false)
    expect(worthACheck(food('Houmous', 'canned', { canonicalName: 'chickpeas' }))).toBe(false)
    expect(worthACheck(food('Haricots', 'canned', { canonicalName: 'homemade beans' }))).toBe(false)
  })

  it('vegetables in jars, green beans out of a can, and drinks that are not tea or coffee stay strong', () => {
    for (const unit of ['jar', 'jars', 'pot', 'pots', 'bocal', 'bocaux', 'Mason', 'pot Mason', 'jarre', 'verre', 'contenant']) expect(worthACheck(food('Haricots verts', 'canned', { quantity: 4, unit }))).toBe(false)
    for (const unit of ['can', 'conserves', 'boîtes', 'ml', 'g', null]) expect(worthACheck(food('Haricots verts', 'canned', { quantity: 4, unit }))).toBe(true)
    for (const name of ['Green whole beans', 'Beans, green', 'Haricots entiers verts']) expect(worthACheck(food(name, 'grains'))).toBe(false)
    expect(worthACheck(food('Moutarde', 'condiments', { quantity: 1, unit: 'pot' }))).toBe(true)
    expect(worthACheck(food('Haricots verts', 'grains'))).toBe(false)
    for (const name of ['Chocolate', 'Avoine nature', 'Riz', 'Vinegar']) expect(worthACheck(food(name, 'beverages'))).toBe(false)
    expect(worthACheck(food('The', 'beverages'))).toBe(false)
    // An accent typed as two characters, and pasta in capitals.
    expect(worthACheck(food('Pâtes'.normalize('NFD'), 'grains'))).toBe(true)
    expect(worthACheck(food('Pâte à biscuits'.normalize('NFD'), 'grains'))).toBe(false)
    expect(worthACheck(food('PÂTES', 'grains'))).toBe(true)
  })

  it('only once the date is past', () => {
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: on(0) }))).toBe(false)
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: on(-1) }))).toBe(true)
    expect(worthACheck(food('Spaghetti', 'grains', { expiresOn: null }))).toBe(false)
  })

  it('says it in both languages, and keeps “Maybe gone bad” for the rest', async () => {
    const said = (f: DatedFood) => {
      const { container, unmount } = render(<ExpiryLabel item={f} />)
      const text = container.textContent
      unmount()
      return text
    }
    expect(said(food('Spaghetti', 'grains', { expiresOn: on(-1) }))).toBe('Best before passed (1 day ago): check it')
    expect(said(food('Spaghetti', 'grains'))).toBe('Best before passed (5 days ago): check it')
    expect(said(food('Ground beef', 'meat', { location: 'fridge' }))).toBe('Maybe gone bad (5 days past)')
    await act(() => i18n.changeLanguage('fr-CA'))
    expect(said(food('Spaghetti', 'grains'))).toBe('Meilleur avant dépassé de 5 jours\u00a0: à vérifier')
    expect(said(food('Bœuf haché', 'meat', { location: 'fridge' }))).toBe('Peut-être gâté (dépassé de 5 jours)')
  })

  it('two foods with the same date: the strong warning wins', () => {
    const dry = food('Pasta', 'grains') as InventoryItem
    const fresh = food('Pasta', 'grains', { location: 'fridge' }) as InventoryItem
    expect(datedOn([dry, fresh], on(-5))).toBe(fresh)
    expect(datedOn([dry], on(-5))).toBe(dry)
  })

  it('its page says what to look at, and a swollen can is thrown out', async () => {
    const items = [
      { name: 'Pois chiches', category: 'canned' as const, location: 'pantry' as const, expiresOn: on(-5) },
      { name: 'Ground beef', category: 'meat' as const, location: 'fridge' as const, expiresOn: on(-5) },
    ]
    const fake = createFakeServices({ signedIn: true, household: true, items })
    const { unmount } = renderApp(fake.services, `/inventory/${fake.state.items[0].id}`)
    expect(await screen.findByLabelText('Expiry date')).toHaveAccessibleDescription(/^Throw it out without tasting if the package is swollen/)
    unmount()
    renderApp(fake.services, `/inventory/${fake.state.items[1].id}`)
    expect(await screen.findByLabelText('Expiry date')).not.toHaveAccessibleDescription(/still good/)
  })

  it('its page follows what is typed, before it is saved', async () => {
    const items = [{ name: 'Crackers', canonicalName: 'crackers', category: 'snacks' as const, location: 'pantry' as const, expiresOn: on(-5) }]
    const fake = createFakeServices({ signedIn: true, household: true, items })
    renderApp(fake.services, `/inventory/${fake.state.items[0].id}`)
    const date = await screen.findByLabelText('Expiry date')
    const name = screen.getByLabelText('Name')
    expect(date).toHaveAccessibleDescription(/still good/)
    fireEvent.change(name, { target: { value: 'Garlic in oil' } })
    expect(date).not.toHaveAccessibleDescription(/still good/)
    fireEvent.change(name, { target: { value: 'Pretzels' } })
    expect(date).toHaveAccessibleDescription(/still good/)
    // On the way to 2027.
    fireEvent.change(date, { target: { value: '0202-05-05' } })
    expect(date).not.toHaveAccessibleDescription(/still good/)
  })
})
