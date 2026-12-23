import { boughtLines } from '../lib/bought'
import { useExactFoods } from './exactFoods'
import { useShopping } from './shopping'

type Bought = { name: string; canonicalName?: string | null }

/** Ticks off the shopping list lines for food just bought; gives their names. A failure only skips one. */
export function useTickBought(): (bought: readonly Bought[]) => Promise<string[]> {
  const shopping = useShopping()
  const exact = useExactFoods()
  return async (bought) => {
    const ticked: string[] = []
    if (!bought.length || !shopping.canEdit || !shopping.items) return ticked
    for (const line of boughtLines(shopping.items, bought, await exact.loaded())) {
      try {
        await shopping.setChecked(line.id, true)
        ticked.push(line.name)
      } catch {
        // Left unticked: the list still shows it.
      }
    }
    return ticked
  }
}
