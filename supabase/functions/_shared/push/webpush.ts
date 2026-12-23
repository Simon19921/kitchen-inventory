// Deno-only: the Web Push sender (VAPID), behind PushSender so another push service can replace it.
import * as webpush from 'web-push'
import { secondsKept, type Notice } from './messages.ts'
import type { PushSender, SendResult, Subscription, VapidKeys } from './handler.ts'

/** `subject` is the app's address (https://…), how push services reach the sender; never an email. */
export function webPushSender(subject: string, log?: (line: string) => void): PushSender {
  return {
    generateKeys: () => webpush.generateVAPIDKeys(),
    async send(sub: Subscription, notice: Notice, keys: VapidKeys): Promise<SendResult> {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(notice),
          { vapidDetails: { subject, ...keys }, TTL: secondsKept(notice), urgency: 'normal', topic: notice.tag, timeout: 5000 },
        )
        return 'sent'
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) return 'gone'
        log?.(`push: send failed (${status ?? (e as Error).name})`)
        return 'failed'
      }
    },
  }
}
