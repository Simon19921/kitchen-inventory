// The AI behind one interface (Development Plan section 5), so the provider can be swapped.
// Only food photos, inventory text and the user's sentence are sent. Nothing is stored.
import type { Category, ChangeOut, DetectedItemOut, Language, Location } from './schemas.ts'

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

export type PhotoInput = { base64Jpeg: string; location: Location }

export type DetectContext = { language: Language; inventory: InventoryContextItem[] }

export type TextContext = { language: Language; inventory: InventoryContextItem[] }

export type AIResult<T> = { value: T; model: string }

export interface AIProvider {
  detectItems(photos: PhotoInput[], context: DetectContext): Promise<AIResult<DetectedItemOut[]>>
  parseInventoryText(text: string, context: TextContext): Promise<AIResult<ChangeOut[]>>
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
