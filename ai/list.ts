// Scoring of the written list eval (ai/list-cases.json, photos drawn by ai/make_lists.mjs).
import type { ListLine } from '../supabase/functions/_shared/ai/list.ts'

export type ListCase = {
  id: string
  photos: string[]
  /** Patterns, accents and case ignored. No quantity: none may be given. */
  expect: { name: string; quantity?: string; crossedOut?: boolean }[]
  /** Only some of the lines are named: others are fine. */
  some?: boolean
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/** Each check of a case, passed or not, with what went wrong. */
export function scoreList(c: Pick<ListCase, 'expect' | 'some'>, lines: ListLine[]): { passed: number; total: number; problems: string[] } {
  const problems: string[] = []
  const left = [...lines]
  for (const want of c.expect) {
    const at = left.findIndex((l) => new RegExp(want.name).test(fold(l.name)))
    if (at < 0) {
      problems.push(`missing ${want.name}`)
      continue
    }
    const [got] = left.splice(at, 1)
    const amount = want.quantity ? new RegExp(want.quantity).test(fold(got.quantity ?? '')) : got.quantity === null
    if (!amount) problems.push(`${got.name}: amount ${got.quantity ?? 'none'}, expected ${want.quantity ?? 'none'}`)
    else if (got.crossedOut !== !!want.crossedOut) problems.push(`${got.name}: ${got.crossedOut ? 'crossed out' : 'not crossed out'}`)
  }
  if (!c.some && left.length > 0) problems.push(`not expected: ${left.map((l) => l.name).join(', ')}`)
  const total = c.expect.length + (c.some ? 0 : 1)
  return { passed: total - problems.length, total, problems }
}
