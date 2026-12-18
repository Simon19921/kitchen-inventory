// read-recipe-link: the recipe on a page the user shared to the app (M7).
//
// Google reads the page with Gemini's URL context tool; this server never fetches it. The
// recipe is matched to the household's inventory and counts toward the day's recipe requests.
// The shared link becomes the recipe's source only when Google reports it fetched that site's
// page; otherwise nothing is shown (the model could have written a recipe from the link alone)
// and the request is given back.
// Never logs links, recipes or inventory.
import { z } from 'zod'
import { AIError, type RecipeInput } from '../ai/provider.ts'
import { fetchedLink, findLink, linkSite, unreadReason } from '../ai/recipes/links.ts'
import { normalizeRecipes } from '../ai/recipes/normalize.ts'
import { LANGUAGES } from '../ai/schemas.ts'
import { CORS_HEADERS } from '../cors.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { AI_STATUS, fail, json, quebecToday, type RecipeDeps } from './handler.ts'

export const readRecipeLinkRequest = z.object({
  language: z.enum(LANGUAGES),
  /** What was shared or pasted; the first https link in it is used. */
  url: z.string().trim().min(10).max(2500),
  household_id: z.uuid().optional(),
})

export async function handleReadRecipeLink(req: Request, deps: RecipeDeps): Promise<Response> {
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
    const parsed = readRecipeLinkRequest.safeParse(raw)
    if (!parsed.success) return fail(400, 'bad_request')
    const url = findLink(parsed.data.url)
    if (!url) return fail(400, 'bad_link')

    const ctx = await db.context(parsed.data.household_id)
    if (ctx === 'choose_household') return fail(400, 'choose_household')
    if (!ctx) return fail(403, 'not_in_household')
    if (!deps.provider) return fail(503, 'ai_unavailable')
    const today = (deps.today ?? quebecToday)()

    const used = await db.useRecipeQuota(ctx.householdId)
    const limit = DAILY_LIMITS.recipe
    if (used > limit) return fail(429, 'household_limit', { limit })

    const input: RecipeInput = {
      ask: {
        language: parsed.data.language,
        foodLanguage: ctx.foodLanguage,
        count: 1,
        mealType: 'supper',
        mealFixed: false,
        dietaryPreference: ctx.dietaryPreference,
        hiddenTitles: [],
      },
      inventory: ctx.inventory,
      today,
    }
    let page
    try {
      page = await deps.provider.readRecipePage(input, url)
    } catch (e) {
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`read-recipe-link refund failed: ${(err as Error)?.message}`))
      if (e instanceof AIError) {
        log(`read-recipe-link ${e.code}: ${e.message}`)
        return fail(AI_STATUS[e.code], e.code)
      }
      throw e
    }
    const site = linkSite(url)
    const extra = { site, used, limit, model: page.model }
    if (!fetchedLink(page.value.retrieved, url)) {
      // Google couldn't read the page (some sites refuse it every time): the request is given back,
      // as when the AI fails. A page that was read but holds no recipe still counts.
      log(`read-recipe-link not fetched: ${page.value.retrieved.map((r) => r.status).join('+') || 'none'}`)
      await db.refundRecipeQuota(ctx.householdId).catch((err) => log(`read-recipe-link refund failed: ${(err as Error)?.message}`))
      return json(200, { recipe: null, reason: unreadReason(page.value.retrieved), ...extra, used: used - 1 })
    }
    // The page's recipe as it is: no meal, time, difficulty or hidden-recipe filter.
    const [recipe] = normalizeRecipes(page.value.recipes, ctx.inventory, { mealType: 'supper', mealFixed: false, hiddenKeys: new Set() })
    if (!recipe) return json(200, { recipe: null, reason: 'not_recipe', ...extra })
    recipe.source = { site, url }
    return json(200, { recipe, ...extra })
  } catch (e) {
    log(`read-recipe-link error: ${(e as Error)?.message ?? 'unknown'}`)
    return fail(500, 'server_error')
  }
}
