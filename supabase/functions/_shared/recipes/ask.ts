// ask-recipe: one question about a recipe card ("Can I replace the cream?"), answered in a few
// lines with the household's food (2026-12-19). Counts as one of the day's recipe requests, given
// back when the AI fails. Nothing is kept; questions, recipes, answers and inventory are never logged.
import { AIError } from '../ai/provider.ts'
import { askRecipeRequest } from '../ai/recipes/ask.ts'
import { CORS_HEADERS } from '../cors.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { AI_STATUS, fail, json, quebecToday, type RecipeDeps } from './handler.ts'

export async function handleAskRecipe(req: Request, deps: RecipeDeps): Promise<Response> {
  const log = deps.log ?? (() => undefined)
  try {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })
    if (req.method !== 'POST') return fail(405, 'bad_request')
    const authorization = req.headers.get('authorization') ?? ''
    if (!/^Bearer\s+\S+/.test(authorization)) return fail(401, 'not_authenticated')
    const db = deps.db(authorization)
    if (!(await db.userId())) return fail(401, 'not_authenticated')

    let raw: unknown
    try {
      raw = await req.json()
    } catch {
      return fail(400, 'bad_request')
    }
    const parsed = askRecipeRequest.safeParse(raw)
    if (!parsed.success) return fail(400, 'bad_request')
    const b = parsed.data

    const ctx = await db.context(b.household_id)
    if (ctx === 'choose_household') return fail(400, 'choose_household')
    if (!ctx) return fail(403, 'not_in_household')
    if (!deps.provider) return fail(503, 'ai_unavailable')

    const used = await db.useRecipeQuota(ctx.householdId)
    const limit = DAILY_LIMITS.recipe
    if (used > limit) {
      // Refused, not asked: it must not use up the person's share in another household.
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`ask-recipe refund failed: ${(err as Error)?.message}`))
      return fail(429, 'household_limit', { limit })
    }
    try {
      const r = await deps.provider.askRecipe({
        question: b.question,
        recipe: b.recipe,
        language: b.language,
        dietaryPreference: ctx.dietaryPreference,
        disliked: ctx.disliked,
        inventory: ctx.inventory,
        today: (deps.today ?? quebecToday)(),
      })
      return json(200, { answer: r.value, used, limit, model: r.model })
    } catch (e) {
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`ask-recipe refund failed: ${(err as Error)?.message}`))
      if (e instanceof AIError) {
        log(`ask-recipe ${e.code}: ${e.message}`)
        return fail(AI_STATUS[e.code], e.code)
      }
      throw e
    }
  } catch (e) {
    log(`ask-recipe error: ${(e as Error)?.message ?? 'unknown'}`)
    return fail(500, 'server_error')
  }
}
