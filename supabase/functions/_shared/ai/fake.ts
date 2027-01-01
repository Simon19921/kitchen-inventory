// Deterministic stand-in for the AI, for local development, CI and browser tests.
// Selected only with the AI_PROVIDER=fake secret; never the default.
import type { AIProvider, AIResult, CopiedRecipe, DetectContext, DetectResult, OnRecipe, PageResult, PhotoInput, RecipeInput, SearchResult, TextContext } from './provider.ts'
import { flyerOut, type FlyerContext, type FlyerDealOut } from './flyer.ts'
import { listOut, type ListLineOut } from './list.ts'
import { checkItemOut, detectOut, textOut, translateOut, type ChangeOut, type RecipeWish, type TextOut, type DetectedItemOut, type ItemCheck, type ItemToCheck, type Language, type Location, type TranslatedName } from './schemas.ts'
import { byExpiry } from './recipes/prompts.ts'
import { askOut, type RecipeQuestion } from './recipes/ask.ts'
import { editOut, type RecipeChange, type RecipeEdit } from './recipes/edit.ts'
import { recipesOut, type RecipeOut } from './recipes/schemas.ts'
import type { RecipeSite } from './recipes/sites.ts'
import type { z } from 'zod'

type RawItem = z.input<typeof detectOut>['items'][number]
type RawChange = z.input<typeof textOut>['changes'][number]

const PLACES: Record<string, Location> = {
  fridge: 'fridge', frigo: 'fridge', 'réfrigérateur': 'fridge',
  freezer: 'freezer', 'congélateur': 'freezer', congelateur: 'freezer',
  pantry: 'pantry', 'garde-manger': 'pantry',
}
/** English and French names the fake knows, for the translation of saved names. */
const WORDS: [string, string][] = [
  ['Milk 2%', 'Lait 2 %'], ['Milk', 'Lait'], ['Chicken breasts', 'Poitrines de poulet'], ['Chicken', 'Poulet'],
  ['Apples', 'Pommes'], ['Frozen peas', 'Petits pois surgelés'], ['Basmati rice', 'Riz basmati'], ['Bread', 'Pain'],
  ['Eggs', 'Œufs'], ['Butter', 'Beurre'], ['Cheddar cheese', 'Fromage cheddar'], ['Carrots', 'Carottes'],
]
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, un: 1, une: 1, two: 2, deux: 2, three: 3, trois: 3, dozen: 12, douzaine: 12 }

export class FakeProvider implements AIProvider {
  readonly canSearch: boolean
  /** Between two streamed recipes (tests). */
  private readonly delayMs: number

  constructor(opts: { canSearch?: boolean; delayMs?: number } = {}) {
    this.canSearch = opts.canSearch ?? true
    this.delayMs = opts.delayMs ?? 0
  }

