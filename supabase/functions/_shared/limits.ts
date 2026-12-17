// Per-household daily caps on AI requests. The Gemini free tier is shared by every household
// (about 20 requests a day per Flash model, 500 per Flash-Lite model), so one household must
// not be able to use it all. One request may carry up to 4 photos.
export const DAILY_LIMITS = {
  photo: 30,
  text: 60,
} as const

export type QuotaKind = keyof typeof DAILY_LIMITS
