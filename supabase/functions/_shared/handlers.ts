// HTTP handling for the AI functions, written against small interfaces so it runs (and is
// tested) the same in Deno and Node. Never logs photos, sentences or inventory.
import { AIError, type AIProvider, type InventoryContextItem } from './ai/provider.ts'
import { normalizeChanges, normalizeCheck, normalizeDetected, normalizeTranslations } from './ai/normalize.ts'
import { analyzePhotoRequest, checkItemRequest, parseTextRequest, translateNamesRequest, type Language } from './ai/schemas.ts'
import { DAILY_LIMITS, type QuotaKind } from './limits.ts'
import { flyerEnded, normalizeFlyer, readFlyerRequest } from './ai/flyer.ts'
import { normalizeList, readListRequest } from './ai/list.ts'
import { quebecToday } from './recipes/handler.ts'
import { CORS_HEADERS } from './cors.ts'

/** Database access as the calling user (Row-Level Security applies). */
export interface UserDb {
  /** null when the token is missing, expired or invalid. */
  userId(): Promise<string | null>
  /** Counts `amount` toward the household's limit (photos, or typed requests); returns the day's total.
   *  Without a household id the caller's only household is used; with several it throws
   *  'choose_household', and with an id the caller is not in, 'not_in_household'. */
  useQuota(kind: QuotaKind, amount: number, householdId?: string): Promise<number>
  /** Gives back `amount` after the AI failed (server-side only). */
  refundQuota(kind: QuotaKind, amount: number, householdId?: string): Promise<void>
  /** The household's items (its only one when no id is given: useQuota has checked there is one). */
  inventory(householdId?: string): Promise<InventoryContextItem[]>
  /** The household's language: food names the AI writes are in it (the same household as inventory). */
  foodLanguage(householdId?: string): Promise<Language>
}

export type Deps = {
  /** null when the AI is not configured (no key). */
  provider: AIProvider | null
  db: (authorization: string) => UserDb
  log?: (line: string) => void
}

export { CORS_HEADERS }

export type ErrorCode =
  | 'not_authenticated'
  | 'not_in_household'
  | 'choose_household'
  | 'not_allowed'
  | 'bad_request'
  | 'household_limit'
  | 'ai_busy'
  | 'ai_unavailable'
  | 'ai_bad_output'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'content-type': 'application/json' } })
}

const fail = (status: number, error: ErrorCode, extra: Record<string, unknown> = {}) => json(status, { error, ...extra })

const AI_STATUS: Record<AIError['code'], number> = { ai_busy: 429, ai_unavailable: 503, ai_bad_output: 502 }

type Prepared<T> = { body: T; db: UserDb; used: number; limit: number; amount: number; householdId?: string }

/** Shared steps: CORS, method, sign-in, input check, household quota. */
async function prepare<T>(
  req: Request,
  deps: Deps,
  kind: QuotaKind,
  parse: (raw: unknown) => { success: true; data: T & { household_id?: string } } | { success: false },
  amountOf: (body: T) => number,
): Promise<Response | Prepared<T>> {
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
  const parsed = parse(raw)
  if (!parsed.success) return fail(400, 'bad_request')

  if (!deps.provider) return fail(503, 'ai_unavailable')

  const amount = amountOf(parsed.data)
  const householdId = parsed.data.household_id
  let used: number
  try {
    used = await db.useQuota(kind, amount, householdId)
  } catch (e) {
    const message = (e as Error).message
    if (message === 'not_in_household') return fail(403, 'not_in_household')
    if (message === 'choose_household') return fail(400, 'choose_household')
    // A "recipes and list" member can't change the inventory (member rights).
    if (message === 'not_allowed') return fail(403, 'not_allowed')
    throw e
  }
  const limit = DAILY_LIMITS[kind]
  if (used > limit) {
    // Not done, so not counted: a smaller batch of photos may still fit under the limit.
    await db.refundQuota(kind, amount, householdId).catch((err) => deps.log?.(`${kind} refund failed: ${(err as Error)?.message ?? 'unknown'}`))
    return fail(429, 'household_limit', { limit })
  }
  return { body: parsed.data, db, used, limit, amount, householdId }
}

/** The AI did not answer: the household gets its count back, then the error is reported. */
async function refundThenFail(e: unknown, p: Prepared<unknown>, kind: QuotaKind, deps: Deps, fn: string): Promise<Response> {
  await p.db.refundQuota(kind, p.amount, p.householdId).catch((err) => deps.log?.(`${fn} refund failed: ${(err as Error)?.message ?? 'unknown'}`))
  return aiFailure(e, deps, fn)
}

function aiFailure(e: unknown, deps: Deps, fn: string): Response {
  if (e instanceof AIError) {
    deps.log?.(`${fn} ${e.code}: ${e.message}`)
    return fail(AI_STATUS[e.code], e.code)
  }
  deps.log?.(`${fn} error: ${(e as Error)?.message ?? 'unknown'}`)
  return fail(503, 'ai_unavailable')
}

