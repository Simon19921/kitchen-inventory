// Gemini (Google AI Studio, free tier) behind AIProvider.
//
// Each task has an ordered list of models. A model at its free-tier limit (HTTP 429), unknown
// to the key (404), refusing the request options (400) or failing (5xx) is skipped for the
// next one. Output must match the JSON schema; a bad answer is retried once on the same model.
// Photos and text are never logged: only model, status and timing.
import {
  AIError, type AIProvider, type AIResult, type CopiedRecipe, type DetectContext, type OnRecipe, type PageResult, type PhotoInput, type RecipeInput, type SearchResult,
  type StreamResult, type TextContext, type UrlRetrieval,
} from './provider.ts'
import { checkItemSystemPrompt, checkItemUserText, detectSystemPrompt, detectUserText, textSystemPrompt, textUserText, translateSystemPrompt, translateUserText } from './prompts.ts'
import {
  checkItemJsonSchema, checkItemOut, detectJsonSchema, detectOut, textJsonSchema, textOut, translateJsonSchema, translateOut,
  type TextOut, type DetectedItemOut, type ItemCheck, type ItemToCheck, type Language, type TranslatedName,
} from './schemas.ts'
import type { GroundingMetadata } from './recipes/grounding.ts'
import { flyerJsonSchema, flyerOut, flyerSystemPrompt, flyerUserText, type FlyerContext, type FlyerDealOut } from './flyer.ts'
import { copiedSystemPrompt, copiedUserText, linkSystemPrompt, linkUserText, recipeSystemPrompt, recipeUserText, searchSystemPrompt } from './recipes/prompts.ts'
import { askJsonSchema, askOut, askSystemPrompt, askUserText, type RecipeQuestion } from './recipes/ask.ts'
import { editJsonSchema, editOut, editSystemPrompt, editUserText, type RecipeChange, type RecipeEdit } from './recipes/edit.ts'
import { recipeOut, recipesJsonSchema, recipesOut, type RecipeOut } from './recipes/schemas.ts'
import { RecipeStreamParser, SseDecoder } from './recipes/stream.ts'
import type { RecipeSite } from './recipes/sites.ts'
import type { z } from 'zod'

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models'

/** No second look when the first answer took longer: both must fit in the function's time. */
const SECOND_LOOK_AFTER_MS = 45_000

/** The second look: what is already listed, and the request for anything else. */
function secondLookText(items: DetectedItemOut[]): string {
  const listed = items.map((it) => `- ${it.name} (photo ${it.photo})`).join('\n') || '(nothing yet)'
  return `Already listed from these photos:\n${listed}\n\nLook again, shelf by shelf, door bin by door bin, including the back, the corners and items partly hidden behind others. List only food or drinks that are NOT in the list above, with the same rules. If there are none, return an empty list.`
}

export type GeminiConfig = {
  apiKey: string
  /** Best first. Photo analysis needs image input. */
  visionModels: string[]
  textModels: string[]
  /** Recipes the AI writes itself (default: the text models). */
  recipeModels?: string[]
  /** Recipes found with Google Search: only models with free grounding (Gemini 2.5 Flash-Lite). */
  searchModels?: string[]
  /** Shared recipe links, read with the URL context tool (default: the recipe models; Gemma has no tools). */
  linkModels?: string[]
  fetch?: typeof fetch
  log?: (line: string) => void
  /** Per call, in ms. The whole function must stay under the platform limit (150 s). */
  timeoutMs?: number
  /** Overall budget across fallbacks, in ms. */
  budgetMs?: number
  /** How finely photos are read (default high: it reads small labels on crowded shelves better).
   *  Ultra high (about 2,240 tokens a photo) can only be set on each photo, not for the request. */
  mediaResolution?: MediaResolution
  /** Thinking for photos (default low). Higher may find more food but takes longer. */
  photoThinking?: ThinkingLevel
  /** A second request per photo asking only for food the first answer missed (default off). */
  secondLook?: boolean
  /** Models for the second look, best first (default: the model that gave the first answer).
   *  Another model has its own per-minute and daily quota. */
  secondLookModels?: string[]
  /** No new call with less time than this left in the budget: it could not finish. */
  minCallMs?: number
}

