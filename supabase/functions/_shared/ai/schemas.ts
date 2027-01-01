// What the AI must return, as JSON Schema (sent to the model) and as zod (checked on the
// way back). Field names are snake_case on the wire. Optional fields are left out by the
// model rather than set to null, which keeps the schema within what every model supports.
import { z } from 'zod'

export const LOCATIONS = ['fridge', 'freezer', 'pantry'] as const
/** What a photo shows: a place, groceries just bought and not put away yet (M6), or the
 * receipt of a grocery trip (owner request 2026-12-18). */
export const PHOTO_SOURCES = [...LOCATIONS, 'groceries', 'receipt'] as const
export type PhotoSource = (typeof PHOTO_SOURCES)[number]
export const CATEGORIES = [
  'produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'grains',
  'canned', 'condiments', 'snacks', 'beverages', 'frozen', 'leftovers', 'other',
] as const
export const ACTIONS = ['add', 'remove', 'move', 'update'] as const
/** Why food left (counted for the month): eaten or used up, or thrown out. */
export const REMOVED_AS = ['used', 'thrown'] as const

export type Location = (typeof LOCATIONS)[number]
export type Category = (typeof CATEGORIES)[number]
export type Action = (typeof ACTIONS)[number]
export type RemovedAs = (typeof REMOVED_AS)[number]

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
          amount_read: { type: 'boolean', description: 'True when the quantity is the size printed on the package and you read it; false when estimated.' },
          brand: { type: 'string', description: 'The brand printed on the package, when readable.' },
          location: { type: 'string', enum: [...LOCATIONS] },
          confidence: { type: 'number', description: 'From 0 to 1: how sure you are of what the item is.' },
          could_freeze: { type: 'boolean', description: 'True if this food keeps well in a home freezer.' },
          question: { type: 'string', description: "A short question for the user in their language when unsure. Required when confidence < 0.6." },
          choices: { type: 'array', items: { type: 'string' }, description: 'Up to 4 likely answers to the question (item names).' },
          match_id: { type: 'string', description: 'id of the existing inventory item that is the same food in the same place, if any.' },
          photo: { type: 'integer', description: 'Index (0-based) of the photo where the item is best seen.' },
          box_2d: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Where the item is in that photo: [ymin, xmin, ymax, xmax], each from 0 to 1000. Give it with every question.',
          },
          price: { type: 'number', description: 'Receipts only: the price of one package in dollars, or the price per kg for food sold by weight.' },
          price_per: { type: 'string', enum: ['item', 'kg'], description: 'Receipts only: what the price is for.' },
          units: { type: 'integer', description: 'Receipts only: how many articles this line counts ("(2)" or "2 @ 3,99" is 2; food sold by weight is 1).' },
          edge: { type: 'string', enum: ['top', 'bottom'], description: 'Receipts only: the photo edge that cuts this line, when its name or price is not all in the photo.' },
        },
        required: ['name', 'canonical_name', 'category', 'location', 'confidence', 'could_freeze', 'photo'],
      },
    },
    unnamed: {
      type: 'integer',
      description: "How many other food or drink packages you can see but did not list, because they are hidden, cut off or too blurry to tell what they are. 0 when you listed everything.",
    },
    other_lines: {
      type: 'array',
      description: 'Receipts only: the articles bought that are not food or drink (soap, a magazine, a bag), one entry per line.',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'What the article is, in a few plain words.' },
          units: { type: 'integer', description: 'How many articles this line counts ("(2)" or "2 @" is 2).' },
          edge: { type: 'string', enum: ['top', 'bottom'], description: 'The photo edge that cuts this line, when it is not all in the photo.' },
        },
        required: ['name'],
      },
    },
    receipt_count: {
      type: 'integer',
      description: 'Receipts only: the number of items the receipt prints itself, near its total ("Nb d\'items: 67", "Articles: 12", "Number of items"), when it is in the photo. Leave out otherwise.',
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
  amount_read: z.boolean().nullish().catch(undefined).transform((v) => v ?? undefined),
  brand: optText(60).catch(undefined),
  location: z.enum(LOCATIONS),
  confidence: z.number().min(0).max(1),
  could_freeze: z.boolean(),
  question: optText(200),
  choices: z.array(text(120)).max(6).nullish().transform((v) => v ?? []),
  match_id: optText(64),
  photo: z.number().int().min(0).catch(0),
  /** [ymin, xmin, ymax, xmax] from 0 to 1000; anything else is dropped (the app then shows the whole photo). */
  box_2d: z
    .tuple([z.number(), z.number(), z.number(), z.number()])
    .refine(([y0, x0, y1, x1]) => [y0, x0, y1, x1].every((v) => v >= 0 && v <= 1000) && y1 > y0 && x1 > x0)
    .nullish()
    .catch(undefined)
    .transform((v) => v ?? undefined),
  /** Receipts: a price in dollars that makes sense for groceries; anything else is dropped. */
  price: z.number().positive().max(1000).nullish().catch(undefined).transform((v) => v ?? undefined),
  price_per: z.enum(['item', 'kg']).nullish().catch(undefined).transform((v) => v ?? undefined),
  /** Receipts: the articles the line counts (owner request 2026-12-31); anything odd is dropped (the app counts 1). */
  units: z.number().int().min(1).max(100).nullish().catch(undefined).transform((v) => v ?? undefined),
  /** Receipts: a line cut by the photo's edge (2027-01-01), so that the count takes it once. */
  edge: z.enum(['top', 'bottom']).nullish().catch(undefined).transform((v) => v ?? undefined),
})
/** A receipt line that is not food: only what it is and how many, to count the items bought. */
const otherLineOut = z.object({
  name: z.string().trim().min(1).transform((n) => n.slice(0, 60)),
  units: z.number().int().min(1).max(100).nullish().catch(undefined).transform((v) => v ?? 1),
  edge: z.enum(['top', 'bottom']).nullish().catch(undefined).transform((v) => v ?? undefined),
})
export const detectOut = z.object({
  // Room for four crowded photos: a longer answer is refused whole.
  items: z.array(detectedItemOut).max(250),
  unnamed: z.number().int().min(0).max(50).nullish().catch(undefined).transform((v) => v ?? undefined),
  // Receipts (owner request 2026-12-31): what is not food, and the count the receipt prints, so the
  // person can compare. A malformed line or count is dropped, never a failure: the food still counts.
  other_lines: z
    .array(z.unknown())
    .nullish()
    .catch(undefined)
    .transform((v) =>
      (v ?? []).slice(0, 100).flatMap((l) => {
        const r = otherLineOut.safeParse(l)
        return r.success ? [r.data] : []
      }),
    ),
  receipt_count: z.number().int().min(1).max(999).nullish().catch(undefined).transform((v) => v ?? undefined),
})
export type DetectedItemOut = z.infer<typeof detectedItemOut>
/** Written out so that a line with no edge needs no `edge` key. */
export type OtherLine = { name: string; units: number; edge?: 'top' | 'bottom' }

