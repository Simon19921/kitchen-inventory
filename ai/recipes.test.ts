import { describe, expect, it } from 'vitest'
import { droppedRecipes, looksLike, scoreRecipes, thaws, type RecipeCase } from './recipes.ts'
import type { Recipe } from '../supabase/functions/_shared/ai/recipes/normalize.ts'

const recipe = (p: Partial<Recipe> = {}): Recipe => ({
  title: 'Chicken and rice',
  mealType: 'supper',
  minutes: 30,
  difficulty: 'easy',
  servings: 4,
  ingredients: [{ name: 'Chicken', quantity: '400 g', status: 'have', itemId: 'c1' }],
  steps: ['Cook the rice in the pot until tender.', 'Add the chicken and stir.'],
  source: null,
  tip: 'Rinse the rice first.',
  ...p,
})
const ask = (expect: RecipeCase['expect'], language: 'en' | 'fr-CA' = 'en'): RecipeCase => ({ id: 't', request: { language }, expect })

describe('recipe eval scoring', () => {
  it('tells English from French', () => {
    expect(looksLike('en', 'Cook the rice and add the chicken.')).toBe(true)
    expect(looksLike('fr-CA', 'Faites cuire le riz et ajoutez le poulet dans la poêle.')).toBe(true)
    expect(looksLike('fr-CA', 'Cook the rice and add the chicken.')).toBe(false)
  })

  it('passes a good answer and checks meal, time, difficulty and items', () => {
    expect(scoreRecipes(ask({ mealType: 'supper', maxMinutes: 30, uses: ['c1'] }), { recipes: [recipe()] }, undefined)).toEqual([])
    const bad = scoreRecipes(ask({ mealType: 'lunch', maxMinutes: 20, difficulties: ['hard'], uses: ['c2'] }), { recipes: [recipe()] }, undefined)
    expect(bad.join(' ')).toMatch(/is supper.*takes 30 min.*is easy.*doesn't use/)
  })

  it('an occasion needs at least one recipe that fits it', () => {
    const two = { recipes: [recipe(), recipe({ title: 'Maple pancakes' })] }
    expect(scoreRecipes(ask({ anyTitleMatches: 'maple' }), two, undefined)).toEqual([])
    expect(scoreRecipes(ask({ anyTitleMatches: 'grill' }), two, undefined)).toEqual(['no recipe fits the occasion'])
  })

  it('fails errors, fallbacks, too few recipes and the wrong language', () => {
    expect(scoreRecipes(ask({}), { error: 'ai_busy' }, undefined)).toEqual(['error ai_busy'])
    expect(scoreRecipes(ask({}), { recipes: [], fallback: { reason: 'search_empty', url: '' } }, undefined)).toEqual(['fallback search_empty'])
    expect(scoreRecipes(ask({ minCards: 2 }), { recipes: [recipe()] }, undefined)[0]).toMatch(/1 recipe/)
    expect(scoreRecipes(ask({}, 'fr-CA'), { recipes: [recipe()] }, undefined)[0]).toMatch(/not in fr-CA/)
  })

  it('accepts a source only when it is a page Google returned, from the named site', () => {
    const url = 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc'
    const found = { recipes: [recipe({ source: { site: 'ricardocuisine.com', url } })], search: { html: '<a>x</a>' } }
    const meta = { groundingChunks: [{ web: { uri: url, title: 'ricardocuisine.com' } }] }
    expect(scoreRecipes(ask({ source: 'ricardocuisine.com' }), found, meta)).toEqual([])
    // A link the model made up is not among the pages Google returned.
    expect(scoreRecipes(ask({ source: 'ricardocuisine.com' }), found, { groundingChunks: [{ web: { uri: 'https://other', title: 'ricardocuisine.com' } }] })[0]).toMatch(/not among/)
    expect(scoreRecipes(ask({ source: 'ricardocuisine.com' }), found, { groundingChunks: [{ web: { uri: url, title: 'allrecipes.com' } }] })[0]).toMatch(/from allrecipes/)
    expect(scoreRecipes(ask({ source: 'ricardocuisine.com' }), { ...found, search: undefined }, meta)).toEqual(['no Google Search suggestions'])
    // A recipe the AI wrote never carries a source.
    expect(scoreRecipes(ask({}), found, meta)[0]).toMatch(/source without a search/)
  })

  it('without a search model, expects the browser search on the site', () => {
    const c = ask({ browserSearch: 'ricardocuisine.com' })
    const url = 'https://www.google.com/search?q=site%3Aricardocuisine.com%20lunch'
    expect(scoreRecipes(c, { recipes: [], fallback: { reason: 'search_off', url } }, undefined)).toEqual([])
    expect(scoreRecipes(c, { recipes: [], fallback: { reason: 'search_failed', url } }, undefined)[0]).toMatch(/got search_failed/)
    expect(scoreRecipes(c, { recipes: [recipe()] }, undefined)[0]).toMatch(/got 1 recipe/)
  })

  it('checks hidden titles and the missing ingredient to buy', () => {
    expect(scoreRecipes(ask({ notTitles: 'omelette' }), { recipes: [recipe({ title: 'Spinach omelette' })] }, undefined)[0]).toMatch(/was hidden/)
    const fish = recipe({ ingredients: [{ name: 'Cod fillet', quantity: '400 g', status: 'missing', itemId: null }] })
    expect(scoreRecipes(ask({ missingMatches: 'cod|salmon' }), { recipes: [fish] }, undefined)).toEqual([])
    expect(scoreRecipes(ask({ missingMatches: 'cod|salmon' }), { recipes: [recipe()] }, undefined)).toEqual(['the missing ingredient to buy is not listed'])
  })

  it('a shared link: the source is that link and the title the page recipe; a page with no recipe gives no card', () => {
    const link = 'https://www.allrecipes.com/recipe/21151/simple-whole-roast-chicken/'
    const c: RecipeCase = { id: 'l', link, request: { language: 'en' }, expect: { titleMatches: 'chicken' } }
    expect(scoreRecipes(c, { recipes: [recipe({ source: { site: 'allrecipes.com', url: link } })] }, undefined)).toEqual([])
    expect(scoreRecipes(c, { recipes: [recipe({ title: 'Beef stew', source: { site: 'allrecipes.com', url: 'https://x.com/' } })] }, undefined).join(' ')).toMatch(
      /not the shared link.*not the page's recipe/,
    )
    expect(scoreRecipes(c, { recipes: [], reason: 'paywall' }, undefined)).toEqual(['no recipe (paywall)'])
    const none: RecipeCase = { ...c, expect: { noRecipe: true } }
    expect(scoreRecipes(none, { recipes: [], reason: 'not_recipe' }, undefined)).toEqual([])
    expect(scoreRecipes(none, { recipes: [recipe()] }, undefined)[0]).toMatch(/made up/)
    const blocked: RecipeCase = { ...c, expect: { blocked: true } }
    expect(scoreRecipes(blocked, { recipes: [], reason: 'unreadable' }, undefined)).toEqual([])
    expect(scoreRecipes(blocked, { recipes: [recipe()] }, undefined)[0]).toMatch(/can be read now/)
  })

  it('frozen food: the first step thaws it (2026-12-23)', () => {
    const thaw = 'Thaw the chicken in the fridge the day before.'
    const c = ask({ thawFirst: ['c1'] })
    expect(scoreRecipes(c, { recipes: [recipe({ steps: [thaw, 'Cook the rice and add the chicken.'] })] }, undefined)).toEqual([])
    expect(scoreRecipes(c, { recipes: [recipe({ steps: ['Cook the rice in the pot.', thaw] })] }, undefined)).toEqual([
      '“Chicken and rice” doesn\'t start by thawing: “Cook the rice in the pot.”',
    ])
    // Another recipe that doesn't use the frozen food has nothing to thaw.
    expect(scoreRecipes(ask({ thawFirst: ['c2'] }), { recipes: [recipe()] }, undefined)).toEqual([])
  })

  it.each([
    'Defrost the beef in the microwave.',
    'The day before, start thawing the beef in the fridge.',
    'Leave the beef in the fridge overnight until thawed.',
    'Faites décongeler le bœuf au réfrigérateur la veille.',
    'Décongelez le bœuf haché dans l’eau froide.',
    'Laisser dégeler le bœuf au frigo.',
    'La veille, mettez le bœuf au frigo pour qu’il soit décongelé.',
    'Commencez la décongélation du bœuf la veille.',
    'If not done yet, thaw the beef in cold water.',
  ])('a thawing step: %s', (step) => expect(thaws(step)).toBe(true))

  it.each([
    'Mix the thawed beef with the onions.',
    'Mélangez le bœuf décongelé avec les oignons.',
    'Cook the beef from frozen, without thawing it.',
    'Do not thaw the beef: brown it in the pan.',
    'Faites cuire le bœuf sans le décongeler.',
    'Take the beef out of the freezer.',
    'Brown the beef in a pan.',
  ])('not a thawing step: %s', (step) => expect(thaws(step)).toBe(false))

  it('sections: each one has a recipe and no favorite comes back', () => {
    const c: RecipeCase = { id: 's', favorites: [{ title: 'Pâté chinois', site: null }], request: { language: 'en' }, expect: { sections: true } }
    const three = ['have', 'like', 'new'].map((section, i) => recipe({ title: `Dish ${i}`, section: section as Recipe['section'] }))
    expect(scoreRecipes(c, { recipes: three }, undefined)).toEqual([])
    expect(scoreRecipes(c, { recipes: [three[0], recipe({ title: 'Pate chinois!', section: 'like' })] }, undefined).join(' ')).toMatch(/no “new”.*favorite “Pate chinois!” suggested again/)
  })

  it('lists the recipes the app did not show, with the filter that dropped them', () => {
    const raw = (title: string, steps: string[], total_minutes = 10) => ({ title, total_minutes, steps })
    const c: RecipeCase = { id: 't', request: { language: 'en', no_cook: true, max_minutes: 15 }, expect: {} }
    const out = droppedRecipes(c, [raw('Chicken wrap', ['Roll it up.']), raw('Grilled cheese', ['Fry the sandwich in a pan.'], 20)], [recipe({ title: 'Chicken Wrap' })])
    expect(out).toEqual(['Grilled cheese (20 min, cooks: “Fry the sandwich in a pan.”)'])
  })

  it("needs Chef Popote's tip on suggested recipes, not on a shared page (2026-12-21)", () => {
    expect(scoreRecipes(ask({}), { recipes: [recipe({ tip: undefined })] }, undefined)).toEqual(['“Chicken and rice” has no tip from Chef Popote'])
  })
})