export type MediaResolution = 'MEDIA_RESOLUTION_MEDIUM' | 'MEDIA_RESOLUTION_HIGH' | 'MEDIA_RESOLUTION_ULTRA_HIGH'
export type ThinkingLevel = 'LOW' | 'MEDIUM' | 'HIGH'

type Part = { text: string } | { inlineData: { mimeType: string; data: string }; mediaResolution?: { level: MediaResolution } }

type Attempt = { model: string; status: number | 'timeout' | 'bad_output' | 'network' }

/** Options each model family accepts. Gemma models take no thinking or schema settings. */
function generationConfig(model: string, schema: object, withImages: boolean, mediaResolution: MediaResolution, thinkingLevel: ThinkingLevel = 'LOW') {
  const gemma = model.startsWith('gemma')
  // Ultra high is set on each photo instead (the request-wide setting doesn't take it).
  const requestWide = withImages && !gemma && mediaResolution !== 'MEDIA_RESOLUTION_ULTRA_HIGH'
  return {
    responseMimeType: 'application/json',
    ...(gemma ? {} : { responseJsonSchema: schema }),
    ...(requestWide ? { mediaResolution } : {}),
    // Fast, cheap answers: these tasks need little reasoning.
    ...(gemma ? {} : { thinkingConfig: { thinkingLevel } }),
  }
}

/** Text of the first candidate, without thought parts. Handles a ```json fence. */
export function extractJsonText(body: unknown): string | null {
  const parts = (body as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] })?.candidates?.[0]
    ?.content?.parts
  if (!parts) return null
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)
  return fenced ? fenced[1] : text || null
}

export class GeminiProvider implements AIProvider {
  get canSearch(): boolean {
    return this.cfg.searchModels.length > 0
  }

  private readonly cfg: Required<Omit<GeminiConfig, 'log' | 'photoThinking' | 'secondLookModels'>> & { log: (l: string) => void; photoThinking?: ThinkingLevel; secondLookModels?: string[] }

  constructor(cfg: GeminiConfig) {
    this.cfg = {
      recipeModels: cfg.textModels,
      linkModels: (cfg.recipeModels ?? cfg.textModels).filter((m) => !m.startsWith('gemma')),
      searchModels: DEFAULT_SEARCH_MODELS,
      fetch: globalThis.fetch.bind(globalThis),
      log: () => undefined,
      // A crowded pantry photo can take 30-50 s at high resolution; 60 s per call still leaves
      // the next model about 50 s of the budget.
      timeoutMs: 60_000,
      budgetMs: 110_000,
      minCallMs: 5_000,
      mediaResolution: 'MEDIA_RESOLUTION_HIGH',
      secondLook: false,
      ...cfg,
    }
  }

  async detectItems(photos: PhotoInput[], ctx: DetectContext): Promise<AIResult<DetectedItemOut[]>> {
    const labels = detectUserText(photos.map((p) => p.location), ctx.inventory)
    // Inventory first, then each photo right after its label.
    const parts: Part[] = [{ text: labels[0] }]
    const ultra = this.cfg.mediaResolution === 'MEDIA_RESOLUTION_ULTRA_HIGH'
    photos.forEach((p, i) => {
      parts.push({ text: labels[i + 1] })
      parts.push({
        inlineData: { mimeType: 'image/jpeg', data: p.base64Jpeg },
        ...(ultra ? { mediaResolution: { level: 'MEDIA_RESOLUTION_ULTRA_HIGH' as const } } : {}),
      })
    })
    const system = detectSystemPrompt(ctx.language, photos.map((p) => p.location), ctx.foodLanguage)
    const started = Date.now()
    const r = await this.run(this.cfg.visionModels, system, parts, detectJsonSchema, detectOut, true, this.cfg.photoThinking)
    if (!this.cfg.secondLook || Date.now() - started > SECOND_LOOK_AFTER_MS) return { value: r.value.items, model: r.model }
    // A second look on the same model, for food the first answer missed. Its failure keeps the first answer.
    try {
      const again = await this.run(this.cfg.secondLookModels?.length ? this.cfg.secondLookModels : [r.model], system, [...parts, { text: secondLookText(r.value.items) }], detectJsonSchema, detectOut, true,
        this.cfg.photoThinking, this.cfg.budgetMs - (Date.now() - started))
      const seen = new Set(r.value.items.map((it) => `${it.photo}:${it.canonical_name.toLowerCase()}`))
      const more = again.value.items.filter((it) => !seen.has(`${it.photo}:${it.canonical_name.toLowerCase()}`))
      return { value: [...r.value.items, ...more], model: r.model }
    } catch (e) {
      this.cfg.log(`second look failed: ${(e as Error).message}`)
      return { value: r.value.items, model: r.model }
    }
  }

