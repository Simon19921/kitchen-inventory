import type { ErrorLine } from '../lib/errorLog'
import type { ProductLookup } from '../lib/barcode'
// App-facing interfaces for the backend. The UI only talks to these, so Supabase can be
// swapped (or faked in tests) without touching screens.

export type Language = 'en' | 'fr-CA'

/** `anonymous`: a guest account, signed in with an invitation code and no email yet. */
export type Session = { userId: string; email: string; anonymous: boolean }

/** language: the household's, for the food names the AI writes (owner request 2026-12-18).
 *  defaultServings: the household's usual portions; recipe cards open scaled to it (owner request
 *  2026-12-19). Null or missing: as each recipe says. */
export type Household = { id: string; name: string; dietaryPreference: string | null; language: Language; defaultServings?: number | null }

/**
 * A level in a household (owner request 2026-12-18): 'manager' has every right but deleting the
 * household and handing it over; 'member' uses everything but the settings and the people;
 * 'recipes' sees the food, asks for recipes and uses the list, without changing the inventory.
 */
export type Role = 'owner' | 'manager' | 'member' | 'recipes'

/** displayName: the name shown (the household's name for them, else their own); nickname: the
 *  household's name for them, set by the owner or a manager. */
export type Member = { userId: string; displayName: string; ownName?: string; nickname?: string | null; role: Role }

export type Units = 'metric' | 'imperial'

export type Profile = {
  id: string
  displayName: string
  preferredLanguage: Language
  units: Units
  /** IANA name, for example America/Toronto: the morning alert follows it. */
  timeZone: string
  /** Morning alert time, HH:MM, 05:00 to 21:00. */
  notifyTime: string
  /** Alert for food expiring from today to this many days ahead (0 to 14). */
  notifyDaysBefore: number
  /** The evening "did you eat anything from the inventory?" reminder (off by default). */
  eatReminder: boolean
  /** Its local time, HH:MM, 12:00 to 23:00. */
  eatReminderTime: string
  /** Evening alert to take food out of the freezer for tomorrow's planned meals, at
   *  eatReminderTime. A profile kept on the phone from before doesn't have it: off. */
  thawReminder: boolean
}

export type ProfilePatch = Partial<Pick<Profile, 'preferredLanguage' | 'units' | 'timeZone' | 'notifyTime' | 'notifyDaysBefore' | 'eatReminder' | 'eatReminderTime' | 'thawReminder'>>

/** One of the households the person belongs to (M10: up to 5). */
export type HouseholdSummary = { id: string; name: string; role: Role }

/** The household open on this phone, its members, and every household the person is in. */
export type MyHousehold = { household: Household; members: Member[]; all: HouseholdSummary[] }

export type HouseholdPatch = Partial<Pick<Household, 'name' | 'dietaryPreference' | 'language' | 'defaultServings'>>

export type Invite = { code: string; expiresAt: Date }

/** 'join': joins the inviter's household. 'new_household': starts a separate one ("Share the app"). */
export type InviteKind = 'join' | 'new_household'

export const LOCATIONS = ['fridge', 'freezer', 'pantry'] as const
export type ItemLocation = (typeof LOCATIONS)[number]
/** What a scan photo shows: a place, groceries just bought and not put away yet (M6), or the
 * receipt of a grocery trip (owner request 2026-12-18). */
export const PHOTO_SOURCES = [...LOCATIONS, 'groceries', 'receipt'] as const
export type PhotoSource = (typeof PHOTO_SOURCES)[number]

export const CATEGORIES = [
  'produce', 'fruit', 'dairy', 'eggs', 'meat', 'seafood', 'bakery', 'grains',
  'canned', 'condiments', 'snacks', 'beverages', 'frozen', 'leftovers', 'other',
] as const
export type Category = (typeof CATEGORIES)[number]

export type ItemStatus = 'ok' | 'maybe_spoiled' | 'used_up'

export type InventoryItem = {
  id: string
  householdId: string
  name: string
  /** Normalized English key for matching (filled by the AI from M3). */
  canonicalName: string | null
  category: Category
  /** Approximate by design. */
  quantity: number | null
  unit: string | null
  location: ItemLocation
  addedAt: string
  /** Local calendar date, YYYY-MM-DD. */
  expiresOn: string | null
  /** True when the date is the app's estimate (shelf-life table), false when a person set it. */
  expiryEstimated: boolean
  status: ItemStatus
  confirmed: boolean
  updatedAt: string
  /** The day the package was opened (YYYY-MM-DD). Missing in lists cached by an older app: null. */
  openedOn: string | null
  /** An opened food frozen since: the days it had left that day (fewer than 0: past its date). It has only those once thawed. */
  daysLeft?: number | null
}