/** What a receipt says besides its food, only what was read: nothing for a photo of a place. */
export function receiptPart(out: z.infer<typeof detectOut>): { otherLines?: OtherLine[]; receiptCount?: number } {
  return { ...(out.other_lines.length ? { otherLines: out.other_lines } : {}), ...(out.receipt_count !== undefined ? { receiptCount: out.receipt_count } : {}) }
}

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
              'add: new food, or more of an existing item (item_id + quantity added). remove: finished or thrown out. move: to another place (location). update: new amount left (quantity, unit), or a package was opened (opened_days_ago).',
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
          removed_as: {
            type: 'string',
            enum: [...REMOVED_AS],
            description: 'For remove only. used: eaten, finished, cooked with. thrown: thrown out, gone bad, expired, moldy.',
          },
          opened_days_ago: { type: 'integer', description: 'For update or add, only when the user says a package was opened: 0 today, 1 yesterday.' },
        },
        required: ['action', 'name', 'canonical_name', 'category', 'confidence'],
      },
    },
    recipe: {
      type: 'object',
      description: 'Only when the user asks for a recipe (often one like a dish eaten at a restaurant or at someone\'s home). Leave out otherwise.',
      properties: {
        dish: { type: 'string', description: "The dish to find a recipe for, in a few words in the user's language, with what made it special." },
        save: { type: 'boolean', description: 'True when the user asks to save or keep the recipe.' },
      },
      required: ['dish'],
    },
    cooked: {
      type: 'array',
      description:
        'Dishes the household cooked at home from several ingredients (a soup, a stew, a cake), one entry per dish. Not food heated up ready-made (a frozen pizza), not leftovers eaten, not food eaten away from home.',
      items: {
        type: 'object',
        properties: { dish: { type: 'string', description: "The dish in a few words, in the user's language." } },
        required: ['dish'],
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
  removed_as: z.enum(REMOVED_AS).nullish().catch(undefined).transform((v) => v ?? undefined),
  opened_days_ago: z.number().int().min(0).max(60).nullish().catch(undefined).transform((v) => v ?? undefined),
})
export const recipeWishOut = z.object({ dish: z.string().trim().min(1).transform((d) => d.slice(0, 120)), save: z.boolean().nullish().transform((v) => v ?? false) })
const cookedDishOut = z.object({ dish: z.string().trim().min(1).transform((d) => d.slice(0, 120)) })
export const textOut = z.object({
  // A typed message (500 characters) can name about 100 foods.
  changes: z.array(changeOut).max(150),
  // A recipe wish the model can't give cleanly is dropped, not a failure: the changes still count.
  recipe: recipeWishOut.nullish().catch(undefined).transform((v) => v ?? null),
  // Dishes cooked at home (owner request 2026-12-21): the app finds the recipe and takes its
  // ingredients off. A malformed list is dropped, as for the recipe wish.
  cooked: z
    .array(z.unknown())
    .nullish()
    .catch(undefined)
    .transform((v) => {
      const dishes = (v ?? []).flatMap((c) => {
        const r = cookedDishOut.safeParse(c)
        return r.success ? [r.data.dish] : []
      })
      return [...new Set(dishes)].slice(0, 3)
    }),
})
export type TextOut = z.infer<typeof textOut>
export type RecipeWish = z.infer<typeof recipeWishOut>
export type ChangeOut = z.infer<typeof changeOut>

