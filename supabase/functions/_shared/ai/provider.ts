// The AI behind one interface (Development Plan section 5), so the provider can be swapped.
// Only food photos, inventory text and the user's sentence are sent. Nothing is stored.
import type { Category, ChangeOut, DetectedItemOut, Language, Location, PhotoSource } from './schemas.ts'
import type { GroundingMetadata } from './recipes/grounding.ts'
import type { RecipeAsk, RecipeInventoryItem } from './recipes/prompts.ts'
import type { PromptKey, RecipeOut } from './recipes/schemas.ts'
import type { RecipeSite } from './recipes/sites.ts'

/** What the AI is told about the current inventory, to propose updates instead of duplicates. */
export type InventoryContextItem = {
  id: string
  name: string
  canonicalName: string | null
  category: Category
  quantity: number | null
  unit: string | null
  location: Location
}

/** A photo and what it shows: a place, or groceries just bought (M6). */
export type PhotoInput = { base64Jpeg: string; location: PhotoSource }

export type DetectContext = { language: Language; inventory: InventoryContextItem[] }

export type TextContext = { language: Language; inventory: InventoryContextItem[] }

export type AIResult<T> = { value: T; model: string }

/** A recipe request: the rules (count, meal, filters, diet, hidden) and what the user asked. */
export type RecipeInput = {
  ask: RecipeAsk
  inventory: RecipeInventoryItem[]
  /** YYYY-MM-DD in Québec time. */
  today: string
  /** A typed request (chat). */
  text?: string
  promptKey?: PromptKey
  /** Chosen ingredients that every recipe must use. */
  mustUse?: RecipeInventoryItem[]
}

export type SearchResult = { recipes: RecipeOut[]; grounding: GroundingMetadata | undefined }

export interface AIProvider {
  detectItems(photos: PhotoInput[], context: DetectContext): Promise<AIResult<DetectedItemOut[]>>
  parseInventoryText(text: string, context: TextContext): Promise<AIResult<ChangeOut[]>>
  /** Recipes the AI writes itself from the inventory (no web search). */
  suggestRecipes(input: RecipeInput): Promise<AIResult<RecipeOut[]>>
  /** False when no search model is set: "from <site>" then opens a browser search at once. */
  readonly canSearch: boolean
  /** One real recipe from `site`, found with Google Search; the source comes from `grounding`. */
  searchRecipe(input: RecipeInput, site: RecipeSite): Promise<AIResult<SearchResult>>
}

export type AIErrorCode =
  /** Every model is at its free-tier limit right now (minute or day). */
  | 'ai_busy'
  /** No key, a bad key, or the provider keeps failing. */
  | 'ai_unavailable'
  /** The model kept returning something that is not the expected JSON. */
  | 'ai_bad_output'

export class AIError extends Error {
  readonly code: AIErrorCode
  constructor(code: AIErrorCode, detail?: string) {
    super(detail ?? code)
    this.code = code
  }
}
