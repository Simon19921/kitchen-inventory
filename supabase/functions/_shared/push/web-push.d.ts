// The parts of web-push 4 (npm, MPL-2.0) the functions use; the package ships no types.
declare module 'web-push' {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } }
  export type RequestOptions = {
    vapidDetails: { subject: string; publicKey: string; privateKey: string }
    TTL?: number
    urgency?: 'very-low' | 'low' | 'normal' | 'high'
    topic?: string
    timeout?: number
  }
  export class WebPushError extends Error {
    statusCode: number
  }
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string }
  export function sendNotification(sub: PushSubscription, payload: string, options: RequestOptions): Promise<{ statusCode: number }>
}
