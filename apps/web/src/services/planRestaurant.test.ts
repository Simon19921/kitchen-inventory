// A meal out planned twice: what the app asks of the database.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSupabaseServices } from './supabase'

vi.mock('../lib/errorLog', () => ({ reportRequestError: () => undefined }))
afterEach(() => vi.unstubAllGlobals())

const row = (id: string, name: string | null) => ({ id, day: '2026-12-24', saved_recipe_id: null, meal: 'supper', leftovers: false, restaurant: true, name })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const duplicate = () => json({ code: '23505', message: 'duplicate key' }, 409)

/** The database's answers in order; gives back the methods asked. */
async function plan(name: string | null, answers: Response[]) {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: unknown, init: RequestInit) => {
    asked.push(init.method === 'DELETE' ? `DELETE ${new URL(String(url)).searchParams.get('id')}` : init.method!)
    return answers.shift()!
  })
  const line = await createSupabaseServices('http://localhost:54321', 'key').recipes.planRestaurant('h', '2026-12-24', 'supper', name)
  return { line, asked }
}

describe('recipes.planRestaurant, already planned out for that meal', () => {
  it('replaces the line when a different name is given', async () => {
    const r = await plan('Sushi', [duplicate(), json([row('old', 'Pizza')]), new Response(null, { status: 204 }), json([row('new', 'Sushi')], 201)])
    expect(r.asked).toEqual(['POST', 'GET', 'DELETE eq.old', 'POST'])
    expect(r.line).toMatchObject({ id: 'new', name: 'Sushi' })
  })

  it.each([['the same name', 'Pizza'], ['no name', '  ']])('keeps the line with %s', async (_case, name) => {
    const r = await plan(name, [duplicate(), json([row('old', 'Pizza')])])
    expect(r.asked).toEqual(['POST', 'GET'])
    expect(r.line).toMatchObject({ id: 'old', name: 'Pizza' })
  })

  it('gives the other phone’s line when it plans one again after the removal', async () => {
    const r = await plan('Sushi', [duplicate(), json([row('old', null)]), new Response(null, { status: 204 }), duplicate(), json([row('theirs', 'Thai')])])
    expect(r.line).toMatchObject({ id: 'theirs', name: 'Thai' })
  })
})