export type NewItem = Pick<InventoryItem, 'name' | 'category' | 'quantity' | 'unit' | 'location'> & {
  /** The AI's simple name for the food ("milk" for "Milk 2%"), used to match later scans and typed changes. */
  canonicalName?: string | null
  /** Left out: the app estimates it from the shelf-life table. null: no date. */
  expiresOn?: string | null
  /** Set by the app with the date (see lib/shelfLife.ts). */
  expiryEstimated?: boolean
  openedOn?: string | null
  /** Set by the app with the date, for opened food put in the freezer. */
  daysLeft?: number | null
  /** Only for a package taken out of an item: the day that one was added, which its date counts from. */
  addedAt?: string
}

export type ItemPatch = Partial<Omit<NewItem, 'addedAt'> & Pick<InventoryItem, 'status'>>

/** A change pushed by the server. Removals arrive as 'remove'. */
export type InventoryChange = { type: 'upsert'; item: InventoryItem } | { type: 'remove'; id: string }

/**
 * 'live': the change feed is connected (fires again after every reconnect, so the caller
 * can reload and catch anything missed while disconnected). 'reconnecting': it dropped.
 */
export type FeedStatus = 'live' | 'reconnecting'

/** Error codes the UI knows how to explain. Anything else is 'unknown'. */
export type ServiceErrorCode =
  | 'network'
  | 'rate_limited'
  | 'email_not_allowed'
  | 'invalid_email'
  | 'invalid_code'
  | 'already_in_household'
  | 'invalid_invite'
  | 'too_many_invites'
  | 'not_in_household'
  | 'choose_household'
  | 'too_many_households'
  | 'already_member'
  | 'not_owner'
  | 'not_allowed'
  | 'household_limit'
  | 'ai_busy'
  | 'ai_unavailable'
  | 'ai_bad_output'
  | 'no_subscription'
  | 'email_taken'
  | 'too_many_sites'
  | 'site_exists'
  | 'list_full'
  | 'saved_full'
  | 'bad_link'
  | 'saved_gone'
  | 'saved_changed'
  /** Editing a saved recipe: another saved recipe already has that title. */
  | 'saved_exists'
  | 'item_gone'
  | 'plan_full'
  | 'plan_day'
  /** Alerts: this browser's push service is not one the server sends to. */
  | 'invalid_endpoint'
  | 'feedback_limit'
  /** The database's own limit, far above real use (2026-12-23). */
  | 'too_many_rows'
  | 'too_many_stores'
  | 'store_exists'
  | 'wrong_name'
  | 'regulars_full'
  | 'regular_exists'
  | 'unknown'

export class ServiceError extends Error {
  readonly code: ServiceErrorCode
  /** A save got no answer, and what the server has could not be read: it may be saved (lib/noAnswer.ts). */
  readonly unsure: boolean
  constructor(code: ServiceErrorCode, detail?: string, unsure = false) {
    super(detail ?? code)
    this.code = code
    this.unsure = unsure
  }
}

export interface AuthService {
  /** Who was last signed in on this phone, known at once, while getSession() makes sure. */
  remembered?(): Session | null
  getSession(): Promise<Session | null>
  /** Calls back on sign-in, sign-out and session restore. Returns an unsubscribe function. */
  onSessionChange(cb: (session: Session | null) => void): () => void
  /** Emails a sign-in code and link. Creates the account on first use. */
  sendSignInEmail(email: string, language: Language): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  /** Signs in as a guest (no email), to use an invitation code. */
  signInAsGuest(language: Language): Promise<void>
  /** Guest accounts: emails a 6-digit code to add this email. ServiceError 'email_taken' if another account has it. */
  addEmail(email: string, language: Language): Promise<void>
  /** Confirms the emailed code; the account then signs in with this email anywhere. */
  confirmEmail(email: string, code: string): Promise<void>
  signOut(): Promise<void>
}

export interface HouseholdService {
  /** The household to open (`preferredId` when the person is still in it, else their first one),
   *  or null if they have none yet. */
  getMine(preferredId?: string | null): Promise<MyHousehold | null>
  /** Starts a household. Sign-up is by invitation only: needs a 'new_household' code, except for
   *  someone already in a household ('' then). At most 5 per person ('too_many_households'). */
  create(name: string, code: string): Promise<Household>
  /** Joins with a code; 'already_member' when already in that household. */
  join(code: string): Promise<Household>
  /** What a code is for, or null if it is unknown, used or expired. */
  inviteKind(code: string): Promise<InviteKind | null>
  /** Creates a new invite code to join this household (replacing any unused one). */
  createInvite(householdId: string): Promise<Invite>
  /** "Share the app": a one-time code (7 days) to start a new, separate household. */
  createAppInvite(householdId: string): Promise<Invite>
  /** Deletes an unused code of this household (a share that was cancelled). */
  revokeInvite(code: string): Promise<void>
  /** The household's current unused, unexpired join code, if any. */
  getActiveInvite(householdId: string): Promise<Invite | null>
  update(id: string, patch: HouseholdPatch): Promise<Household>
  /** Leaves the household. The oldest remaining member becomes owner; the last one out deletes it. */
  leave(householdId: string): Promise<void>
  /** Owner or manager; nobody removes the owner ('not_allowed'). */
  removeMember(householdId: string, userId: string): Promise<void>
  /** Owner or manager. 'owner' hands the household over (owner only; they become manager). */
  setMemberRole(householdId: string, userId: string, role: Role): Promise<void>
  /** Owner or manager: the name shown for a member in this household; null goes back to their own. */
  setMemberName(householdId: string, userId: string, name: string | null): Promise<void>
  /** Owner only: deletes the household and everything in it. The household's name must be typed
   *  again (ServiceError 'wrong_name'); 'not_owner' for a member. */
  deleteAll(householdId: string, confirmName: string): Promise<void>
}

