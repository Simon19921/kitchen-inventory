// read-recipe-link: the recipe on a page the user shared to the app (M7), or one the user
// copied (text from a page or a message) or photographed (a cookbook page): owner request of
// 2026-12-19, for sites that refuse Google's reader and recipes that aren't on the web.
//
// Google reads the page with Gemini's URL context tool; this server never fetches it. The
// recipe is matched to the household's inventory and counts toward the day's recipe requests.
// The shared link becomes the recipe's source only when Google reports it fetched that site's
// page; otherwise nothing is shown (the model could have written a recipe from the link alone)
// and the request is given back.
// Never logs links, recipes, copied text, photos or inventory; nothing is kept.
import { z } from 'zod'
import { AIError, type RecipeInput } from '../ai/provider.ts'
import { fetchedLink, findLink, linkSite, unreadReason } from '../ai/recipes/links.ts'
import { normalizeRecipes } from '../ai/recipes/normalize.ts'
import { LANGUAGES, photoIn } from '../ai/schemas.ts'
import { CORS_HEADERS } from '../cors.ts'
import { DAILY_LIMITS } from '../limits.ts'
import { AI_STATUS, fail, json, quebecToday, type RecipeDeps } from './handler.ts'

/** Pages of one recipe read in one request; each counts as a photo request. */
export const MAX_RECIPE_PHOTOS = 3

export const readRecipeLinkRequest = z
  .object({
    language: z.enum(LANGUAGES),
    /** What was shared or pasted; the first https link in it is used. */
    url: z.string().trim().min(10).max(2500).optional(),
    /** A recipe's text, copied or shared from a page or a message. */
    text: z.string().trim().min(40).max(20_000).optional(),
    /** A photo of a recipe (base64 JPEG, resized by the app): the app before 2026-12-19. */
    photo: photoIn.shape.data.optional(),
    /** One to three photos of a recipe, pages in order (a recipe on two pages, a card's two sides). */
    photos: z.array(photoIn.shape.data).min(1).max(MAX_RECIPE_PHOTOS).optional(),
    household_id: z.uuid().optional(),
  })
  .refine((b) => [b.url, b.text, b.photo, b.photos].filter((v) => v !== undefined).length === 1)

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
    const { text } = parsed.data
    const photos = parsed.data.photos ?? (parsed.data.photo === undefined ? undefined : [parsed.data.photo])
    const url = parsed.data.url === undefined ? null : findLink(parsed.data.url)
    if (parsed.data.url !== undefined && !url) return fail(400, 'bad_link')

    const ctx = await db.context(parsed.data.household_id)
    if (ctx === 'choose_household') return fail(400, 'choose_household')
    if (!ctx) return fail(403, 'not_in_household')
    if (!deps.provider) return fail(503, 'ai_unavailable')
    const today = (deps.today ?? quebecToday)()

    const kind = photos === undefined ? 'recipe' : 'photo'
    const amount = photos?.length ?? 1
    let used: number
    try {
      used = await db.useRecipeQuota(ctx.householdId, kind, amount)
    } catch (e) {
      // The "recipes and list" level uses no photo requests (the app hides the button).
      if ((e as Error)?.message === 'not_allowed') return fail(403, 'not_allowed')
      throw e
    }
    const limit = DAILY_LIMITS[kind]
    if (used > limit) {
      // Refused, not read: the photos that would still have fitted today stay available.
      await db.refundRecipeQuota(ctx.householdId, kind, amount).catch((err) => log(`read-recipe-link refund failed: ${(err as Error)?.message}`))
      return fail(429, 'household_limit', { limit })
    }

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
    if (!url) {
      // A copied or photographed recipe: no source, nothing to check against a page.
      let copied
      try {
        copied = await deps.provider.readCopiedRecipe(input, photos !== undefined ? { photos } : { text: text ?? '' })
      } catch (e) {
        await db.refundRecipeQuota(ctx.householdId, kind, amount).catch((err) => log(`read-recipe-link refund failed: ${(err as Error)?.message}`))
        if (e instanceof AIError) {
          log(`read-recipe-link ${kind} ${e.code}: ${e.message}`)
          return fail(AI_STATUS[e.code], e.code)
        }
        throw e
      }
      const [recipe] = normalizeRecipes(copied.value, ctx.inventory, { mealType: 'supper', mealFixed: false, hiddenKeys: new Set() })
      const extra = { site: null, kind, used, limit, model: copied.model }
      return json(200, recipe ? { recipe: { ...recipe, source: null, copied: photos === undefined ? 'text' : 'photo' }, ...extra } : { recipe: null, reason: 'not_recipe', ...extra })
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
