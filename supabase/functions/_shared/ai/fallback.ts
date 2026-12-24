// The first AI, then the second one when the first is busy or down (owner answer 2026-12-18:
// Cloudflare Workers AI after Gemini). Photos, flyers, written lists, typed changes, translations and recipes the AI
// writes can fall back; Google Search and shared links need Gemini's tools and never do.
import { AIError, type AIProvider, type AIResult, type CopiedRecipe, type DetectContext, type DetectResult, type OnRecipe, type PageResult, type PhotoInput, type RecipeInput, type SearchResult, type TextContext } from './provider.ts'
import type { TextOut, ItemCheck, ItemToCheck, Language, TranslatedName } from './schemas.ts'
import type { RecipeQuestion } from './recipes/ask.ts'
import type { RecipeChange, RecipeEdit } from './recipes/edit.ts'
import type { FlyerContext, FlyerDealOut } from './flyer.ts'
import type { ListLineOut } from './list.ts'
import type { RecipeOut } from './recipes/schemas.ts'
import type { RecipeSite } from './recipes/sites.ts'

/** What the second AI can do: the tasks that need no Google tool. Each call gets the time left. */
export interface SecondAI {
  detectItems(photos: PhotoInput[], ctx: DetectContext, timeoutMs?: number): Promise<DetectResult>
  parseInventoryText(sentence: string, ctx: TextContext, timeoutMs?: number): Promise<AIResult<TextOut>>
  translateNames(names: string[], to: Language, timeoutMs?: number): Promise<AIResult<TranslatedName[]>>
  checkItem(item: ItemToCheck, language: Language, timeoutMs?: number): Promise<AIResult<ItemCheck>>
  suggestRecipes(input: RecipeInput, timeoutMs?: number): Promise<AIResult<RecipeOut[]>>
  askRecipe(q: RecipeQuestion, timeoutMs?: number): Promise<AIResult<string>>
  editRecipe(q: RecipeEdit, timeoutMs?: number): Promise<AIResult<RecipeChange>>
  readFlyer(pages: string[], ctx: FlyerContext, timeoutMs?: number): Promise<AIResult<FlyerDealOut[]>>
  readList(photos: string[], timeoutMs?: number): Promise<AIResult<ListLineOut[]>>
}

export type FallbackConfig = {
  /** The whole request must answer within this (the platform stops a function at 150 s). */
  totalMs?: number
  /** No second AI with less time than this left. */
  minMs?: number
  log?: (line: string) => void
  now?: () => number
}

export class FallbackProvider implements AIProvider {
  private readonly totalMs: number
  private readonly minMs: number
  private readonly log: (line: string) => void
  private readonly now: () => number

  constructor(private readonly first: AIProvider, private readonly second: SecondAI, cfg: FallbackConfig = {}) {
    this.totalMs = cfg.totalMs ?? 140_000
    this.minMs = cfg.minMs ?? 15_000
    this.log = cfg.log ?? (() => undefined)
    this.now = cfg.now ?? Date.now
  }

  get canSearch(): boolean {
    return this.first.canSearch
  }

  private async either<R>(task: string, first: () => Promise<R>, second: (timeoutMs: number) => Promise<R>): Promise<R> {
    const started = this.now()
    try {
      return await first()
    } catch (e) {
      // A bad answer from the first AI says nothing about its availability: no second try.
      if (!(e instanceof AIError) || e.code === 'ai_bad_output') throw e
      const left = this.totalMs - (this.now() - started)
      if (left < this.minMs) throw e
      this.log(`ai fallback task=${task} after=${e.code}`)
      try {
        return await second(left)
      } catch (e2) {
        // Both failed: "busy" when either one was busy (try again later makes sense).
        if (e2 instanceof AIError && e.code === 'ai_busy') throw e
        throw e2
      }
    }
  }

  detectItems(photos: PhotoInput[], ctx: DetectContext) {
    return this.either('photo', () => this.first.detectItems(photos, ctx), (ms) => this.second.detectItems(photos, ctx, ms))
  }

  parseInventoryText(sentence: string, ctx: TextContext) {
    return this.either('text', () => this.first.parseInventoryText(sentence, ctx), (ms) => this.second.parseInventoryText(sentence, ctx, ms))
  }

  translateNames(names: string[], to: Language) {
    return this.either('translate', () => this.first.translateNames(names, to), (ms) => this.second.translateNames(names, to, ms))
  }

  checkItem(item: ItemToCheck, language: Language) {
    return this.either('check', () => this.first.checkItem(item, language), (ms) => this.second.checkItem(item, language, ms))
  }

  suggestRecipes(input: RecipeInput) {
    return this.either('recipes', () => this.first.suggestRecipes(input), (ms) => this.second.suggestRecipes(input, ms))
  }

  /** The second AI is not streamed: its recipes are handed over one after another. */
  streamRecipes(input: RecipeInput, onRecipe: OnRecipe) {
    return this.either(
      'recipes',
      () => this.first.streamRecipes(input, onRecipe),
      async (ms) => {
        const r = await this.second.suggestRecipes(input, ms)
        for (const recipe of r.value) await onRecipe(recipe)
        return { model: r.model, complete: true }
      },
    )
  }

  askRecipe(q: RecipeQuestion) {
    return this.either('ask', () => this.first.askRecipe(q), (ms) => this.second.askRecipe(q, ms))
  }

  editRecipe(q: RecipeEdit) {
    return this.either('edit', () => this.first.editRecipe(q), (ms) => this.second.editRecipe(q, ms))
  }

  readFlyer(pages: string[], ctx: FlyerContext) {
    return this.either('flyer', () => this.first.readFlyer(pages, ctx), (ms) => this.second.readFlyer(pages, ctx, ms))
  }

  readList(photos: string[]) {
    return this.either('list', () => this.first.readList(photos), (ms) => this.second.readList(photos, ms))
  }

  searchRecipe(input: RecipeInput, site: RecipeSite): Promise<AIResult<SearchResult>> {
    return this.first.searchRecipe(input, site)
  }

  readRecipePage(input: RecipeInput, url: string): Promise<AIResult<PageResult>> {
    return this.first.readRecipePage(input, url)
  }

  readCopiedRecipe(input: RecipeInput, from: CopiedRecipe): Promise<AIResult<RecipeOut[]>> {
    return this.first.readCopiedRecipe(input, from)
  }
}
