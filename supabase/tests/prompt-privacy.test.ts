// No names or emails go to the AI (Spec 9). Every AI function runs through its real database code
// (runtime.ts) on a household whose members are known, and every request to the AI is read.
// Run: npm run test:rls (local Supabase stack).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createHousehold, createTestUser, deleteTestUsers, psql, type TestUser } from './helpers'

const fakeEnv: Record<string, string | undefined> = {}
;(globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => fakeEnv[k] } }

/** The bodies of the requests to the AI. Everything else (the database) goes through. */
const sent: string[] = []
const realFetch = globalThis.fetch
vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  if (!url.startsWith('https://generativelanguage.googleapis.com/')) return realFetch(input, init)
  sent.push(String(init?.body))
  return Promise.resolve(new Response('{}', { status: 400 }))
})

const { deps, recipeDeps } = await import('../functions/_shared/runtime.ts')
const { handleAnalyzePhoto, handleCheckItem, handleParseText, handleReadFlyer, handleReadList, handleTranslateNames } = await import('../functions/_shared/handlers.ts')
const { handleSuggestRecipes } = await import('../functions/_shared/recipes/handler.ts')
const { handleAskRecipe } = await import('../functions/_shared/recipes/ask.ts')
const { handleEditRecipe } = await import('../functions/_shared/recipes/edit.ts')
const { handleReadRecipeLink } = await import('../functions/_shared/recipes/link.ts')

let cook: TestUser
let guest: TestUser
let household: string
let item: string

beforeAll(async () => {
  Object.assign(fakeEnv, {
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: process.env.SUPABASE_PUBLISHABLE_KEY }),
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: process.env.SUPABASE_SECRET_KEY }),
    GEMINI_API_KEY: 'test-key',
  })
  cook = await createTestUser('Zorblatt', 'Zorblatt Quennell')
  guest = await createTestUser('Vexmoor', 'Vexmoor Tindale')
  household = (await createHousehold(cook, 'Prompt home')).data.id
  expect(psql(`insert into public.household_members (household_id, user_id) values ('${household}', '${guest.id}')`).error).toBeNull()
  const items = await cook.client
    .from('inventory_items')
    .insert({ household_id: household, name: 'Parsnips', category: 'produce', location: 'fridge' })
    .select('id')
    .single()
  if (items.error) throw items.error
  item = items.data.id
  for (const r of [
    await cook.client.from('hidden_recipes').insert({ household_id: household, title: 'Hidden stew', title_key: 'hidden stew' }),
    await cook.client.from('saved_recipes').insert({ household_id: household, title: 'Parsnip soup', title_key: 'parsnip soup', starred: true, recipe: {} }),
    await cook.client.from('disliked_foods').insert({ household_id: household, name: 'Rutabaga', name_key: 'rutabaga' }),
    await cook.client.from('households').update({ dietary_preference: 'no nuts' }).eq('id', household),
  ]) if (r.error) throw r.error
})

afterAll(async () => {
  await deleteTestUsers([cook, guest].filter(Boolean))
  vi.unstubAllGlobals()
})

describe('AI prompts', () => {
  it('carry the household’s food, never who its members are', async () => {
    const token = (await cook.client.auth.getSession()).data.session!.access_token
    const d = { ...deps(), log: () => undefined }
    const r = { ...recipeDeps(), log: () => undefined }
    vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const photo = 'A'.repeat(200)
    const language = 'en'
    const recipe = { title: 'Parsnip soup', servings: 2, ingredients: [{ name: 'Parsnips' }], steps: ['Boil.'] }
    const calls: [string, (req: Request) => Promise<Response>, object][] = [
      ['photo', (q) => handleAnalyzePhoto(q, d), { photos: [{ data: photo, location: 'fridge' }], language }],
      ['typed change', (q) => handleParseText(q, d), { text: 'I used the parsnips', language }],
      ['translate', (q) => handleTranslateNames(q, d), { names: ['Parsnips'] }],
      ['rename check', (q) => handleCheckItem(q, d), { name: 'Carrots', category: 'produce', quantity: null, unit: null, location: 'fridge', language }],
      ['flyer', (q) => handleReadFlyer(q, d), { pages: [photo], list: ['Parsnips'], language }],
      ['written list', (q) => handleReadList(q, d), { photos: [photo] }],
      ['suggestions', (q) => handleSuggestRecipes(q, r), { mode: 'suggest', meal_type: 'supper', language }],
      ['typed recipe request', (q) => handleSuggestRecipes(q, r), { mode: 'chat', text: 'a soup', meal_type: 'supper', language }],
      ['week plan', (q) => handleSuggestRecipes(q, r), { mode: 'plan', count: 3, meal_type: 'supper', language }],
      ['chosen food', (q) => handleSuggestRecipes(q, r), { mode: 'ingredients', item_ids: [item], meal_type: 'supper', language }],
      ['question', (q) => handleAskRecipe(q, r), { question: 'Can I freeze it?', recipe, language }],
      ['change a recipe', (q) => handleEditRecipe(q, r), { request: 'For 6 people', recipe: { ...recipe, meal_type: 'supper', minutes: 30, difficulty: 'easy' }, language }],
      ['link', (q) => handleReadRecipeLink(q, r), { url: 'https://example.com/soup', language }],
      ['copied text', (q) => handleReadRecipeLink(q, r), { text: 'Parsnip soup: boil the parsnips for twenty minutes, then blend.', language }],
      ['recipe photo', (q) => handleReadRecipeLink(q, r), { photos: [photo], language }],
    ]
    for (const [name, run, body] of calls) {
      const before = sent.length
      const res = await run(
        new Request('http://x/fn', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ household_id: household, ...body }) }),
      )
      await res.text()
      // A function that stopped before the AI would pass for the wrong reason.
      expect(sent.length, name).toBeGreaterThan(before)
    }

    const all = sent.join('\n').toLowerCase()
    expect(all).toContain('parsnips')
    expect(all).toContain('no nuts')
    // Read from the database as the member, by the suggestions and the questions.
    expect(all).toContain('rutabaga')
    for (const secret of ['zorblatt', 'quennell', 'vexmoor', 'tindale', '@test.local', cook.id, guest.id, household]) {
      expect(all).not.toContain(secret.toLowerCase())
    }
  }, 60_000)
})