export interface ProfileService {
  getMine(): Promise<Profile>
  updateDisplayName(name: string): Promise<void>
  update(patch: ProfilePatch): Promise<void>
}

/** Why an item left the inventory (counted per month for "what we threw away"). */
export type RemovedAs = 'used' | 'thrown'
/** Items used up and thrown out this month; `lastMonth` when last month counted any (2026-12-21). */
export type FoodOutcomes = { used: number; thrown: number; lastMonth?: { used: number; thrown: number } }

/** A food removed in the last days with a reason, as it was when it was removed. */
export type RemovedFood = Pick<InventoryItem, 'id' | 'name' | 'canonicalName' | 'category' | 'quantity' | 'unit' | 'expiresOn'> & {
  removedAt: string
  removedAs: RemovedAs
}

/** A food as the person saw it when they said it was gone. */
export type SeenFood = Pick<InventoryItem, 'id' | 'expiresOn' | 'quantity'>

export interface InventoryService {
  /** Current (not removed) items of the household. */
  list(householdId: string): Promise<InventoryItem[]>
  /** `id`: its number, chosen by the app. Already there (a try whose answer got lost): given back, not added twice. */
  add(householdId: string, item: NewItem, id: string): Promise<InventoryItem>
  update(id: string, patch: ItemPatch): Promise<InventoryItem>
  /** One package opened out of several, in one step: `rest` is saved on the closed ones, one fewer (of
   *  its amount when it has one), and `opened` becomes its own item, `newId`. The same `newId` again takes nothing more. */
  openOne(id: string, newId: string, rest: ItemPatch, opened: NewItem): Promise<InventoryItem[]>
  /** `as`: used up or thrown out, counted for the month (nothing said: not counted). */
  remove(id: string, as?: RemovedAs): Promise<void>
  /** Removes a food only if its date and amount are still those the person saw. false: nothing was
   *  removed (another phone changed it, bought it again, or removed it first). */
  removeSeen(food: SeenFood, as: RemovedAs): Promise<boolean>
  /** How many items the household used up and threw out this month. */
  outcomes(householdId: string): Promise<FoodOutcomes>
  /** The same counts for every month the household has, oldest first. */
  monthlyOutcomes(householdId: string): Promise<{ month: string; used: number; thrown: number }[]>
  /** The food used up or thrown out in the last days (removed rows are kept 7 days). */
  removed(householdId: string): Promise<RemovedFood[]>
  /** Corrects a removed food's reason, used up or thrown out, and the month's count with it
   *  (2026-12-31). false: it is no longer kept (after 7 days, or put back), so nothing changed. */
  changeOutcome(id: string, as: RemovedAs): Promise<boolean>
  /** Removes every current item in one place of the household (a big cleanup). Returns the ids removed, for undo. */
  clearLocation(householdId: string, location: ItemLocation): Promise<string[]>
  /** Puts removed items back (undo of clearLocation). Returns the items restored. */
  restore(ids: string[]): Promise<InventoryItem[]>
  /** Live changes made by anyone in the household. Returns a function that stops the feed. */
  subscribe(householdId: string, onChange: (c: InventoryChange) => void, onStatus: (s: FeedStatus) => void): () => void
}

// ---- AI (M3) --------------------------------------------------------------

/** One food item the AI saw in the photos, proposed for the inventory. */
export type ProposedItem = {
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: ItemLocation
  confidence: number
  couldFreeze: boolean
  /** The user must answer before saving. */
  question: string | null
  choices: string[]
  /** Existing item this updates instead of adding a duplicate. */
  matchId: string | null
  photo: number
  /** Where the item is in its photo, [ymin, xmin, ymax, xmax] from 0 to 1000 (given with questions). */
  box?: [number, number, number, number]
  /** From a photo of groceries or a receipt: the amount adds to the matched item instead of replacing it. */
  bought?: boolean
  /** From a receipt: the price paid, for one package or per kg (kept on the phone only, for Price Check). */
  price?: { amount: number; per: 'item' | 'kg' }
  /** The brand read on the package, if any. */
  brand?: string
  /** True when the amount was read on the package, false when the AI estimated it. */
  amountRead?: boolean
  /** From a receipt: the articles its line counts ("(2)" is 2; food sold by weight is 1). */
  units?: number
  /** From a receipt: the photo edge that cuts this line (2027-01-01), so that the count takes it once. */
  edge?: 'top' | 'bottom'
}

