// The AI behind one interface (Development Plan section 5), so the provider can be swapped.
// Only food photos, inventory text and the user's sentence are sent. Nothing is stored.
import type { Category, TextOut, DetectedItemOut, ItemCheck, ItemToCheck, Language, Location, OtherLine, PhotoSource, TranslatedName } from './schemas.ts'
import type { FlyerContext, FlyerDealOut } from './flyer.ts'
import type { ListLineOut } from './list.ts'
import type { GroundingMetadata } from './recipes/grounding.ts'
import type { RecipeQuestion } from './recipes/ask.ts'
import type { RecipeChange, RecipeEdit } from './recipes/edit.ts'
import type { RecipeAsk, RecipeInventoryItem } from './recipes/prompts.ts'
import type { Occasion, PromptKey, RecipeOut } from './recipes/schemas.ts'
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

/** language: the person's; foodLanguage: the household's, for food names (default: language). */
export type DetectContext = {
  language: Language
  foodLanguage?: Language
  inventory: InventoryContextItem[]
  /** Look again at one photo: the names already found in it. Only what they miss comes back. */
  listed?: string[]
}

/** `unnamed`: other packages seen but not told apart, as the AI counts them. Receipts: `otherLines`,
 *  the articles bought that are not food, and `receiptCount`, the number of items the receipt prints. */
export type DetectResult = AIResult<DetectedItemOut[]> & { unnamed?: number; otherLines?: OtherLine[]; receiptCount?: number }

export type TextContext = { language: Language; foodLanguage?: Language; inventory: InventoryContextItem[] }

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
  /** A season or holiday (M10). */
  occasion?: Occasion
  /** Chosen ingredients that every recipe must use. */
  mustUse?: RecipeInventoryItem[]
}

export type SearchResult = { recipes: RecipeOut[]; grounding: GroundingMetadata | undefined }

/** What Google reports for each link the URL context tool tried to fetch. */
export type UrlRetrieval = { url: string; status: string }
export type PageResult = { recipes: RecipeOut[]; retrieved: UrlRetrieval[] }

/** A recipe the user copied from a page or a message (text), or photographed in a cookbook
 *  (a JPEG, base64). Neither is kept. */
/** photos: one to three, pages of the same recipe in order (2026-12-19). */
export type CopiedRecipe = { text: string } | { photos: string[] }

export type OnRecipe = (recipe: RecipeOut) => void | Promise<void>
export type StreamResult = { model: string; complete: boolean }

export interface AIProvider {
  detectItems(photos: PhotoInput[], context: DetectContext): Promise<DetectResult>
  parseInventoryText(text: string, context: TextContext): Promise<AIResult<TextOut>>
  /** Recipes the AI writes itself from the inventory (no web search). */
  suggestRecipes(input: RecipeInput): Promise<AIResult<RecipeOut[]>>
  /** The same recipes, each handed over as soon as the AI has written it, in order. Resolves when
   *  the answer ends: `complete` is false when it broke after at least one recipe. Rejects with an
   *  AIError when none could be handed over. */
  streamRecipes(input: RecipeInput, onRecipe: OnRecipe): Promise<StreamResult>
  /** False when no search model is set: "from <site>" then opens a browser search at once. */
  readonly canSearch: boolean
  /** One real recipe from `site`, found with Google Search; the source comes from `grounding`. */
  searchRecipe(input: RecipeInput, site: RecipeSite): Promise<AIResult<SearchResult>>
  /** The recipe on a page the user shared (M7), read by Google with the URL context tool.
   *  `retrieved` says whether Google could fetch it: only then is the link shown as the source. */
  readRecipePage(input: RecipeInput, url: string): Promise<AIResult<PageResult>>
  /** The recipe in text the user pasted or shared, or in a photo of a cookbook page; [] when
   *  there is none. */
  readCopiedRecipe(input: RecipeInput, from: CopiedRecipe): Promise<AIResult<RecipeOut[]>>
  /** Saved food names into `to` (the household's new language); names already in it are left out. */
  translateNames(names: string[], to: Language): Promise<AIResult<TranslatedName[]>>
  /** After a rename: the category that fits the new name, and whether the amount still makes
   *  sense (owner request 2026-12-19). `language` is for the short reason. */
  checkItem(item: ItemToCheck, language: Language): Promise<AIResult<ItemCheck>>
  /** A question about one recipe, answered in a few lines with the household's food (2026-12-19). */
  askRecipe(question: RecipeQuestion): Promise<AIResult<string>>
  /** A saved recipe changed the way the person asks, with all that follows (2026-12-22). */
  editRecipe(edit: RecipeEdit): Promise<AIResult<RecipeChange>>
  /** The deals on flyer pages (base64 JPEG), matched to the shopping list's lines (A1, 2026-12-20). */
  readFlyer(pages: string[], context: FlyerContext): Promise<AIResult<FlyerDealOut[]>>
  /** The lines of a written grocery list (base64 JPEG photos), as written (2026-12-23). */
  readList(photos: string[]): Promise<AIResult<ListLineOut[]>>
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