  async parseInventoryText(sentence: string, ctx: TextContext): Promise<AIResult<TextOut>> {
    const parts: Part[] = [{ text: textUserText(sentence, ctx.inventory) }]
    const r = await this.run(this.cfg.textModels, textSystemPrompt(ctx.language, ctx.foodLanguage), parts, textJsonSchema, textOut, false)
    return { value: r.value, model: r.model }
  }

  async translateNames(names: string[], to: Language): Promise<AIResult<TranslatedName[]>> {
    const parts: Part[] = [{ text: translateUserText(names) }]
    const r = await this.run(this.cfg.textModels, translateSystemPrompt(to), parts, translateJsonSchema, translateOut, false)
    return { value: r.value.names, model: r.model }
  }

  async checkItem(item: ItemToCheck, language: Language): Promise<AIResult<ItemCheck>> {
    const parts: Part[] = [{ text: checkItemUserText(item) }]
    return this.run(this.cfg.textModels, checkItemSystemPrompt(language), parts, checkItemJsonSchema, checkItemOut, false)
  }

  async readFlyer(pages: string[], ctx: FlyerContext): Promise<AIResult<FlyerDealOut[]>> {
    const ultra = this.cfg.mediaResolution === 'MEDIA_RESOLUTION_ULTRA_HIGH'
    const parts: Part[] = [{ text: flyerUserText(ctx.list) }]
    for (const data of pages) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data }, ...(ultra ? { mediaResolution: { level: 'MEDIA_RESOLUTION_ULTRA_HIGH' as const } } : {}) })
    }
    const r = await this.run(this.cfg.visionModels, flyerSystemPrompt(ctx), parts, flyerJsonSchema, flyerOut, true)
    return { value: r.value.deals, model: r.model }
  }

  async askRecipe(q: RecipeQuestion): Promise<AIResult<string>> {
    const r = await this.run(this.cfg.recipeModels, askSystemPrompt(q), [{ text: askUserText(q) }], askJsonSchema, askOut, false)
    return { value: r.value.answer, model: r.model }
  }

  async editRecipe(q: RecipeEdit): Promise<AIResult<RecipeChange>> {
    return this.run(this.cfg.recipeModels, editSystemPrompt(q), [{ text: editUserText(q) }], editJsonSchema, editOut(q.recipe), false)
  }

  async suggestRecipes(input: RecipeInput): Promise<AIResult<RecipeOut[]>> {
    const parts = recipeParts(input)
    const r = await this.run(this.cfg.recipeModels, recipeSystemPrompt(input.ask), parts, recipesJsonSchema, recipesOut, false)
    return { value: r.value.recipes, model: r.model }
  }

  /**
   * The same request as suggestRecipes, read as it is written. The same models in the same order
   * as run() while no recipe has been handed over. After that, a break ends the answer: another
   * model would repeat dishes.
   */
  async streamRecipes(input: RecipeInput, onRecipe: OnRecipe): Promise<StreamResult> {
    if (!this.cfg.apiKey) throw new AIError('ai_unavailable', 'no API key')
    const system = recipeSystemPrompt(input.ask)
    const parts = recipeParts(input)
    const started = Date.now()
    const attempts: Attempt[] = []

    models: for (const model of this.cfg.recipeModels) {
      for (let tryNo = 0; tryNo < 2; tryNo++) {
        const left = this.cfg.budgetMs - (Date.now() - started)
        if (left < this.cfg.minCallMs) break models
        const t0 = Date.now()
        let delivered = 0
        let firstMs = 0
        const skipped = { n: 0 }
        const outcome = await this.streamCall(model, system, parts, Math.min(this.cfg.timeoutMs, left), skipped, async (recipe) => {
          if (delivered++ === 0) firstMs = Date.now() - t0
          await onRecipe(recipe)
        })
        const counts = `${delivered ? ` first_ms=${firstMs}` : ''} recipes=${delivered}${skipped.n ? ` skipped=${skipped.n}` : ''}`
        const ms = Date.now() - t0
        if (outcome === 'ok' && (delivered > 0 || skipped.n === 0)) {
          this.cfg.log(`ai ok model=${model} ms=${ms}${counts}`)
          return { model, complete: true }
        }
        const status = outcome === 'ok' ? 'bad_output' : outcome
        this.cfg.log(`ai fail model=${model} status=${status} ms=${ms}${counts}`)
        if (delivered > 0) return { model, complete: false }
        attempts.push({ model, status })
        if (status === 401 || status === 403) throw new AIError('ai_unavailable', `key refused (${status})`)
        if (status !== 'bad_output') break // next model
      }
    }

    if (attempts.some((a) => a.status === 429)) throw new AIError('ai_busy', summary(attempts))
    if (attempts.length > 0 && attempts.every((a) => a.status === 'bad_output')) throw new AIError('ai_bad_output', summary(attempts))
    throw new AIError('ai_unavailable', summary(attempts))
  }

  /** One streamed call: 'ok' when every recipe arrived, otherwise what went wrong. An error
   *  thrown by `onRecipe` is passed on. */
  private async streamCall(
    model: string,
    system: string,
    parts: Part[],
    timeoutMs: number,
    skipped: { n: number },
    onRecipe: OnRecipe,
  ): Promise<'ok' | Attempt['status']> {
    // One limit for the whole call: it stops the fetch and the reading of the answer.
    const signal = AbortSignal.timeout(timeoutMs)
    const broke = (e?: unknown): Attempt['status'] => (signal.aborted || (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network')
    let res: Response
    try {
      res = await this.cfg.fetch(`${ENDPOINT}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, this.request(model, system, parts, recipesJsonSchema, false, signal))
    } catch (e) {
      return broke(e)
    }
    if (!res.ok) {
      await res.body?.cancel()
      return res.status
    }
    if (!res.body) return 'network'

    const reader = res.body.getReader()
    const stop = () => void reader.cancel().catch(() => undefined)
    signal.addEventListener('abort', stop)
    const sse = new SseDecoder()
    const json = new RecipeStreamParser()
    let finish: string | undefined
    let error: number | null = null
    let failed: Attempt['status'] | null = null
    try {
      for (let done = false; !done && !json.closed && !json.tooLong && error === null; ) {
        let events: string[]
        try {
          const chunk = await reader.read()
          done = chunk.done
          events = chunk.done ? sse.end() : sse.push(chunk.value)
        } catch (e) {
          failed = broke(e)
          break
        }
        for (const data of events) {
          const event = parseJson(data) as StreamEvent | undefined
          if (event?.error) error = Number(event.error.code) || 500
          const candidate = event?.candidates?.[0]
          if (candidate?.finishReason) finish = candidate.finishReason
          const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('')
          for (const element of json.push(text)) {
            const checked = recipeOut.safeParse(element)
            if (checked.success) await onRecipe(checked.data)
            else skipped.n++
          }
        }
        error ??= sse.errorCode()
      }
    } finally {
      signal.removeEventListener('abort', stop)
      stop()
    }
    skipped.n += json.unreadable
    if (json.closed) return 'ok'
    if (failed) return failed
    if (signal.aborted) return 'timeout'
    if (error !== null) return error
    // Ended by the model (cut short, refused, or not the shape asked for), or cut on the way.
    return finish || json.tooLong ? 'bad_output' : 'network'
  }

  /**
   * Google Search grounding. Gemini 2.5 can't combine search with a JSON schema, so the JSON
   * shape is in the prompt and checked here. Each try is a grounded request (about 20 a day for
   * the whole project), so there is no retry on a bad answer.
   */
  async searchRecipe(input: RecipeInput, site: RecipeSite): Promise<AIResult<SearchResult>> {
    if (!this.cfg.apiKey) throw new AIError('ai_unavailable', 'no API key')
    const attempts: Attempt[] = []
    const body = {
      systemInstruction: { parts: [{ text: searchSystemPrompt(input.ask, site) }] },
      contents: [{ role: 'user', parts: [{ text: recipeUserText({ ...input, ask: input.text, language: input.ask.language, hiddenTitles: input.ask.hiddenTitles, disliked: input.ask.disliked, favorites: input.ask.favorites }) }] }],
      tools: [{ google_search: {} }],
    }
    for (const model of this.cfg.searchModels) {
      const t0 = Date.now()
      try {
        const res = await this.cfg.fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.cfg.timeoutMs),
        })
        if (!res.ok) {
          // Google's own error message (never the user's text), e.g. why a model is refused.
          const why = await res.json().then((j) => String((j as { error?: { message?: unknown } })?.error?.message ?? '').slice(0, 200), () => '')
          this.cfg.log(`ai search fail model=${model} status=${res.status} ms=${Date.now() - t0}${why ? ` google="${why}"` : ''}`)
          if (res.status === 401 || res.status === 403) throw new AIError('ai_unavailable', `key refused (${res.status})`)
          attempts.push({ model, status: res.status })
          continue
        }
        const json = await res.json()
        const grounding = (json as { candidates?: { groundingMetadata?: GroundingMetadata }[] })?.candidates?.[0]?.groundingMetadata
        const text = extractJsonText(json)
        const checked = text === null ? null : recipesOut.safeParse(parseJson(text.replace(/^[^{]*/, '').replace(/[^}]*$/, '')))
        if (!checked?.success) {
          this.cfg.log(`ai search bad_output model=${model} ms=${Date.now() - t0}`)
          attempts.push({ model, status: 'bad_output' })
          continue
        }
        this.cfg.log(`ai search ok model=${model} ms=${Date.now() - t0} chunks=${grounding?.groundingChunks?.length ?? 0}`)
        return { value: { recipes: checked.data.recipes, grounding }, model }
      } catch (e) {
        if (e instanceof AIError) throw e
        const status = (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network'
        this.cfg.log(`ai search fail model=${model} status=${status} ms=${Date.now() - t0}`)
        attempts.push({ model, status })
      }
    }
    if (attempts.some((a) => a.status === 429)) throw new AIError('ai_busy', summary(attempts))
    if (attempts.length > 0 && attempts.every((a) => a.status === 'bad_output')) throw new AIError('ai_bad_output', summary(attempts))
    throw new AIError('ai_unavailable', summary(attempts))
  }

  /**
   * URL context: Google fetches the shared page (from its index, else live) and the model reads
   * it. Gemini 3 can combine the tool with a JSON schema (a preview feature): a model that refuses
   * it (HTTP 400) is asked once more with the shape in the prompt only. One request per model,
   * no retry on a bad answer: each one fetches the page again.
   */
  async readRecipePage(input: RecipeInput, url: string): Promise<AIResult<PageResult>> {
    if (!this.cfg.apiKey) throw new AIError('ai_unavailable', 'no API key')
    const started = Date.now()
    const attempts: Attempt[] = []
    models: for (const model of this.cfg.linkModels) {
      for (const withSchema of [true, false]) {
        const left = this.cfg.budgetMs - (Date.now() - started)
        if (left < this.cfg.minCallMs) break models
        const t0 = Date.now()
        const body = {
          systemInstruction: { parts: [{ text: linkSystemPrompt(input.ask) }] },
          contents: [{ role: 'user', parts: [{ text: linkUserText(url, input.inventory, input.today) }] }],
          tools: [{ urlContext: {} }],
          generationConfig: {
            ...(withSchema ? { responseMimeType: 'application/json', responseJsonSchema: recipesJsonSchema } : {}),
            thinkingConfig: { thinkingLevel: 'LOW' },
          },
        }
        try {
          const res = await this.cfg.fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(Math.min(this.cfg.timeoutMs, left)),
          })
          if (!res.ok) {
            const why = await res.json().then((j) => String((j as { error?: { message?: unknown } })?.error?.message ?? '').slice(0, 200), () => '')
            this.cfg.log(`ai link fail model=${model} status=${res.status} schema=${withSchema} ms=${Date.now() - t0}${why ? ` google="${why}"` : ''}`)
            if (res.status === 401 || res.status === 403) throw new AIError('ai_unavailable', `key refused (${res.status})`)
            attempts.push({ model, status: res.status })
            if (res.status === 400 && withSchema) continue // the same model, without the schema
            continue models
          }
          const json = await res.json()
          const retrieved = urlRetrievals(json)
          const text = extractJsonText(json)
          const checked = text === null ? null : recipesOut.safeParse(parseJson(text.replace(/^[^{]*/, '').replace(/[^}]*$/, '')))
          if (!checked?.success) {
            this.cfg.log(`ai link bad_output model=${model} ms=${Date.now() - t0} fetched=${retrieved.map((r) => r.status).join('+') || 'none'}`)
            attempts.push({ model, status: 'bad_output' })
            continue models
          }
          this.cfg.log(`ai link ok model=${model} ms=${Date.now() - t0} fetched=${retrieved.map((r) => r.status).join('+') || 'none'}`)
          return { value: { recipes: checked.data.recipes, retrieved }, model }
        } catch (e) {
          if (e instanceof AIError) throw e
          const status = (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network'
          this.cfg.log(`ai link fail model=${model} status=${status} ms=${Date.now() - t0}`)
          attempts.push({ model, status })
          continue models
        }
      }
    }
    if (attempts.some((a) => a.status === 429)) throw new AIError('ai_busy', summary(attempts))
    if (attempts.length > 0 && attempts.every((a) => a.status === 'bad_output')) throw new AIError('ai_bad_output', summary(attempts))
    throw new AIError('ai_unavailable', summary(attempts))
  }

  /** A recipe the user pasted (the recipe models) or photographed (the photo models). */
  async readCopiedRecipe(input: RecipeInput, from: CopiedRecipe): Promise<AIResult<RecipeOut[]>> {
    const photo = 'photos' in from
    const parts: Part[] = photo
      ? [...from.photos.map((data): Part => ({ inlineData: { mimeType: 'image/jpeg', data } })), { text: copiedUserText(null, input.inventory, input.today, from.photos.length) }]
      : [{ text: copiedUserText(from.text, input.inventory, input.today) }]
    const system = copiedSystemPrompt(input.ask, photo ? 'photo' : 'text')
    const r = await this.run(photo ? this.cfg.visionModels : this.cfg.recipeModels, system, parts, recipesJsonSchema, recipesOut, photo)
    return { value: r.value.recipes, model: r.model }
  }

  private async run<T>(
    models: string[],
    system: string,
    parts: Part[],
    schema: object,
    validator: z.ZodType<T>,
    withImages: boolean,
    thinking?: ThinkingLevel,
    budgetMs = this.cfg.budgetMs,
  ): Promise<AIResult<T>> {
    if (!this.cfg.apiKey) throw new AIError('ai_unavailable', 'no API key')
    const started = Date.now()
    const attempts: Attempt[] = []

    models: for (const model of models) {
      for (let tryNo = 0; tryNo < 2; tryNo++) {
        // Each call ends within the budget, so the function answers before the platform's limit.
        const left = budgetMs - (Date.now() - started)
        if (left < this.cfg.minCallMs) break models
        const t0 = Date.now()
        const outcome = await this.call(model, system, parts, schema, withImages, Math.min(this.cfg.timeoutMs, left), thinking)
        const ms = Date.now() - t0
        if (outcome.kind === 'ok') {
          const parsed = parseJson(outcome.text)
          const checked = parsed === undefined ? null : validator.safeParse(parsed)
          if (checked?.success) {
            this.cfg.log(`ai ok model=${model} ms=${ms}`)
            return { value: checked.data, model }
          }
          this.cfg.log(`ai bad_output model=${model} ms=${ms} try=${tryNo}`)
          attempts.push({ model, status: 'bad_output' })
          continue // retry once on the same model
        }
        this.cfg.log(`ai fail model=${model} status=${outcome.status} ms=${ms}`)
        attempts.push({ model, status: outcome.status })
        if (outcome.status === 401 || outcome.status === 403) throw new AIError('ai_unavailable', `key refused (${outcome.status})`)
        break // next model
      }
    }

    if (attempts.some((a) => a.status === 429)) throw new AIError('ai_busy', summary(attempts))
    if (attempts.length > 0 && attempts.every((a) => a.status === 'bad_output')) throw new AIError('ai_bad_output', summary(attempts))
    throw new AIError('ai_unavailable', summary(attempts))
  }

  /** The request for an answer in the JSON shape of `schema`, streamed or not. */
  private request(model: string, system: string, parts: Part[], schema: object, withImages: boolean, signal: AbortSignal, thinking?: ThinkingLevel): RequestInit {
    const gemma = model.startsWith('gemma')
    const body = {
      // Gemma has no system role on this API: the instructions go first in the user turn.
      ...(gemma ? {} : { systemInstruction: { parts: [{ text: system }] } }),
      contents: [{ role: 'user', parts: gemma ? [{ text: `${system}\n\nAnswer with JSON only.` }, ...parts] : parts }],
      generationConfig: generationConfig(model, schema, withImages, this.cfg.mediaResolution, thinking),
    }
    return { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.apiKey }, body: JSON.stringify(body), signal }
  }

  private async call(
    model: string,
    system: string,
    parts: Part[],
    schema: object,
    withImages: boolean,
    timeoutMs: number,
    thinking?: ThinkingLevel,
  ): Promise<{ kind: 'ok'; text: string } | { kind: 'fail'; status: Attempt['status'] }> {
    try {
      const res = await this.cfg.fetch(
        `${ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
        this.request(model, system, parts, schema, withImages, AbortSignal.timeout(timeoutMs), thinking),
      )
      if (!res.ok) {
        await res.body?.cancel()
        return { kind: 'fail', status: res.status }
      }
      const text = extractJsonText(await res.json())
      return text ? { kind: 'ok', text } : { kind: 'fail', status: 'bad_output' }
    } catch (e) {
      return { kind: 'fail', status: (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network' }
    }
  }
}

function recipeParts(input: RecipeInput): Part[] {
  return [{ text: recipeUserText({ ...input, ask: input.text, language: input.ask.language, hiddenTitles: input.ask.hiddenTitles, disliked: input.ask.disliked, favorites: input.ask.favorites }) }]
}

type StreamEvent = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  error?: { code?: unknown }
}

/** urlContextMetadata.urlMetadata of the first candidate: what Google could fetch. */
export function urlRetrievals(body: unknown): UrlRetrieval[] {
  const list = (body as { candidates?: { urlContextMetadata?: { urlMetadata?: { retrievedUrl?: unknown; urlRetrievalStatus?: unknown }[] } }[] })
    ?.candidates?.[0]?.urlContextMetadata?.urlMetadata
  if (!Array.isArray(list)) return []
  return list
    .filter((m) => typeof m?.retrievedUrl === 'string' && typeof m?.urlRetrievalStatus === 'string')
    .map((m) => ({ url: m.retrievedUrl as string, status: m.urlRetrievalStatus as string }))
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function summary(attempts: Attempt[]): string {
  return attempts.map((a) => `${a.model}:${a.status}`).join(', ') || 'no models configured'
}

/** Comma-separated model list from a secret, or the default. */
export function modelList(value: string | undefined, fallback: string[]): string[] {
  const list = (value ?? '').split(',').map((m) => m.trim()).filter(Boolean)
  return list.length > 0 ? list : fallback
}

// Defaults, best first. Exact IDs are checked by the "AI eval" workflow, which lists the
// models the key can use; override with the GEMINI_VISION_MODELS / GEMINI_TEXT_MODELS secrets.
// Photos, from the golden-photo eval (2026-12-18, one photo per request): 3.1 Flash-Lite found
// the most food (66%) with 83-86% of its answers right, in 5-10 s; the full Flash models were
// no better, took 30-45 s and often timed out or answered 503, and allow only 20 requests a day.
// 3.5 Flash-Lite is fast but found less (50%).
export const DEFAULT_VISION_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview']
// From the AI eval (2026-12-17): 3.1 Flash-Lite answered 28/28 sentences right; 3.5 Flash-Lite was
// right every time it answered but Google returned 503 (overloaded) on 8 of 28 calls; Gemma 4
// answered 503 or invalid JSON to all 14, so it is left out.
export const DEFAULT_TEXT_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash']
// Grounding with Google Search: none by default. On the free tier it exists only on Gemini 2.5
// Flash-Lite, which Google no longer opens to new projects ("no longer available to new users",
// HTTP 404 for this key, 2026-12-18); Gemini 3 and newer answer 429 (a free quota of 0). Set
// GEMINI_SEARCH_MODELS (e.g. on a project with billing) to turn "from <site>" searches on.
export const DEFAULT_SEARCH_MODELS: string[] = []
