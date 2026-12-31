// Cloudflare Workers AI (free: 10,000 "neurons" a day) behind AIProvider: the second AI, used only
// when every Gemini model is busy or down (owner answer 2026-12-18). Same prompts, same JSON
// schemas, same checks as Gemini; the answer goes through the same normalizing code.
//
// REST: POST https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{model}, with
// OpenAI-style messages (a photo is an image_url data URI) and response_format json_schema
// (JSON mode). Cloudflare doesn't use what is sent to train models. Photos and text are never
// logged: only model, status and timing.
import { AIError, type AIResult, type DetectContext, type DetectResult, type PhotoInput, type RecipeInput, type TextContext } from './provider.ts'
import { checkItemSystemPrompt, checkItemUserText, detectSystemPrompt, detectUserText, lookAgainText, textSystemPrompt, textUserText, translateSystemPrompt, translateUserText } from './prompts.ts'
import {
  checkItemJsonSchema, checkItemOut, detectJsonSchema, detectOut, textJsonSchema, textOut, translateJsonSchema, translateOut,
  type TextOut, type DetectedItemOut, type ItemCheck, type ItemToCheck, type Language, type TranslatedName,
} from './schemas.ts'
import { recipeSystemPrompt, recipeUserText } from './recipes/prompts.ts'
import { askJsonSchema, askOut, askSystemPrompt, askUserText, type RecipeQuestion } from './recipes/ask.ts'
import { editJsonSchema, editOut, editSystemPrompt, editUserText, type RecipeChange, type RecipeEdit } from './recipes/edit.ts'
import { recipesJsonSchema, recipesOut, type RecipeOut } from './recipes/schemas.ts'
import type { z } from 'zod'
import { flyerJsonSchema, flyerOut, flyerSystemPrompt, flyerUserText, type FlyerContext, type FlyerDealOut } from './flyer.ts'
import { listJsonSchema, listOut, listSystemPrompt, listUserText, type ListLineOut } from './list.ts'

/** Vision models, best first (llama-4-scout reads photos; Mistral Small 3.1 as its backup). */
export const DEFAULT_WORKERS_VISION_MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/mistralai/mistral-small-3.1-24b-instruct']
export const DEFAULT_WORKERS_TEXT_MODELS = ['@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/meta/llama-3.3-70b-instruct-fp8-fast']

export type WorkersAIConfig = {
  accountId: string
  apiToken: string
  visionModels?: string[]
  textModels?: string[]
  fetch?: typeof fetch
  log?: (line: string) => void
  /** Per call, in ms. */
  timeoutMs?: number
}

type Content = string | ({ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } })[]
type Message = { role: 'system' | 'user'; content: Content }
type Attempt = { model: string; status: number | 'timeout' | 'bad_output' | 'network' | 'quota' }

/** The JSON in a Workers AI answer: `result.response` is an object in JSON mode, or text (maybe fenced). */
export function workersJson(body: unknown): unknown {
  const response = (body as { result?: { response?: unknown } })?.result?.response
  if (response && typeof response === 'object') return response
  if (typeof response !== 'string') return undefined
  const text = response.trim()
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/)
  try {
    return JSON.parse(fenced ? fenced[1] : text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''))
  } catch {
    return undefined
  }
}

export class WorkersAIProvider {
  private readonly cfg: Required<WorkersAIConfig>

  constructor(cfg: WorkersAIConfig) {
    this.cfg = {
      visionModels: DEFAULT_WORKERS_VISION_MODELS,
      textModels: DEFAULT_WORKERS_TEXT_MODELS,
      fetch: globalThis.fetch.bind(globalThis),
      log: () => undefined,
      timeoutMs: 45_000,
      ...cfg,
    }
  }

