// Photos stay in memory only: resized, sent once for analysis, then dropped. Never stored,
// never put in localStorage or the cache.
import type { PhotoSource, PreparedPhoto } from '../services/types'

export const MAX_SIDE = 1280
export const JPEG_QUALITY = 0.8
/** Per scan. Each photo is its own AI request: on the golden photos the AI finds more food that way. */
export const MAX_PHOTOS_PER_SCAN = 20
/** AI requests sent at the same time. */
export const PARALLEL_REQUESTS = 4
/**
 * Photo requests started per minute: the free Flash-Lite models take 15 a minute for the whole
 * app, so a big scan leaves room for the other phone (docs/SERVICES.md). Past this, the scan waits.
 */
export const REQUESTS_PER_MINUTE = 13

/** Resizes to at most 1280 px on the long side, 2048 for a receipt (keeping the camera's rotation), and encodes JPEG. */
export async function preparePhoto(file: Blob, location: PhotoSource): Promise<PreparedPhoto> {
  return { jpegBase64: await prepareImage(file, photoSide(location)), location }
}

/** Flyer pages and written lists keep more pixels: small print, handwriting (a phone screenshot is
 *  often 1080 × 2400). */
export const PAGE_MAX_SIDE = 2048

/** A receipt's small print too (owner's yes 2027-01-01): at 1280 px the AI missed lines of a long
 *  receipt and counted a line cut between two photos twice; at 2048 its Metro receipt came to 67. */
export const photoSide = (location: PhotoSource) => (location === 'receipt' ? PAGE_MAX_SIDE : MAX_SIDE)

/** Resizes to at most `maxSide` px on the long side (keeping the camera's rotation); base64 JPEG. */
export async function prepareImage(file: Blob, maxSide: number): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY),
    )
    return await toBase64(blob)
  } finally {
    canvas.width = 0 // release the pixels, also when encoding failed
    bitmap.close()
  }
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** Runs the tasks, at most `limit` at a time. Resolves when all have finished. */
export type Pace = {
  /** At most this many tasks start in any 60 seconds. */
  perMinute: number
  /** Called with true when a task has to wait for the minute to pass, false when it starts. */
  onWait?: (waiting: boolean) => void
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

/** Runs the tasks, `limit` at a time, and with `pace`, no more than `pace.perMinute` started a minute. */
export async function runLimited(tasks: (() => Promise<void>)[], limit: number, pace?: Pace): Promise<void> {
  let next = 0
  const started: number[] = []
  const now = pace?.now ?? Date.now
  const sleep = pace?.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next++]
      if (pace) {
        for (;;) {
          const t = now()
          while (started.length > 0 && t - started[0] >= 60_000) started.shift()
          if (started.length < pace.perMinute) break
          pace.onWait?.(true)
          await sleep(60_000 - (t - started[0]) + 50)
        }
        started.push(now())
        pace.onWait?.(false)
      }
      await task()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
}
