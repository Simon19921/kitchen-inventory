// Scoring of the flyer eval (ai/flyer-cases.json, pages drawn by ai/make_flyers.mjs).
import type { FlyerDeal } from '../supabase/functions/_shared/ai/flyer.ts'

export type FlyerCase = {
  id: string
  pages: string[]
  language: 'en' | 'fr-CA'
  today: string
  list: string[]
  /** The flyer is over that day: its deals are read, and none is kept. */
  over?: boolean
  expect: {
    from?: string
    until: string
    deals: { line: string; price: number; per: 'item' | 'kg' }[]
    noDeal: string[]
    notFood: string[]
  }
}

/** Within 2 cents, or 1% for a per-kg price worked out from a per-lb one. */
const close = (got: number, want: number) => Math.abs(got - want) <= Math.max(0.02, want * 0.01)

/** A flyer already over: something was read, and all of it is left out. */
export function scoreOver(read: number, deals: FlyerDeal[]): { passed: number; total: number; problems: string[] } {
  const problems = [...(read === 0 ? ['nothing read'] : []), ...(deals.length > 0 ? [`${deals.length} deals kept, until ${[...new Set(deals.map((d) => d.until ?? 'none'))].join(', ')}`] : [])]
  return { passed: 2 - problems.length, total: 2, problems }
}

/** Each check of a case, passed or not, with what went wrong. */
export function scoreFlyer(expect: FlyerCase['expect'], deals: FlyerDeal[]): { passed: number; total: number; problems: string[] } {
  const problems: string[] = []
  let total = 0
  const check = (ok: boolean, problem: string) => {
    total++
    if (!ok) problems.push(problem)
  }
  for (const want of expect.deals) {
    const got = deals.filter((d) => d.listItem === want.line)
    const best = got.find((d) => close(d.price, want.price) && d.per === want.per)
    check(!!best, got.length ? `${want.line}: ${got.map((d) => `${d.price}/${d.per}`).join(', ')}, expected ${want.price}/${want.per}` : `${want.line}: no deal`)
  }
  const matched = deals.filter((d) => d.listItem)
  check(matched.length > 0 && matched.every((d) => d.until === expect.until), `until ${[...new Set(matched.map((d) => d.until ?? 'none'))].join(', ')}, expected ${expect.until}`)
  if (expect.from) check(matched.every((d) => d.from === expect.from), `from ${[...new Set(matched.map((d) => d.from ?? 'none'))].join(', ')}, expected ${expect.from}`)
  for (const line of expect.noDeal) check(!deals.some((d) => d.listItem === line), `${line} matched to ${deals.find((d) => d.listItem === line)?.name}`)
  const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
  const nonFood = deals.filter((d) => expect.notFood.some((w) => fold(`${d.name} ${d.brand ?? ''}`).includes(fold(w))))
  check(nonFood.length === 0, `not food listed: ${nonFood.map((d) => d.name).join(', ')}`)
  return { passed: total - problems.length, total, problems }
}
