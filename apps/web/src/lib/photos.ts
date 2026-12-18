// Photos stay in memory only: resized, sent once for analysis, then dropped. Never stored,
// never put in localStorage or the cache.
import type { ItemLocation, PreparedPhoto } from '../services/types'

export const MAX_SIDE = 1280
export const JPEG_QUALITY = 0.8
/** Per scan. Each photo is its own AI request: on the golden photos the AI finds more food that way. */
export const MAX_PHOTOS_PER_SCAN = 12
/** AI requests sent at the same time (the free Flash-Lite models allow 15 a minute). */
export const PARALLEL_REQUESTS = 4

/** Resizes to at most 1280 px on the long side (keeping the camera's rotation) and encodes JPEG. */
export async function preparePhoto(file: Blob, location: ItemLocation): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(bitmap, 0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', JPEG_QUALITY),
    )
    canvas.width = 0 // release the pixels
    return { jpegBase64: await toBase64(blob), location }
  } finally {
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
export async function runLimited(tasks: (() => Promise<void>)[], limit: number): Promise<void> {
  let next = 0
  const worker = async () => {
    while (next < tasks.length) await tasks[next++]()
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
}
