// Per-household daily caps on AI use. The Gemini free tier is shared by every household
// (about 20 requests a day per Flash model, 500 per Flash-Lite model), so one household must
// not be able to use it all. Photos are counted one by one (a request may carry up to 4);
// typed updates by request.
export const DAILY_LIMITS = {
  photo: 100,
  text: 60,
  // Recipe requests (M5): suggestions kept for the day cost nothing when reopened, so a household
  // uses a few a day; 40 leaves room for chat without letting one household drain the pool.
  recipe: 40,
} as const

// Recipes found with Google Search (Gemini 2.5 Flash-Lite, about 20 grounded requests a day for
// the whole Google project, shared with the AI eval). Each household gets a share of the total.
export const WEB_SEARCHES = { perHousehold: 5, project: 15 } as const

export type QuotaKind = keyof typeof DAILY_LIMITS
