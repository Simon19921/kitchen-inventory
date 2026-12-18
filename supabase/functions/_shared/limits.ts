// Per-household daily caps on AI use. The Gemini free tier is shared by every household
// (about 20 requests a day per Flash model, 500 per Flash-Lite model), so one household must
// not be able to use it all. Photos are counted one by one (a request may carry up to 4);
// typed updates by request.
export const DAILY_LIMITS = {
  photo: 100,
  text: 60,
} as const

export type QuotaKind = keyof typeof DAILY_LIMITS