export async function handleAnalyzePhoto(req: Request, deps: Deps): Promise<Response> {
  try {
    // The photo limit counts photos: a request may carry up to 4.
    const p = await prepare(req, deps, 'photo', (raw) => analyzePhotoRequest.safeParse(raw), (b) => b.photos.length)
    if (p instanceof Response) return p
    const photos = p.body.photos.map((ph) => ({ base64Jpeg: ph.data, location: ph.location }))
    // From here on the request is counted: any failure gives it back.
    try {
      const [inventory, foodLanguage] = await Promise.all([p.db.inventory(p.householdId), p.db.foodLanguage(p.householdId)])
      const r = await deps.provider!.detectItems(photos, { language: p.body.language, foodLanguage, inventory, ...(p.body.listed ? { listed: p.body.listed } : {}) })
      const seen = new Set((p.body.listed ?? []).map((n) => n.toLowerCase()))
      const items = normalizeDetected(r.value.filter((i) => !seen.has(i.name.toLowerCase())), inventory, p.body.language, photos.map((ph) => ph.location))
      // A receipt read for the first time (not Look again, which lists only what is missing): its
      // lines that are not food and the count it prints, so the app can show the items bought.
      const receipt = photos.some((ph) => ph.location === 'receipt') && !p.body.listed
        ? { receipt: { others: r.otherLines ?? [], printed: r.receiptCount ?? null } }
        : {}
      return json(200, { items, unnamed: r.unnamed ?? null, ...receipt, model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'photo', deps, 'analyze-photo')
    }
  } catch (e) {
    return aiFailure(e, deps, 'analyze-photo')
  }
}

export async function handleParseText(req: Request, deps: Deps): Promise<Response> {
  try {
    const p = await prepare(req, deps, 'text', (raw) => parseTextRequest.safeParse(raw), () => 1)
    if (p instanceof Response) return p
    // From here on the request is counted: any failure gives it back.
    try {
      const [inventory, foodLanguage] = await Promise.all([p.db.inventory(p.householdId), p.db.foodLanguage(p.householdId)])
      const r = await deps.provider!.parseInventoryText(p.body.text, { language: p.body.language, foodLanguage, inventory })
      const changes = normalizeChanges(r.value.changes, inventory, p.body.language)
      // A recipe like a dish eaten out (2026-12-20): the app finds it with a recipe request.
      return json(200, { changes, recipe: r.value.recipe, cooked: r.value.cooked, model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'text', deps, 'parse-text-update')
    }
  } catch (e) {
    return aiFailure(e, deps, 'parse-text-update')
  }
}

/**
 * translate-names: after the household's language changed, the saved names (sent by the app:
 * inventory, list, regulars) into the new language, read here from the database. One typed
 * request of the day. The app shows the answers for review before renaming anything.
 */
export async function handleTranslateNames(req: Request, deps: Deps): Promise<Response> {
  try {
    const p = await prepare(req, deps, 'text', (raw) => translateNamesRequest.safeParse(raw), () => 1)
    if (p instanceof Response) return p
    try {
      const language = await p.db.foodLanguage(p.householdId)
      const r = await deps.provider!.translateNames(p.body.names, language)
      const names = normalizeTranslations(r.value, p.body.names)
      return json(200, { language, names, model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'text', deps, 'translate-names')
    }
  } catch (e) {
    return aiFailure(e, deps, 'translate-names')
  }
}

/**
 * Rename check (owner request 2026-12-19): after a person renames an item, whether its category
 * and amount still fit. Suggestions only: nothing is saved here. One typed request.
 */
export async function handleCheckItem(req: Request, deps: Deps): Promise<Response> {
  try {
    const p = await prepare(req, deps, 'text', (raw) => checkItemRequest.safeParse(raw), () => 1)
    if (p instanceof Response) return p
    try {
      const { household_id: _h, language, ...item } = p.body
      const r = await deps.provider!.checkItem(item, language)
      return json(200, { suggestion: normalizeCheck(r.value, item), model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'text', deps, 'check-item')
    }
  } catch (e) {
    return aiFailure(e, deps, 'check-item')
  }
}

/**
 * read-flyer (A1, owner approval 2026-12-20): the deals on flyer pages, matched to the shopping
 * list's lines the app sends. Counts as photos (one per page). Prices go back to the phone only.
 */
export async function handleReadFlyer(req: Request, deps: Deps): Promise<Response> {
  try {
    const p = await prepare(req, deps, 'photo', (raw) => readFlyerRequest.safeParse(raw), (b) => b.pages.length)
    if (p instanceof Response) return p
    try {
      const today = quebecToday()
      const foodLanguage = await p.db.foodLanguage(p.householdId)
      const r = await deps.provider!.readFlyer(p.body.pages, { language: p.body.language, foodLanguage, list: p.body.list, today })
      return json(200, { deals: normalizeFlyer(r.value, p.body.list, today), ended: r.value.filter((d) => flyerEnded(d, today)).length, model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'photo', deps, 'read-flyer')
    }
  } catch (e) {
    return aiFailure(e, deps, 'read-flyer')
  }
}

/**
 * read-list (owner request 2026-12-23): the lines of a photographed grocery list, for the person
 * to check. Nothing is saved here. Counts as photos (one per page).
 */
export async function handleReadList(req: Request, deps: Deps): Promise<Response> {
  try {
    const p = await prepare(req, deps, 'photo', (raw) => readListRequest.safeParse(raw), (b) => b.photos.length)
    if (p instanceof Response) return p
    try {
      const r = await deps.provider!.readList(p.body.photos)
      return json(200, { lines: normalizeList(r.value), model: r.model, used: p.used, limit: p.limit })
    } catch (e) {
      return await refundThenFail(e, p, 'photo', deps, 'read-list')
    }
  } catch (e) {
    return aiFailure(e, deps, 'read-list')
  }
}