  async detectItems(photos: PhotoInput[], ctx: DetectContext, timeoutMs?: number): Promise<DetectResult> {
    const labels = detectUserText(photos.map((p) => p.location), ctx.inventory)
    const content: Content = [{ type: 'text', text: labels[0] }]
    photos.forEach((p, i) => {
      content.push({ type: 'text', text: labels[i + 1] })
      content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p.base64Jpeg}` } })
    })
    if (ctx.listed) content.push({ type: 'text', text: lookAgainText(ctx.listed) })
    const system = detectSystemPrompt(ctx.language, photos.map((p) => p.location), ctx.foodLanguage)
    const r = await this.run(this.cfg.visionModels, [{ role: 'system', content: system }, { role: 'user', content }], detectJsonSchema, detectOut, 4096, timeoutMs)
    return { value: r.value.items, model: r.model, unnamed: r.value.unnamed, otherLines: r.value.other_lines, receiptCount: r.value.receipt_count }
  }

  async parseInventoryText(sentence: string, ctx: TextContext, timeoutMs?: number): Promise<AIResult<TextOut>> {
    const messages: Message[] = [
      { role: 'system', content: textSystemPrompt(ctx.language, ctx.foodLanguage) },
      { role: 'user', content: textUserText(sentence, ctx.inventory) },
    ]
    const r = await this.run(this.cfg.textModels, messages, textJsonSchema, textOut, 2048, timeoutMs)
    return { value: r.value, model: r.model }
  }

  async translateNames(names: string[], to: Language, timeoutMs?: number): Promise<AIResult<TranslatedName[]>> {
    const messages: Message[] = [
      { role: 'system', content: translateSystemPrompt(to) },
      { role: 'user', content: translateUserText(names) },
    ]
    const r = await this.run(this.cfg.textModels, messages, translateJsonSchema, translateOut, 4096, timeoutMs)
    return { value: r.value.names, model: r.model }
  }

  async checkItem(item: ItemToCheck, language: Language, timeoutMs?: number): Promise<AIResult<ItemCheck>> {
    const messages: Message[] = [
      { role: 'system', content: checkItemSystemPrompt(language) },
      { role: 'user', content: checkItemUserText(item) },
    ]
    return this.run(this.cfg.textModels, messages, checkItemJsonSchema, checkItemOut, 512, timeoutMs)
  }

  async readFlyer(pages: string[], ctx: FlyerContext, timeoutMs?: number): Promise<AIResult<FlyerDealOut[]>> {
    const content: Content = [{ type: 'text', text: flyerUserText(ctx.list) }]
    for (const data of pages) content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${data}` } })
    const r = await this.run(this.cfg.visionModels, [{ role: 'system', content: flyerSystemPrompt(ctx) }, { role: 'user', content }], flyerJsonSchema, flyerOut, 4096, timeoutMs)
    return { value: r.value.deals, model: r.model }
  }

  async readList(photos: string[], timeoutMs?: number): Promise<AIResult<ListLineOut[]>> {
    const content: Content = [{ type: 'text', text: listUserText(photos.length) }]
    for (const data of photos) content.push({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${data}` } })
    const r = await this.run(this.cfg.visionModels, [{ role: 'system', content: listSystemPrompt() }, { role: 'user', content }], listJsonSchema, listOut, 4096, timeoutMs)
    return { value: r.value.lines, model: r.model }
  }

  async askRecipe(q: RecipeQuestion, timeoutMs?: number): Promise<AIResult<string>> {
    const messages: Message[] = [
      { role: 'system', content: askSystemPrompt(q) },
      { role: 'user', content: askUserText(q) },
    ]
    const r = await this.run(this.cfg.textModels, messages, askJsonSchema, askOut, 1024, timeoutMs)
    return { value: r.value.answer, model: r.model }
  }

  async editRecipe(q: RecipeEdit, timeoutMs?: number): Promise<AIResult<RecipeChange>> {
    const messages: Message[] = [
      { role: 'system', content: editSystemPrompt(q) },
      { role: 'user', content: editUserText(q) },
    ]
    return this.run(this.cfg.textModels, messages, editJsonSchema, editOut(q.recipe), 4096, timeoutMs)
  }

  async suggestRecipes(input: RecipeInput, timeoutMs?: number): Promise<AIResult<RecipeOut[]>> {
    const messages: Message[] = [
      { role: 'system', content: recipeSystemPrompt(input.ask) },
      { role: 'user', content: recipeUserText({ ...input, ask: input.text, language: input.ask.language, hiddenTitles: input.ask.hiddenTitles, disliked: input.ask.disliked, favorites: input.ask.favorites }) },
    ]
    const r = await this.run(this.cfg.textModels, messages, recipesJsonSchema, recipesOut, 4096, timeoutMs)
    return { value: r.value.recipes, model: r.model }
  }

  private async run<T>(models: string[], messages: Message[], schema: object, validator: z.ZodType<T>, maxTokens: number, timeoutMs = this.cfg.timeoutMs): Promise<AIResult<T>> {
    if (!this.cfg.accountId || !this.cfg.apiToken) throw new AIError('ai_unavailable', 'no Workers AI account or token')
    const started = Date.now()
    const attempts: Attempt[] = []
    for (const model of models) {
      const left = timeoutMs - (Date.now() - started)
      if (left < 5_000) break
      const t0 = Date.now()
      try {
        const res = await this.cfg.fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(this.cfg.accountId)}/ai/run/${model}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.cfg.apiToken}` },
          body: JSON.stringify({ messages, response_format: { type: 'json_schema', json_schema: schema }, max_tokens: maxTokens, temperature: 0.2 }),
          signal: AbortSignal.timeout(left),
        })
        const ms = Date.now() - t0
        if (!res.ok) {
          // Cloudflare's own error codes (never the user's text): 4006 is the day's free neurons used up.
          const codes = await res.json().then((j) => ((j as { errors?: { code?: unknown }[] })?.errors ?? []).map((e) => String(e.code)).join('+'), () => '')
          this.cfg.log(`workers-ai fail model=${model} status=${res.status} ms=${ms}${codes ? ` codes=${codes}` : ''}`)
          if (res.status === 401 || res.status === 403) throw new AIError('ai_unavailable', `token refused (${res.status})`)
          attempts.push({ model, status: res.status === 429 || codes.includes('4006') ? 'quota' : res.status })
          continue
        }
        const checked = validator.safeParse(workersJson(await res.json()))
        if (checked.success) {
          this.cfg.log(`workers-ai ok model=${model} ms=${ms}`)
          return { value: checked.data, model }
        }
        this.cfg.log(`workers-ai bad_output model=${model} ms=${ms}`)
        attempts.push({ model, status: 'bad_output' })
      } catch (e) {
        if (e instanceof AIError) throw e
        const status = (e as Error)?.name === 'TimeoutError' ? 'timeout' : 'network'
        this.cfg.log(`workers-ai fail model=${model} status=${status} ms=${Date.now() - t0}`)
        attempts.push({ model, status })
      }
    }
    const summary = attempts.map((a) => `${a.model}:${a.status}`).join(', ') || 'no time left'
    if (attempts.some((a) => a.status === 'quota')) throw new AIError('ai_busy', summary)
    if (attempts.length > 0 && attempts.every((a) => a.status === 'bad_output')) throw new AIError('ai_bad_output', summary)
    throw new AIError('ai_unavailable', summary)
  }
}
