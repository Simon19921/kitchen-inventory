// What the AI must return, as JSON Schema (sent to the model) and as zod (checked on the
// way back). Field names are snake_case on the wire. Optional fields are left out by the
// model rather than set to null, which keeps the schema within what every model supports.
import { z } from 'zod'

export const LOCATIONS = ['fridge', 'freezer', 'pantry'] as const
/** What a photo shows: a place, or groceries just bought, not put away yet (M6). */
export const PHOTO_SOURCES = [...LOCATIONS, 'groceries'] as const
export type PhotoSource = (typeof PHOTO_SOURCES)[number]
export const CATEGORIES = [
  'produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'grains',
  'canned', 'condiments', 'snacks', 'beverages', 'frozen', 'leftovers', 'other',
] as const
export const ACTIONS = ['add', 'remove', 'move', 'update'] as const

export type Location = (typeof LOCATIONS)[number]
export type Category = (typeof CATEGORIES)[number]
export type Action = (typeof ACTIONS)[number]

// ---- Photo analysis -------------------------------------------------------

export const detectJsonSchema = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: "Item name in the user's language, as a person would say it." },
          canonical_name: { type: 'string', description: 'Short lowercase English key, singular, no brand (e.g. "milk", "green pepper").' },
          category: { type: 'string', enum: [...CATEGORIES] },
          quantity: { type: 'number', description: 'Approximate amount. Leave out if unknown.' },
          unit: { type: 'string', description: 'Unit for the quantity (g, kg, mL, L, pcs, pack, can, jar, bottle, box, bag, doz).' },
          location: { type: 'string', enum: [...LOCATIONS] },
          confidence: { type: 'number', description: 'From 0 to 1: how sure you are of what the item is.' },
          could_freeze: { type: 'boolean', description: 'True if this food keeps well in a home freezer.' },
          question: { type: 'string', description: "A short question for the user in their language when unsure. Required when confidence < 0.6." },
          choices: { type: 'array', items: { type: 'string' }, description: 'Up to 4 likely answers to the question (item names).' },
          match_id: { type: 'string', description: 'id of the existing inventory item that is the same food in the same place, if any.' },
          photo: { type: 'integer', description: 'Index (0-based) of the photo where the item is best seen.' },
        },
        required: ['name', 'canonical_name', 'category', 'location', 'confidence', 'could_freeze', 'photo'],
      },
    },
  },
  required: ['items'],
} as const

const text = (max: number) => z.string().trim().min(1).max(max)
const optText = (max: number) =>
  z.string().trim().max(max).nullish().transform((v) => (v ? v : undefined))

export const detectedItemOut = z.object({
  name: text(120),
  canonical_name: text(120),
  category: z.enum(CATEGORIES).catch('other'),
  quantity: z.number().nonnegative().max(100_000).nullish().transform((v) => v ?? undefined),
  unit: optText(20),
  location: z.enum(LOCATIONS),
  confidence: z.number().min(0).max(1),
  could_freeze: z.boolean(),
  question: optText(200),
  choices: z.array(text(120)).max(6).nullish().transform((v) => v ?? []),
  match_id: optText(64),
  photo: z.number().int().min(0).catch(0),
})
export const detectOut = z.object({ items: z.array(detectedItemOut).max(100) })
export type DetectedItemOut = z.infer<typeof detectedItemOut>

// ---- Typed updates --------------------------------------------------------

export const textJsonSchema = {
  type: 'object',
  properties: {
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [...ACTIONS],
            description:
              'add: new food, or more of an existing item (item_id + quantity added). remove: finished or thrown out. move: to another place (location). update: new amount left (quantity, unit).',
          },
          item_id: { type: 'string', description: 'id of the inventory item the change is about. Leave out for a new item or when unsure.' },
          candidate_ids: { type: 'array', items: { type: 'string' }, description: 'When several inventory items could match: their ids, and ask a question.' },
          name: { type: 'string', description: "Item name in the user's language." },
          canonical_name: { type: 'string', description: 'Short lowercase English key, singular, no brand.' },
          category: { type: 'string', enum: [...CATEGORIES] },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          location: { type: 'string', enum: [...LOCATIONS], description: 'For add: where it goes. For move: the destination.' },
          confidence: { type: 'number' },
          question: { type: 'string', description: "A short question in the user's language when unsure which item is meant." },
        },
        required: ['action', 'name', 'canonical_name', 'category', 'confidence'],
      },
    },
  },
  required: ['changes'],
} as const

export const changeOut = z.object({
  action: z.enum(ACTIONS),
  item_id: optText(64),
  candidate_ids: z.array(z.string()).max(10).nullish().transform((v) => v ?? []),
  name: text(120),
  canonical_name: text(120),
  category: z.enum(CATEGORIES).catch('other'),
  quantity: z.number().nonnegative().max(100_000).nullish().transform((v) => v ?? undefined),
  unit: optText(20),
  location: z.enum(LOCATIONS).nullish().transform((v) => v ?? undefined),
  confidence: z.number().min(0).max(1),
  question: optText(200),
})
export const textOut = z.object({ changes: z.array(changeOut).max(50) })
export type ChangeOut = z.infer<typeof changeOut>

// ---- Requests from the app ------------------------------------------------

export const LANGUAGES = ['en', 'fr-CA'] as const
export type Language = (typeof LANGUAGES)[number]

/** Base64 JPEG, about 1280 px on the long side (the app resizes). */
export const photoIn = z.object({
  data: z.string().min(100).max(3_000_000).regex(/^[A-Za-z0-9+/=]+$/),
  location: z.enum(PHOTO_SOURCES),
})
export const MAX_PHOTOS_PER_REQUEST = 4

export const analyzePhotoRequest = z.object({
  photos: z.array(photoIn).min(1).max(MAX_PHOTOS_PER_REQUEST),
  language: z.enum(LANGUAGES),
  /** The household the photo is for; needed only when the person is in several. */
  household_id: z.uuid().optional(),
})

export const parseTextRequest = z.object({
  text: z.string().trim().min(1).max(500),
  language: z.enum(LANGUAGES),
  household_id: z.uuid().optional(),
})