/** What a receipt photo says besides its food (owner request 2026-12-31): the articles bought that
 *  are not food, and the number of items the receipt prints, if this photo shows it. */
export type ReceiptRead = { others: { name: string; units: number; edge?: 'top' | 'bottom' }[]; printed: number | null }

/** One change the AI read in a typed sentence. */
export type ProposedChange = {
  action: 'add' | 'remove' | 'move' | 'update'
  itemId: string | null
  /** Several items could match: the user picks one. */
  candidateIds: string[]
  name: string
  canonicalName: string
  category: Category
  quantity: number | null
  unit: string | null
  location: ItemLocation | null
  confidence: number
  question: string | null
  /** remove/move/update that matches nothing in the inventory. */
  unmatched: boolean
  /** remove: eaten or used up, or thrown out (counted for the month); null when not said. */
  removedAs: RemovedAs | null
  /** update or add: a package was opened this many days ago (0: today); null when not said. */
  openedDaysAgo?: number | null
}

/** A recipe asked for in a typed sentence ("we ate butter chicken at a restaurant, find a recipe
 *  like it and save it", 2026-12-20): the dish, and whether to save the recipe found. */
export type RecipeWish = { dish: string; save: boolean }

export type AIUsage = { used: number; limit: number }

/** A photo ready to send: JPEG, base64, about 1280 px on the long side (2048 for a receipt). */
export type PreparedPhoto = { jpegBase64: string; location: PhotoSource }

export interface AIService {
  /** Up to 4 photos per call. */
  /** `listed` (one photo only): names already found in it, to get only what was missed.
   *  `unnamed`: packages seen but not recognized, roughly. `receipt`: for a receipt read the first time. */
  analyzePhotos(householdId: string, photos: PreparedPhoto[], language: Language, listed?: string[]): Promise<{ items: ProposedItem[]; unnamed?: number; receipt?: ReceiptRead; usage: AIUsage }>
  /** cooked: dishes cooked at home (2026-12-21), whose recipe the app asks for. */
  parseText(householdId: string, text: string, language: Language): Promise<{ changes: ProposedChange[]; recipe: RecipeWish | null; cooked: string[]; usage: AIUsage }>
  /** Saved names into the household's language (after it changed), at most MAX_TRANSLATE_NAMES.
   *  Only the names to change come back, by their place in `names`. One typed request. */
  translateNames(householdId: string, names: string[]): Promise<{ language: Language; names: TranslatedName[]; usage: AIUsage }>
  /** After a rename (owner request 2026-12-19): what should change, or null. Nothing is saved. One typed request. */
  checkItem(householdId: string, item: ItemToCheck, language: Language): Promise<{ suggestion: ItemSuggestion | null; usage: AIUsage }>
  /** The deals on flyer pages (base64 JPEG, at most MAX_FLYER_PAGES), matched to the shopping
   *  list's lines (A1, 2026-12-20). One photo request per page. Nothing is stored on the server.
   *  `ended`: how many were left out because they are over. */
  readFlyer(householdId: string, pagesJpegBase64: string[], list: string[], language: Language): Promise<{ deals: FlyerDeal[]; ended: number; usage: AIUsage }>
  /** The lines of a written grocery list (base64 JPEG, at most MAX_LIST_PHOTOS), to check before
   *  they go on the list (2026-12-23). One photo request per photo. Nothing is stored. */
  readList(householdId: string, photosJpegBase64: string[]): Promise<{ lines: WrittenLine[]; usage: AIUsage }>
}

export const MAX_LIST_PHOTOS = 4
/** A line of a list on paper, as the AI read it. `unsure`: hard to read. */
export type WrittenLine = { name: string; quantity: string | null; crossedOut: boolean; unsure: boolean }

export const MAX_FLYER_PAGES = 4

/** A deal read from a flyer page. */
export type FlyerDeal = {
  name: string
  brand: string | null
  /** Dollars, for one package or per kg. */
  price: number
  per: 'item' | 'kg'
  size: string | null
  /** The flyer's last day (yyyy-mm-dd, Québec), when the page shows it. */
  until: string | null
  /** The flyer's first day, the same way; missing when the page doesn't show it. */
  from?: string | null
  /** The shopping-list line it is for, as sent; null when it matches none. */
  listItem: string | null
}

export type ItemToCheck = Pick<InventoryItem, 'name' | 'category' | 'quantity' | 'unit' | 'location'> & { previousName?: string }
/** Only what differs from the item; `why` is one short sentence in the person's language. */
export type ItemSuggestion = { category?: Category; quantity?: number; unit?: string; why?: string }

