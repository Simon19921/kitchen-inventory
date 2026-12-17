// Deterministic stand-in for the AI, for local development, CI and browser tests.
// Selected only with the AI_PROVIDER=fake secret; never the default.
import type { AIProvider, AIResult, DetectContext, PhotoInput, TextContext } from './provider.ts'
import { detectOut, textOut, type ChangeOut, type DetectedItemOut, type Location } from './schemas.ts'
import type { z } from 'zod'

type RawItem = z.input<typeof detectOut>['items'][number]
type RawChange = z.input<typeof textOut>['changes'][number]

const PLACES: Record<string, Location> = {
  fridge: 'fridge', frigo: 'fridge', 'réfrigérateur': 'fridge',
  freezer: 'freezer', 'congélateur': 'freezer', congelateur: 'freezer',
  pantry: 'pantry', 'garde-manger': 'pantry',
}
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, un: 1, une: 1, two: 2, deux: 2, three: 3, trois: 3, dozen: 12, douzaine: 12 }

export class FakeProvider implements AIProvider {
  async detectItems(photos: PhotoInput[], ctx: DetectContext): Promise<AIResult<DetectedItemOut[]>> {
    const fr = ctx.language === 'fr-CA'
    const items: RawItem[] = []
    photos.forEach((p, photo) => {
      if (p.location === 'fridge') {
        items.push(item(fr ? 'Lait 2 %' : 'Milk 2%', 'milk', 'dairy', 2, 'L', p.location, 0.95, true, photo))
        items.push({
          ...item(fr ? 'Contenant de restes' : 'Leftovers container', 'leftovers', 'leftovers', 1, 'pcs', p.location, 0.4, true, photo),
          question: fr ? 'Qu’y a-t-il dans le contenant bleu?' : 'What is in the blue container?',
          choices: fr ? ['Soupe', 'Chili'] : ['Soup', 'Chili'],
        })
      } else if (p.location === 'freezer') {
        items.push(item(fr ? 'Petits pois surgelés' : 'Frozen peas', 'pea', 'frozen', 500, 'g', p.location, 0.9, true, photo))
      } else {
        items.push(item(fr ? 'Riz basmati' : 'Basmati rice', 'rice', 'grains', 2, 'kg', p.location, 0.9, false, photo))
      }
    })
    return { value: detectOut.parse({ items }).items, model: 'fake' }
  }

  async parseInventoryText(text: string, _ctx: TextContext): Promise<AIResult<ChangeOut[]>> {
    const t = text.trim().toLowerCase()
    let m: RegExpMatchArray | null
    const change = (c: Partial<RawChange> & Pick<RawChange, 'action' | 'name'>): ChangeOut => textOut.parse({ changes: [{
      candidate_ids: [],
      canonical_name: c.name.toLowerCase(),
      category: 'other',
      confidence: 0.9,
      ...c,
    }] }).changes[0]
    if ((m = t.match(/^(?:move|mets?|déplace)\s+(?:the |le |la |les |l')?(.+?)\s+(?:to the|in the|au|dans le)\s+(\S+)$/))) {
      return { value: [change({ action: 'move', name: m[1], location: PLACES[m[2]] ?? 'fridge' })], model: 'fake' }
    }
    if ((m = t.match(/^(?:we )?(?:finished|ate|threw out|on a fini|plus de)\s+(?:the |le |la |les |l')?(.+)$/))) {
      return { value: [change({ action: 'remove', name: m[1] })], model: 'fake' }
    }
    if ((m = t.match(/^(?:add|ajoute[rz]?)\s+(\S+)\s+(?:(liters?|litres?|kg|g)\s+(?:of |de |d')?)?(.+)$/))) {
      const qty = NUMBERS[m[1]] ?? Number(m[1].replace(',', '.'))
      const unit = m[2] ? (m[2].startsWith('l') ? 'L' : m[2]) : undefined
      const name = Number.isNaN(qty) ? `${m[1]} ${m[3]}` : m[3]
      return {
        value: [change({ action: 'add', name, quantity: Number.isNaN(qty) ? undefined : qty, unit, location: 'fridge' })],
        model: 'fake',
      }
    }
    return { value: [], model: 'fake' }
  }
}

function item(
  name: string, canonical: string, category: DetectedItemOut['category'], quantity: number, unit: string,
  location: Location, confidence: number, couldFreeze: boolean, photo: number,
): RawItem {
  return { name, canonical_name: canonical, category, quantity, unit, location, confidence, could_freeze: couldFreeze, choices: [], photo }
}
