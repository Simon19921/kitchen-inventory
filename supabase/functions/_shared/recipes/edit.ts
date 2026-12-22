// edit-recipe: changes a saved recipe the way the person asks ("make it vegetarian, for 6"), with all
// that follows from it (owner request 2026-12-22). The app shows the result in the editor; nothing is
// saved here. Counts as one of the day's recipe requests, given back when the AI fails. Requests,
// recipes, answers and inventory are never logged.
import { AIError } from '../ai/provider.ts'
import { editRecipeRequest } from '../ai/recipes/edit.ts'
import { toRecipe } from '../ai/recipes/normalize.ts'
import { CORS_HEADERS } from '../cors.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { AI_STATUS, fail, json, quebecToday, type RecipeDeps } from './handler.ts'

export async function handleEditRecipe(req: Request, deps: RecipeDeps): Promise<Response> {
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
    const parsed = editRecipeRequest.safeParse(raw)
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
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`edit-recipe refund failed: ${(err as Error)?.message}`))
      return fail(429, 'household_limit', { limit })
    }
    try {
      const today = (deps.today ?? quebecToday)()
      const { value, model } = await deps.provider.editRecipe({
        request: b.request,
        recipe: b.recipe,
        language: b.language,
        dietaryPreference: ctx.dietaryPreference,
        disliked: ctx.disliked,
        inventory: ctx.inventory,
        today,
      })
      const recipe = value.recipe && { ...toRecipe(value.recipe, ctx.inventory, today), ...(b.recipe.kind ? { kind: b.recipe.kind } : {}) }
      return json(200, { recipe, changes: value.changes, reason: value.reason, used, limit, model })
    } catch (e) {
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`edit-recipe refund failed: ${(err as Error)?.message}`))
      if (e instanceof AIError) {
        log(`edit-recipe ${e.code}: ${e.message}`)
        return fail(AI_STATUS[e.code], e.code)
      }
      throw e
    }
  } catch (e) {
    log(`edit-recipe error: ${(e as Error)?.message ?? 'unknown'}`)
    return fail(500, 'server_error')
  }
}