export type TranslatedName = { i: number; name: string }
export const MAX_TRANSLATE_NAMES = 300

export const MAX_PHOTOS_PER_REQUEST = 4

// ---- Expiry alerts (M4) ---------------------------------------------------

/** A phone's Web Push address and keys, as the browser gives them. */
export type PushAddress = { endpoint: string; p256dh: string; auth: string }

export type PushTestResult = { sent: number; gone: number; failed: number }

export interface PushService {
  /** The server's public push key (made on first use). */
  publicKey(): Promise<string>
  /** Saves this phone for the signed-in person's alerts. */
  save(address: PushAddress): Promise<void>
  remove(endpoint: string): Promise<void>
  /** Sends the person's alert now to their phones. ServiceError 'no_subscription' when none. */
  sendTest(): Promise<PushTestResult>
}

// ---- Recipes (M5) ------------------------------------------------------------

export const MEAL_TYPES = ['breakfast', 'lunch', 'supper', 'starter', 'dessert', 'snack'] as const
export type MealType = (typeof MEAL_TYPES)[number]
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
/** How recipe sites sort recipes (owner request 2026-12-21). The same lists as the function's
 *  (supabase/functions/_shared/ai/recipes/schemas.ts); "other" is a tag, never a filter. */
export const CUISINES = ['quebec', 'french', 'italian', 'mediterranean', 'middle_eastern', 'mexican', 'caribbean', 'american', 'indian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese', 'other'] as const
export type Cuisine = (typeof CUISINES)[number]
export const MAINS = ['poultry', 'beef', 'pork', 'fish', 'eggs', 'legumes', 'vegetables', 'other'] as const
export type Main = (typeof MAINS)[number]
export const DISHES = ['soup', 'salad', 'pasta', 'pizza', 'sandwich', 'bowl', 'stir_fry', 'stew', 'casserole', 'pie', 'tacos', 'plate', 'baking', 'other'] as const
export type Dish = (typeof DISHES)[number]
export const METHODS = ['one_pot', 'oven', 'slow_cooker', 'pressure_cooker', 'air_fryer', 'bbq'] as const
export type Method = (typeof METHODS)[number]
/** A recipe's tags, given by the AI (meatless also checked against the ingredient names). */
export type RecipeTags = { cuisine?: Cuisine; main?: Main; dish?: Dish; methods: Method[]; meatless: boolean }
/** The kinds chosen in the filters: any of each list, and meatless. Empty lists: no filter. */
export type RecipeKinds = { cuisines: Cuisine[]; mains: Main[]; dishes: Dish[]; methods: Method[]; meatless: boolean }
export const NO_KINDS: RecipeKinds = { cuisines: [], mains: [], dishes: [], methods: [], meatless: false }
/** The ready-made prompt buttons. */
export const PROMPT_KEYS = ['expiring', 'quick', 'freezer', 'leftovers', 'nocook'] as const
export type PromptKey = (typeof PROMPT_KEYS)[number]
/** Seasons and Québec holidays (M10); the order shown comes from lib/occasions.ts. */
export const OCCASIONS = ['winter', 'spring', 'summer', 'fall', 'christmas', 'newyear', 'valentine', 'sugar', 'easter', 'stjean', 'bbq', 'thanksgiving', 'halloween'] as const
export type Occasion = (typeof OCCASIONS)[number]

export type RecipeIngredient = {
  name: string
  quantity: string | null
  /** have: from the inventory; staple: water, salt, pepper, oil; missing: to buy. */
  status: 'have' | 'missing' | 'staple'
  itemId: string | null
  /** A missing ingredient's replacement (M7), with the inventory item when the household has it. */
  substitute?: { name: string; itemId: string | null }
}

/** Default suggestions with favorites (M7): from what you have, close to the favorites, new. */
export const RECIPE_SECTIONS = ['have', 'like', 'new'] as const
export type RecipeSection = (typeof RECIPE_SECTIONS)[number]

export type Recipe = {
  title: string
  mealType: MealType
  minutes: number
  difficulty: Difficulty
  servings: number
  ingredients: RecipeIngredient[]
  steps: string[]
  /** A recipe found with Google Search (Google's link) or read from a shared page (that link). */
  source: { site: string; url: string } | null
  /** A recipe the user copied (text) or photographed, read by the AI (owner request 2026-12-19). */
  copied?: 'text' | 'photo'
  section?: RecipeSection
  /** Cuisine, main ingredient, kind of dish, equipment, meatless (2026-12-21). Missing on older
   *  answers, saved recipes from before, and meals typed by the household. */
  tags?: RecipeTags
  /** Chef Popote's tip (prompt r9, 2026-12-21): one short cooking tip, in the household's language. */
  tip?: string
  /** The household's own note on a saved recipe ("less salt"), added when editing it. */
  note?: string
  /** meal: a meal put together rather than cooked from a recipe (a fondue, a raclette), made by
   *  the household: a name and what it needs, no steps, time or difficulty (owner request 2026-12-19). */
  kind?: 'meal'
}