// ---- Requests from the app ------------------------------------------------

export const LANGUAGES = ['en', 'fr-CA'] as const
export type Language = (typeof LANGUAGES)[number]

/** Base64 JPEG, about 1280 px on the long side, 2048 for a receipt (the app resizes). */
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
  /** Look again (owner request 2026-12-23): one photo and the names already found in it; only what
   *  they miss comes back. */
  listed: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
}).refine((r) => !r.listed || r.photos.length === 1, { message: 'one photo at a time' })

export const parseTextRequest = z.object({
  text: z.string().trim().min(1).max(500),
  language: z.enum(LANGUAGES),
  household_id: z.uuid().optional(),
})

// ---- Translating saved names (household language changed) -----------------

/** Names translated per request: the inventory (300), the list and the regulars, deduplicated. */
export const MAX_TRANSLATE_NAMES = 300

export const translateJsonSchema = {
  type: 'object',
  properties: {
    names: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          i: { type: 'integer', description: 'The number of the name in the list.' },
          name: { type: 'string', description: 'The name in the target language.' },
        },
        required: ['i', 'name'],
      },
    },
  },
  required: ['names'],
} as const

export const translatedNameOut = z.object({ i: z.number().int().min(0), name: text(120) })
export const translateOut = z.object({ names: z.array(translatedNameOut).max(MAX_TRANSLATE_NAMES * 2) })
export type TranslatedName = z.infer<typeof translatedNameOut>

export const translateNamesRequest = z.object({
  names: z.array(z.string().trim().min(1).max(120)).min(1).max(MAX_TRANSLATE_NAMES),
  household_id: z.uuid().optional(),
})

/** Rename check (owner request 2026-12-19): after a name change, does the category still fit,
 *  and does the amount still make sense for the new food? Suggestions only; the person decides. */
export const checkItemJsonSchema = {
  type: 'object',
  properties: {
    category: { type: 'string', enum: [...CATEGORIES], description: 'The category that fits the new name best.' },
    quantity_ok: { type: 'boolean', description: 'true if the amount and unit make sense for this food (or there is no amount).' },
    quantity: { type: 'number', description: 'Only when quantity_ok is false: a likely amount for this food.' },
    unit: { type: 'string', description: 'Only when quantity_ok is false: the unit for that amount (g, kg, mL, L, pcs, pack, can, jar, bottle, box, bag, doz).' },
    why: { type: 'string', description: 'Only when something should change: one short sentence saying why.' },
  },
  required: ['category', 'quantity_ok'],
} as const

export const checkItemOut = z.object({
  category: z.enum(CATEGORIES).catch('other'),
  quantity_ok: z.boolean(),
  quantity: z.number().positive().max(100_000).nullish().transform((v) => v ?? undefined),
  unit: optText(20),
  why: optText(200),
})
export type ItemCheck = { category: Category; quantity_ok: boolean; quantity?: number; unit?: string; why?: string }

export const checkItemRequest = z.object({
  name: z.string().trim().min(1).max(120),
  previous_name: z.string().trim().min(1).max(120).optional(),
  category: z.enum(CATEGORIES),
  quantity: z.number().nonnegative().max(100_000).nullable(),
  unit: z.string().trim().max(20).nullable(),
  location: z.enum(LOCATIONS),
  language: z.enum(LANGUAGES),
  household_id: z.uuid().optional(),
})
export type ItemToCheck = Omit<z.infer<typeof checkItemRequest>, 'household_id' | 'language'>
