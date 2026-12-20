// Package sizes on the review screen (owner request 2026-12-19): when the AI read a brand on a
// package but had to estimate the amount ("5 kg" of flour from the look of the bag), the phone
// asks Open Food Facts which sizes that product is sold in, so the review can confirm the amount
// or offer the real sizes. Free and keyless; only the brand and the food name are sent, from the
// phone (never the photo). Open Food Facts allows 10 searches a minute per user and no
// search-as-you-type, so searches are spaced, capped per review and fixed when first needed.
import { useEffect, useRef, useState } from 'react'
import { isWeightOrVolume, type PackageSize, type ProductLookup } from '../lib/barcode'
import type { ProposedItem } from '../services/types'
import { useServices } from '../services/ServicesContext'

/** At most this many foods are looked up per review. */
export const SIZE_CHECKS_PER_REVIEW = 6
/** Searches start at least this far apart (under 10 a minute). */
export const SEARCH_GAP_MS = 6_500

/** Only a packaged food with a readable brand, whose weight or volume the AI estimated or left
 *  out (a brand with no amount is common: the photo eval of 2026-12-20 found it on Tipiak couscous,
 *  Minute Rice, Triscuit…). A count ("1 bottle") stays as it is. */
export const needsSizeCheck = (i: Pick<ProposedItem, 'brand' | 'amountRead' | 'quantity' | 'unit'>) =>
  !!i.brand && i.amountRead !== true && (i.quantity === null || (i.amountRead === false && isWeightOrVolume(i.unit)))

const cache = new Map<string, Promise<PackageSize[]>>()
let lastStart = -Infinity
let queue: Promise<unknown> = Promise.resolve()

/** One search at a time, spaced; the same search once per app session (a failed one can be tried again). */
export function searchSizes(lookup: ProductLookup, query: string, gapMs = SEARCH_GAP_MS): Promise<PackageSize[]> {
  const key = query.trim().toLowerCase()
  const known = cache.get(key)
  if (known) return known
  const run = queue.then(async () => {
    const wait = lastStart + gapMs - Date.now()
    if (wait > 0) await new Promise((done) => setTimeout(done, wait))
    lastStart = Date.now()
    return lookup.sizes(query)
  })
  queue = run.catch(() => undefined)
  cache.set(key, run)
  run.catch(() => cache.delete(key))
  return run
}

/** Tests only. */
export function resetSizeSearches() {
  cache.clear()
  lastStart = -Infinity
  queue = Promise.resolve()
}

type Reviewed = Pick<ProposedItem, 'brand' | 'amountRead' | 'quantity' | 'unit' | 'name' | 'canonicalName'> & { key: string }

/** For the review items that need it, the sizes their product is sold in (by item key). */
export function usePackageSizes(items: Reviewed[], gapMs = SEARCH_GAP_MS): Map<string, PackageSize[]> {
  const { products } = useServices()
  const [found, setFound] = useState<Map<string, PackageSize[]>>(() => new Map())
  // Each food is searched once, from what the AI read: typing in the edit box never searches again.
  const asked = useRef(new Set<string>())
  const signature = JSON.stringify(items.filter(needsSizeCheck).map((i) => [i.key, `${i.brand} ${i.name}`, `${i.brand} ${i.canonicalName}`]))

  useEffect(() => {
    const wanted = (JSON.parse(signature) as [string, string, string][]).filter(([key]) => !asked.current.has(key))
    for (const [key, query, fallback] of wanted.slice(0, Math.max(0, SIZE_CHECKS_PER_REVIEW - asked.current.size))) {
      asked.current.add(key)
      void (async () => {
        try {
          let sizes = await searchSizes(products, query, gapMs)
          if (!sizes.length && fallback.toLowerCase() !== query.toLowerCase()) sizes = await searchSizes(products, fallback, gapMs)
          if (sizes.length) setFound((m) => new Map(m).set(key, sizes))
        } catch {
          // Offline or refused: no hint, the review works as before.
        }
      })()
    }
  }, [signature, products, gapMs])

  return found
}