export type RecipeRequest = {
  /** suggest: default suggestions; prompt: a ready-made prompt; chat: typed; ingredients: chosen
   *  items; occasion: a season or holiday. */
  mode: 'suggest' | 'prompt' | 'chat' | 'ingredients' | 'occasion' | 'plan'
  mealType: MealType
  /** plan: how many recipes (1 to 7), and whether suppers make leftovers for lunch. */
  count?: number
  leftovers?: boolean
  promptKey?: PromptKey
  occasion?: Occasion
  text?: string
  itemIds?: string[]
  /** With chosen items: a site to search. */
  site?: string
  maxMinutes?: number
  difficulties?: Difficulty[]
  /** No cooking (2026-12-20): the microwave or toaster only; checked on the server. */
  noCook?: boolean
  /** How recipe sites sort recipes (2026-12-21): any of each, checked on the server. */
  cuisines?: Cuisine[]
  mains?: Main[]
  dishes?: Dish[]
  methods?: Method[]
  meatless?: boolean
  /** Make new ones even if some are kept for today. */
  refresh?: boolean
  /** More suggestions: the titles already shown, to get different ones (not kept for the day). */
  shownTitles?: string[]
}

export type RecipeAnswer = {
  recipes: Recipe[]
  /** Kept from earlier today (no AI request). */
  cached: boolean
  usage: AIUsage | null
  /** A recipe found with Google Search: Google's search suggestions (HTML), shown with it. */
  searchSuggestionsHtml: string | null
  /** The site is not searched in the app (no search model, searches used up, nothing found or an
   * error): open this search in the browser. */
  fallback: { reason: 'search_off' | 'search_limit' | 'search_empty' | 'search_failed'; site: string; url: string } | null
  /** The connection or the AI stopped before the end: these are the recipes that arrived. */
  partial?: boolean
}

/** The recipe on a shared page (M7), or why there is none: Google could not fetch the page
 *  (paywall, unreadable) or it holds no recipe. */
export type LinkAnswer = {
  recipe: Recipe | null
  reason: 'paywall' | 'unreadable' | 'not_recipe' | null
  /** The link's site, e.g. ricardocuisine.com; null for a copied or photographed recipe. */
  site: string | null
  /** What the request counted as: a recipe request, or a photo request (a photo of a recipe). */
  kind: 'recipe' | 'photo'
  usage: AIUsage | null
}

/** A recipe's text the user pasted or shared, or photos of one (base64 JPEG, resized): one to
 *  MAX_RECIPE_PHOTOS, pages of the same recipe in order (2026-12-19). */
export type CopiedRecipe = { text: string } | { photos: string[] }
export const MAX_RECIPE_PHOTOS = 3
/** Ask about the recipe: the longest question (the function takes 300 characters). */
export const ASK_QUESTION_MAX = 300
/** The longest change asked for on a recipe (edit-recipe). */
export const EDIT_REQUEST_MAX = 300

/** recipe: the whole recipe after the change; null: not done, with the reason. */
export type RecipeEditAnswer = { recipe: Recipe | null; changes: string[]; reason: string | null; usage: AIUsage | null }

export type HiddenRecipe = { id: string; title: string; createdAt: string }
/** A recipe the household kept (M7); starred = favorite. */
export type SavedRecipe = {
  id: string
  recipe: Recipe
  starred: boolean
  createdAt: string
  /** Made by the week plan generator: removed after this day (yyyy-mm-dd) unless starred. */
  plannedUntil?: string | null
  /** When "I made it" was last confirmed for it (ISO), if ever. */
  lastCookedAt?: string | null
}
/** Week plan: a saved recipe planned for a day (yyyy-mm-dd, Québec time). */
export type PlanMeal = 'breakfast' | 'lunch' | 'supper'
export const PLAN_MEALS: readonly PlanMeal[] = ['breakfast', 'lunch', 'supper']
/** leftovers: the supper's extra portions, eaten at this (lunch) meal (2026-12-19).
 *  restaurant: a meal out or takeout instead of a recipe (no savedId), with an optional name (2026-12-20). */
export type PlannedMeal = { id: string; day: string; savedId: string | null; meal: PlanMeal; leftovers: boolean; restaurant?: boolean; name?: string | null }
/** The most characters in a restaurant meal's name (the database refuses more). */
export const RESTAURANT_NAME_MAX = 60
export type RecipeSite = { id: string; name: string; domain: string }
/** A food the household doesn't like (2026-12-22): suggestions leave it out unless asked for. */
export type DislikedFood = { id: string; name: string }