  async streamRecipes(input: RecipeInput, onRecipe: OnRecipe) {
    const { value, model } = await this.suggestRecipes(input)
    for (const recipe of value) {
      if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs))
      await onRecipe(recipe)
    }
    return { model, complete: true }
  }

  async detectItems(photos: PhotoInput[], ctx: DetectContext): Promise<DetectResult> {
    // Names in the household's language, the question in the person's (as the real prompt asks).
    const fr = (ctx.foodLanguage ?? ctx.language) === 'fr-CA'
    const askFr = ctx.language === 'fr-CA'
    const items: RawItem[] = []
    // Look again: jam at the back of the fridge the first time, then nothing more.
    if (ctx.listed) {
      const jam = fr ? 'Confiture de fraises' : 'Strawberry jam'
      if (photos[0].location === 'fridge' && !ctx.listed.includes(jam)) items.push(item(jam, 'jam', 'condiments', 1, 'jar', 'fridge', 0.9, false, 0))
      return { value: detectOut.parse({ items }).items, model: 'fake', unnamed: 0 }
    }
    photos.forEach((p, photo) => {
      if (p.location === 'fridge') {
        items.push(item(fr ? 'Lait 2 %' : 'Milk 2%', 'milk', 'dairy', 2, 'L', p.location, 0.95, true, photo))
        items.push({
          ...item(fr ? 'Contenant de restes' : 'Leftovers container', 'leftovers', 'leftovers', 1, 'pcs', p.location, 0.4, true, photo),
          question: askFr ? 'Qu’y a-t-il dans le contenant bleu?' : 'What is in the blue container?',
          choices: fr ? ['Soupe', 'Chili'] : ['Soup', 'Chili'],
          box_2d: [550, 300, 750, 600],
        })
      } else if (p.location === 'groceries') {
        // Groceries: each item gets the place it should go; milk matches the milk in the fridge.
        items.push(item(fr ? 'Lait 2 %' : 'Milk 2%', 'milk', 'dairy', 2, 'L', 'fridge', 0.95, true, photo))
        items.push(item(fr ? 'Poitrines de poulet' : 'Chicken breasts', 'chicken breast', 'meat', 600, 'g', 'fridge', 0.9, true, photo))
        items.push(item(fr ? 'Pommes' : 'Apples', 'apple', 'produce', 6, 'pcs', 'fridge', 0.9, false, photo))
      } else if (p.location === 'receipt') {
        // A receipt: the food lines with their prices (one sold by weight); milk matches the fridge's.
        items.push({ ...item(fr ? 'Lait 2 %' : 'Milk 2%', 'milk', 'dairy', 4, 'L', 'fridge', 0.95, true, photo), price: 6.49, price_per: 'item' })
        items.push({ ...item(fr ? 'Bananes' : 'Bananas', 'banana', 'fruit', 1200, 'g', 'pantry', 0.9, true, photo), price: 1.74, price_per: 'kg' })
      } else if (p.location === 'freezer') {
        items.push(item(fr ? 'Petits pois surgelés' : 'Frozen peas', 'pea', 'frozen', 500, 'g', p.location, 0.9, true, photo))
      } else {
        items.push(item(fr ? 'Riz basmati' : 'Basmati rice', 'rice', 'grains', 2, 'kg', p.location, 0.9, false, photo))
      }
    })
    // A receipt also counts what isn't food (diapers) and prints its number of items: 3.
    const receipt = photos.some((p) => p.location === 'receipt') ? { otherLines: [{ name: fr ? 'Couches' : 'Diapers', units: 1 }], receiptCount: 3 } : {}
    return { value: detectOut.parse({ items }).items, model: 'fake', unnamed: photos.some((p) => p.location === 'fridge') ? 2 : 0, ...receipt }
  }

  /** Clauses joined by "and", "et", commas or full stops; "ate X at a restaurant" asks for a recipe like X;
   *  "made X" is a cooked dish. */
  async parseInventoryText(text: string, _ctx: TextContext): Promise<AIResult<TextOut>> {
    const all = text.trim().toLowerCase()
    let recipe: RecipeWish | null = null
    const away = all.match(/(?:ate|eaten|mangé)\s+(?:a |an |the |un |une |des |du |de la |le |la )?(.+?)\s+(?:at a restaurant|at the restaurant|at a friend's|at friends'|au restaurant|chez des amis|chez un ami|chez une amie)/)
    if (away) recipe = { dish: away[1], save: /\b(save|keep|garde|enregistre|sauvegarde)/.test(all) }
    const clauses = all
      .split(/\s*(?:[,.;](?=\s|$)|\band\b|\bet\b)\s*/)
      .filter((c) => c && !(away && c.includes(away[1])) && !/recipe|recette/.test(c))
    // "We made a carrot soup for supper": a cooked dish, its ingredients are chosen in the app.
    const made = /^(?:we )?(?:made|cooked|on a fait|on a cuisiné|nous avons fait|nous avons cuisiné)\s+(?:a |an |the |some |un |une |des |du |de la |le |la )?(.+?)(?:\s+(?:for|pour)\s+(?:the )?(?:supper|dinner|lunch|breakfast|souper|dîner|déjeuner))?$/
    const cooked = [...new Set(clauses.flatMap((c) => c.match(made)?.[1] ?? []))].slice(0, 3)
    const changes = clauses.filter((c) => !made.test(c)).map((c) => this.oneChange(c)).filter((c): c is ChangeOut => c !== null)
    return { value: { changes, recipe, cooked }, model: 'fake' }
  }

  private oneChange(t: string): ChangeOut | null {
    let m: RegExpMatchArray | null
    const change = (c: Partial<RawChange> & Pick<RawChange, 'action' | 'name'>): ChangeOut => textOut.parse({ changes: [{
      candidate_ids: [],
      canonical_name: c.name.toLowerCase(),
      category: 'other',
      confidence: 0.9,
      ...c,
    }] }).changes[0]
    if ((m = t.match(/^(?:move|mets?|déplace)\s+(?:the |le |la |les |l')?(.+?)\s+(?:to the|in the|au|dans le)\s+(\S+)$/))) {
      return change({ action: 'move', name: m[1], location: PLACES[m[2]] ?? 'fridge' })
    }
    if ((m = t.match(/^(?:we )?(?:threw out|threw away|thrown out|on a jeté|jeté)\s+(?:the |le |la |les |l')?(.+?)(?:\s+(?:because|parce).*)?$/))) {
      return change({ action: 'remove', name: m[1], removed_as: 'thrown' })
    }
    if ((m = t.match(/^(?:we )?(?:finished|ate|on a fini|on a mangé|plus de)\s+(?:the |le |la |les |l')?(.+?)(?:\s+today|\s+aujourd'hui)?$/))) {
      return change({ action: 'remove', name: m[1], removed_as: 'used' })
    }
    if ((m = t.match(/^(?:we )?(?:bought|on a acheté)\s+(?:some |the |du |de la |des |le |la |les )?(.+?)(?:\s+today|\s+aujourd'hui)?$/))) {
      return change({ action: 'add', name: m[1], location: 'fridge' })
    }
    if ((m = t.match(/^(?:i |we )?(?:opened|on a ouvert|j'ai ouvert)\s+(?:the |le |la |les |l')?(.+?)(?:\s+(today|yesterday|aujourd'hui|hier))?$/))) {
      return change({ action: 'update', name: m[1], opened_days_ago: /yesterday|hier/.test(m[2] ?? '') ? 1 : 0 })
    }
    if ((m = t.match(/^(?:add|ajoute[rz]?)\s+(\S+)\s+(?:(liters?|litres?|kg|g)\s+(?:of |de |d')?)?(.+)$/))) {
      const qty = NUMBERS[m[1]] ?? Number(m[1].replace(',', '.'))
      const unit = m[2] ? (m[2].startsWith('l') ? 'L' : m[2]) : undefined
      const name = Number.isNaN(qty) ? `${m[1]} ${m[3]}` : m[3]
      return change({ action: 'add', name, quantity: Number.isNaN(qty) ? undefined : qty, unit, location: 'fridge' })
    }
    return null
  }

  /** One recipe per inventory item, closest to expiry first, following the requested meal and
   *  filters. A sentence mentioning fish adds fish as a missing ingredient. */
  async suggestRecipes(input: RecipeInput): Promise<AIResult<RecipeOut[]>> {
    const fr = input.ask.language === 'fr-CA'
    const pool = input.mustUse?.length ? input.mustUse : byExpiry(input.inventory)
    const wantsFish = /fish|poisson/i.test(input.text ?? '')
    const minutes = Math.min(input.ask.maxMinutes ?? 40, input.promptKey === 'quick' ? 25 : input.ask.noCook ? 10 : 40)
    const difficulty = input.ask.difficulties?.[0] ?? 'easy'
    const recipes: z.input<typeof recipesOut>['recipes'] = []
    // With favorites: 3 from what you have, 2 close to the first favorite, 2 new (M7 sections).
    const favorite = input.ask.favorites?.[0]?.title
    const sectionOf = (n: number) => (!favorite ? undefined : n < 3 ? 'have' : n < 5 ? 'like' : 'new') as 'have' | 'like' | 'new' | undefined
    const mainOf = (n: number) => input.ask.mains?.[0] ?? (wantsFish ? 'fish' : (['vegetables', 'poultry', 'beef', 'legumes'] as const)[n % 4])
    for (let n = 0; n < input.ask.count; n++) {
      const main = pool[n % Math.max(pool.length, 1)]
      const section = sectionOf(n)
      const base = main?.name ?? (fr ? 'Légumes' : 'Vegetables')
      const used = input.mustUse?.length ? input.mustUse : main ? [main] : []
      // An occasion (M10) shows in the title, so tests can tell the answers apart.
      const occasion = input.occasion ? `${input.occasion[0].toUpperCase()}${input.occasion.slice(1)}: ` : ''
      recipes.push({
        title:
          occasion +
          (section === 'like' ? `${fr ? 'Comme' : 'Like'} ${favorite} — ${base} ${n + 1}`
          : section === 'new' ? `${fr ? 'Nouveau' : 'New'}: ${fr ? 'cari' : 'curry'} — ${base} ${n + 1}`
          : `${fr ? ['Poêlée', 'Soupe', 'Salade', 'Gratin'][n % 4] : ['Skillet', 'Soup', 'Salad', 'Bake'][n % 4]} — ${base}${n >= pool.length ? ` ${n + 1}` : ''}`),
        ...(section ? { section } : {}),
        meal_type: input.ask.mealType,
        total_minutes: minutes,
        difficulty,
        servings: 4,
        ingredients: [
          ...used.map((i) => ({ name: i.name, quantity: '1', item_id: i.id, staple: false })),
          ...(wantsFish ? [{ name: fr ? 'Filet de morue' : 'Cod fillet', quantity: '400 g', staple: false }] : []),
          { name: fr ? 'Oignon' : 'Onion', quantity: '1', staple: false, substitute: fr ? 'Échalote' : 'Shallot' },
          { name: fr ? 'Sel' : 'Salt', staple: true },
        ],
        // No cooking: the microwave only, except every 4th recipe, which the code check drops
        // (like a model that forgets the rule).
        steps:
          input.ask.noCook && n % 4 !== 3
            ? fr ? ['Préparer les ingrédients.', 'Réchauffer 2 minutes au micro-ondes.', 'Servir.'] : ['Prepare the ingredients.', 'Warm 2 minutes in the microwave.', 'Serve.']
            : fr ? ['Préparer les ingrédients.', 'Cuire 20 minutes.', 'Servir.'] : ['Prepare the ingredients.', 'Cook for 20 minutes.', 'Serve.'],
        // Tags (2026-12-21): what was asked for, otherwise a different one per recipe. Meatless
        // follows the main ingredient; the code still drops it when an ingredient is meat.
        cuisine: input.ask.cuisines?.[0] ?? (['quebec', 'italian', 'mexican', 'thai'] as const)[n % 4],
        main: mainOf(n),
        dish: input.ask.dishes?.[0] ?? (['stir_fry', 'soup', 'salad', 'casserole'] as const)[n % 4],
        methods: input.ask.methods ?? (n % 4 === 3 ? ['oven'] : ['one_pot']),
        tip: fr ? 'Faites revenir l’oignon doucement pour plus de goût.' : 'Cook the onion slowly for more flavour.',
        meatless: input.ask.meatless === true || ['vegetables', 'legumes', 'eggs'].includes(mainOf(n)),
      })
    }
    return { value: recipesOut.parse({ recipes }).recipes, model: 'fake' }
  }

  /** A recipe "found" on the site, with a grounding chunk from that site. A sentence with
   *  "nothing" or "rien" finds nothing. */
  async searchRecipe(input: RecipeInput, site: RecipeSite): Promise<AIResult<SearchResult>> {
    if (/nothing|rien/i.test(input.text ?? '')) return { value: { recipes: [], grounding: { groundingChunks: [] } }, model: 'fake' }
    const [recipe] = (await this.suggestRecipes({ ...input, ask: { ...input.ask, count: 1 } })).value
    return {
      value: {
        recipes: [{ ...recipe, title: `${recipe.title} (${site.name})` }],
        grounding: {
          groundingChunks: [{ web: { uri: `https://vertexaisearch.cloud.google.com/grounding-api-redirect/fake-${site.domain}`, title: site.domain } }],
          groundingSupports: [{ segment: { text: recipe.title }, groundingChunkIndices: [0] }],
          searchEntryPoint: { renderedContent: '<style>.chip{color:#1a73e8}</style><div class="chip"><a href="https://www.google.com/search?q=recipe">recipe</a></div>' },
        },
      },
      model: 'fake',
    }
  }

  /** The recipe "on" a shared page, named after the link's last part ("…/1234-pate-chinois" →
   *  "Pate chinois"). A link with "paywall" or "unreadable" can't be fetched; "not-a-recipe" is
   *  fetched but has no recipe. */
  async translateNames(names: string[], to: Language): Promise<AIResult<TranslatedName[]>> {
    const from = to === 'fr-CA' ? 0 : 1
    const names2 = names.flatMap((n, i) => {
      const pair = WORDS.find((w) => w[from].toLowerCase() === n.trim().toLowerCase())
      return pair ? [{ i, name: pair[1 - from] }] : []
    })
    return { value: translateOut.parse({ names: names2 }).names, model: 'fake' }
  }

  /** Eggs are eggs (12 pcs when the amount isn't a count); flour, rice and pasta are grains
   *  (2 kg when the amount is pieces); milk and cheese are dairy; the rest keeps its category. */
  async checkItem(item: ItemToCheck, language: Language): Promise<AIResult<ItemCheck>> {
    const name = item.name.toLowerCase()
    const fr = language === 'fr-CA'
    let raw: z.input<typeof checkItemOut> = { category: item.category, quantity_ok: true }
    if (/\b(eggs?|œufs?|oeufs?)\b/.test(name)) {
      raw = { category: 'eggs', quantity_ok: item.quantity === null || ['pcs', 'doz'].includes(item.unit ?? 'pcs') }
      if (!raw.quantity_ok) Object.assign(raw, { quantity: 12, unit: 'pcs', why: fr ? 'Les œufs se comptent à l’unité.' : 'Eggs are counted one by one.' })
    } else if (/\b(flour|farine|rice|riz|pasta|pâtes)\b/.test(name)) {
      raw = { category: 'grains', quantity_ok: item.unit !== 'pcs' }
      if (!raw.quantity_ok) Object.assign(raw, { quantity: 2, unit: 'kg', why: fr ? 'La farine se vend au poids.' : 'Flour is sold by weight.' })
    } else if (/\b(milk|lait|cheese|fromage)\b/.test(name)) {
      raw = { category: 'dairy', quantity_ok: true }
    }
    if (raw.category !== item.category && !raw.why) raw.why = fr ? 'Cette catégorie convient mieux au nouveau nom.' : 'This category fits the new name better.'
    return { value: checkItemOut.parse(raw), model: 'fake' }
  }

  /** A flyer page: the first two list lines on sale (3.49, then 4.99 for 4 L) until 4 days
   *  from today, bananas by weight (not on the list) and a line with no price (dropped). */
  async readFlyer(_pages: string[], ctx: FlyerContext): Promise<AIResult<FlyerDealOut[]>> {
    const fr = (ctx.foodLanguage ?? ctx.language) === 'fr-CA'
    const until = new Date(Date.parse(`${ctx.today}T12:00:00Z`) + 4 * 86_400_000).toISOString().slice(0, 10)
    const deals: z.input<typeof flyerOut>['deals'] = ctx.list.slice(0, 2).map((name, i) => ({
      name,
      brand: i === 0 ? 'Québon' : undefined,
      price: i === 0 ? 3.49 : 4.99,
      price_per: 'item',
      size: i === 0 ? undefined : '4 L',
      until,
      list_line: i + 1,
    }))
    deals.push({ name: fr ? 'Bananes' : 'Bananas', price: 1.52, price_per: 'kg', until })
    deals.push({ name: fr ? 'Pain' : 'Bread', price: 0, price_per: 'item' })
    return { value: flyerOut.parse({ deals }).deals, model: 'fake' }
  }

  /** A written list: two lines to buy, one hard to read and one crossed out. */
  async readList(): Promise<AIResult<ListLineOut[]>> {
    const lines: z.input<typeof listOut>['lines'] = [
      { name: 'Oat milk', quantity: '2 L', crossed_out: false, unsure: false },
      { name: 'Paper towels', crossed_out: false, unsure: false },
      { name: 'Leeks', quantity: '3', crossed_out: false, unsure: true },
      { name: 'Mustard', crossed_out: true, unsure: false },
    ]
    return { value: listOut.parse({ lines }).lines, model: 'fake' }
  }

  /** "for N" changes the servings (and a whole amount in proportion), and adds a note to the title;
   *  "weather" (or "météo") is refused. */
  async editRecipe(q: RecipeEdit): Promise<AIResult<RecipeChange>> {
    const fr = q.language === 'fr-CA'
    if (/weather|météo/i.test(q.request)) {
      return { value: editOut(q.recipe).parse({ recipes: [], changes: [], reason: fr ? 'Je peux seulement modifier cette recette.' : 'I can only change this recipe.' }), model: 'fake' }
    }
    const r = q.recipe
    const servings = Number(/\b(?:for|pour) (\d+)/i.exec(q.request)?.[1] ?? r.servings) || 4
    const scale = r.servings > 0 ? servings / r.servings : 1
    const recipe = {
      title: `${r.title} (${q.request})`.slice(0, 200),
      meal_type: r.meal_type,
      total_minutes: r.minutes,
      difficulty: r.difficulty,
      servings,
      ingredients: r.ingredients.map((g) => ({ name: g.name, quantity: g.quantity?.replace(/^\d+/, (n) => String(Math.round(Number(n) * scale))) })),
      steps: r.steps,
    }
    return { value: editOut(r).parse({ recipes: [recipe], changes: [fr ? `Pour ${servings} personnes` : `For ${servings} people`] }), model: 'fake' }
  }

  /** An ingredient of the recipe named in the question is replaced by the first inventory item
   *  the recipe doesn't use; "weather" (or "météo") is off topic. */
  async askRecipe(q: RecipeQuestion): Promise<AIResult<string>> {
    const fr = q.language === 'fr-CA'
    const question = q.question.toLowerCase()
    if (/weather|météo/.test(question)) {
      return { value: askOut.parse({ answer: fr ? 'Je peux seulement vous aider avec cette recette.' : 'I can only help with this recipe.' }).answer, model: 'fake' }
    }
    const named = q.recipe.ingredients.find((g) => question.includes(g.name.toLowerCase()))
    const used = new Set(q.recipe.ingredients.map((g) => g.name.toLowerCase()))
    const instead = byExpiry(q.inventory).find((i) => !used.has(i.name.toLowerCase()))
    const answer = named && instead
      ? fr ? `Oui : utilisez votre ${instead.name} au lieu de ${named.name}, en même quantité.` : `Yes: use your ${instead.name} instead of the ${named.name}, in the same amount.`
      : fr ? `Pour « ${q.recipe.title} », suivez la recette telle quelle.` : `For “${q.recipe.title}”, follow the recipe as it is.`
    return { value: askOut.parse({ answer }).answer, model: 'fake' }
  }

  async readRecipePage(input: RecipeInput, url: string): Promise<AIResult<PageResult>> {
    if (/paywall/.test(url)) return { value: { recipes: [], retrieved: [{ url, status: 'URL_RETRIEVAL_STATUS_PAYWALL' }] }, model: 'fake' }
    if (/unreadable/.test(url)) return { value: { recipes: [], retrieved: [{ url, status: 'URL_RETRIEVAL_STATUS_ERROR' }] }, model: 'fake' }
    const retrieved = [{ url, status: 'URL_RETRIEVAL_STATUS_SUCCESS' }]
    if (/not-a-recipe/.test(url)) return { value: { recipes: [], retrieved }, model: 'fake' }
    const slug = (new URL(url).pathname.split('/').filter(Boolean).pop() ?? '').replace(/\.[a-z]+$/, '').replace(/^\d+-?/, '').replace(/-/g, ' ').trim()
    const [recipe] = (await this.suggestRecipes({ ...input, ask: { ...input.ask, count: 1 } })).value
    const title = slug ? slug[0].toUpperCase() + slug.slice(1) : recipe.title
    return { value: { recipes: [{ ...recipe, title }], retrieved }, model: 'fake' }
  }

  /** Text: its first line is the title; "not a recipe" in it gives none. A photo: a recipe whose
   *  title says so. */
  async readCopiedRecipe(input: RecipeInput, from: CopiedRecipe): Promise<AIResult<RecipeOut[]>> {
    if ('text' in from && /not a recipe/i.test(from.text)) return { value: [], model: 'fake' }
    const [recipe] = (await this.suggestRecipes({ ...input, ask: { ...input.ask, count: 1 } })).value
    const first = 'text' in from ? from.text.split('\n').map((l) => l.trim()).find(Boolean) : undefined
    const title = first ? first.slice(0, 80) : input.ask.language === 'fr-CA' ? 'Recette de la photo' : 'Recipe from the photo'
    return { value: [{ ...recipe, title }], model: 'fake' }
  }
}

function item(
  name: string, canonical: string, category: DetectedItemOut['category'], quantity: number, unit: string,
  location: Location, confidence: number, couldFreeze: boolean, photo: number,
): RawItem {
  return { name, canonical_name: canonical, category, quantity, unit, location, confidence, could_freeze: couldFreeze, choices: [], photo }
}