export interface RecipeService {
  /** With `onRecipe`, recipes are also handed over one at a time as the AI writes them (a kept
   *  answer and a site search arrive whole). The promise gives the whole answer at the end. */
  suggest(householdId: string, request: RecipeRequest, language: Language, onRecipe?: (recipe: Recipe) => void): Promise<RecipeAnswer>
  /** The default suggestions already kept for `day` (every meal and filter), without the hidden
   *  recipes. Reads only: never an AI request (Chef Popote's pick, 2026-12-22). */
  keptToday(householdId: string, day: string, language: Language, diet: string | null): Promise<Recipe[]>
  /** Reads the recipe on a shared page (the first https link in `text`). ServiceError 'bad_link'. */
  readLink(householdId: string, text: string, language: Language): Promise<LinkAnswer>
  /** A recipe the user copied or photographed (owner request, 2026-12-19). Nothing is kept. */
  readCopied(householdId: string, from: CopiedRecipe, language: Language): Promise<LinkAnswer>
  /** Ask about the recipe (2026-12-19): one question about the recipe as shown, answered in a few
   *  lines with the household's food. Counts as a recipe request; nothing is kept. */
  ask(householdId: string, recipe: Recipe, question: string, language: Language): Promise<{ answer: string; usage: AIUsage | null }>
  /** Change a recipe by asking (2026-12-22): the whole recipe with all that follows from the
   *  request. Counts as a recipe request; nothing is saved. */
  changeWithAi(householdId: string, recipe: Recipe, request: string, language: Language): Promise<RecipeEditAnswer>
  /** Most recent first. */
  hidden(householdId: string): Promise<HiddenRecipe[]>
  /** Foods the household doesn't like, oldest first. */
  disliked(householdId: string): Promise<DislikedFood[]>
  /** Adds the ones not there yet, and gives the whole list. */
  addDisliked(householdId: string, names: string[]): Promise<DislikedFood[]>
  removeDisliked(id: string): Promise<void>
  hide(householdId: string, title: string): Promise<HiddenRecipe>
  unhide(id: string): Promise<void>
  sites(householdId: string): Promise<RecipeSite[]>
  /** ServiceError 'site_exists' or 'too_many_sites'. */
  addSite(householdId: string, name: string, domain: string): Promise<RecipeSite>
  removeSite(id: string): Promise<void>
  /** Saved recipes (M7): favorites first, then the newest. */
  saved(householdId: string): Promise<SavedRecipe[]>
  /** Saves it (once per title; saving again can only add the star). ServiceError 'saved_full' past 200. */
  save(householdId: string, recipe: Recipe, starred: boolean, plannedUntil?: string): Promise<SavedRecipe>
  /** Starring also keeps a recipe the week plan generator made (its day mark is cleared). */
  setStarred(id: string, starred: boolean): Promise<void>
  /** Moves (or clears) the day after which a generated recipe leaves the saved list. */
  /** Moves the day a generated recipe is cleaned up to a later one; a recipe kept or edited since stays kept.
   *  The day it has now. */
  setPlannedUntil(id: string, day: string): Promise<string | null>
  /** "I made it": the server records now as when it was last made. ServiceError 'saved_gone'. */
  markCooked(id: string): Promise<string>
  /** Edits a saved recipe (title, card, note); its source stays. ServiceError 'saved_exists' when
   *  another saved recipe has that title, 'saved_gone' when it was removed meanwhile. */
  updateSaved(id: string, recipe: Recipe): Promise<SavedRecipe>
  unsave(id: string): Promise<void>
  /** The week plan: what is planned from yesterday on, by day. */
  plan(householdId: string): Promise<PlannedMeal[]>
  /** Plans a saved recipe for a day (once per day). ServiceError 'plan_full' past 40, 'plan_day' outside two weeks. */
  planMeal(householdId: string, savedId: string, day: string, meal?: PlanMeal, leftovers?: boolean): Promise<PlannedMeal>
  /** Plans a restaurant or takeout meal (once per day and meal), with an optional name. Same errors as planMeal. */
  planRestaurant(householdId: string, day: string, meal: PlanMeal, name: string | null, rename?: boolean): Promise<PlannedMeal>
  unplanMeal(id: string): Promise<void>
}

// ---- Shopping list (M5 basic; M7 adds the rest) ------------------------------------

export type ShoppingItem = {
  id: string
  name: string
  quantity: string | null
  /** The recipe it was added for. */
  recipeTitle: string | null
  checked: boolean
  createdAt: string
}
export type NewShoppingItem = { name: string; quantity?: string | null; recipeTitle?: string | null }
export type ShoppingChange = { type: 'upsert'; item: ShoppingItem } | { type: 'remove'; id: string }

/** The household's weekly basics, added to the list in one tap. */
export type RegularItem = {
  id: string
  name: string
  quantity: string | null
  /** Picked by hand (lib/aisles.ts); null: the app places it from its name. */
  aisle?: string | null
}

/** A food that counts only when the list says its own name ("Pain fesse" is not "Pain"). */
export type ExactFood = { id: string; name: string }

export interface ShoppingService {
  list(householdId: string): Promise<ShoppingItem[]>
  /** ServiceError 'list_full' past 300 items. `ids`: as for an inventory item, one for each. */
  add(householdId: string, items: NewShoppingItem[], ids: string[]): Promise<ShoppingItem[]>
  /** null when the item is gone (removed on another phone meanwhile). */
  update(id: string, patch: Partial<Pick<ShoppingItem, 'name' | 'quantity' | 'checked'>>): Promise<ShoppingItem | null>
  remove(ids: string[]): Promise<void>
  regulars(householdId: string): Promise<RegularItem[]>
  /** ServiceError 'regular_exists' (same name) or 'regulars_full' (100). */
  addRegular(householdId: string, item: { name: string; quantity?: string | null }): Promise<RegularItem>
  /** ServiceError 'regular_exists' when another regular has the new name. */
  updateRegular(id: string, patch: Partial<Omit<RegularItem, 'id'>>): Promise<RegularItem>
  removeRegular(id: string): Promise<void>
  /** The household's aisles in the order of its store; empty when never changed. */
  aisleOrder(householdId: string): Promise<string[]>
  setAisleOrder(householdId: string, order: string[]): Promise<void>
  exactFoods(householdId: string): Promise<ExactFood[]>
  /** The one already there when the name was added before. */
  addExactFood(householdId: string, name: string): Promise<ExactFood>
  removeExactFood(id: string): Promise<void>
  /** Live changes, as for the inventory. */
  subscribe(householdId: string, onChange: (c: ShoppingChange) => void, onStatus: (s: FeedStatus) => void): () => void
}

/**
 * The chains Price Check compares (owner request 2026-12-20: only chains the app has prices for,
 * no addresses). Metro and Super C: flyers, receipts and typed prices; the others also have
 * GroceryPulse's online prices.
 */
export const BANNERS = ['metro', 'superc', 'maxi', 'iga', 'provigo', 'gianttiger', 'wholesaleclub', 'voila'] as const
export type Banner = (typeof BANNERS)[number]
/** The chains with GroceryPulse's online prices (in Montréal or Québec City, December 2026). */
export const ONLINE_BANNERS: readonly Banner[] = ['maxi', 'iga', 'provigo', 'gianttiger', 'wholesaleclub', 'voila']
/** Each chain's website, for its flyer. */
export const CHAIN_SITES: Record<Banner, string> = {
  metro: 'https://www.metro.ca',
  superc: 'https://www.superc.ca',
  maxi: 'https://www.maxi.ca',
  iga: 'https://www.iga.net',
  provigo: 'https://www.provigo.ca',
  gianttiger: 'https://www.gianttiger.com',
  wholesaleclub: 'https://www.wholesaleclub.ca',
  voila: 'https://voila.ca',
}
/** A chain the household compares (shared). Never holds prices: those stay on the phone. */
export type Store = { id: string; banner: Banner; name: string; website: string | null }

export interface StoreService {
  list(householdId: string): Promise<Store[]>
  /** Ticks a chain. ServiceError 'store_exists' when it is already there. */
  add(householdId: string, banner: Banner, name: string): Promise<Store>
  remove(id: string): Promise<void>
}

/** The error log for debugging: one line per unexpected failure, with codes only (lib/errorLog.ts). */
export interface DiagnosticsService {
  /** Adds one line when someone is signed in. True once the server has it (a crash of the Android
   *  app is kept on the phone until then). */
  logError(line: ErrorLine): Promise<boolean>
}

export type FeedbackKind = 'problem' | 'idea' | 'other'
export const FEEDBACK_KINDS: readonly FeedbackKind[] = ['problem', 'idea', 'other']
export const MAX_FEEDBACK = 2000
export type Feedback = {
  kind: FeedbackKind
  message: string
  language: Language
  /** Keep the account's email with it, to answer (only when the person ticked it). */
  reply: boolean
  /** App version, kind of app, screen and recent error codes; null when the person left them out. */
  details: string | null
}

/** More → Help and feedback: what a person writes to the people behind the app. */
export interface FeedbackService {
  /** ServiceError 'feedback_limit' past 5 a day. */
  send(feedback: Feedback): Promise<void>
}

export type Services = {
  diagnostics: DiagnosticsService
  feedback: FeedbackService
  /** Packaged food by barcode (Open Food Facts), called from the phone. */
  products: ProductLookup
  auth: AuthService
  households: HouseholdService
  profiles: ProfileService
  inventory: InventoryService
  ai: AIService
  push: PushService
  recipes: RecipeService
  shopping: ShoppingService
  stores: StoreService
}
