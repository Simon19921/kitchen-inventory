import type { ShoppingItem } from '../services/types'
import { normalizeFoodName } from './shelfLife'

/** The line still to buy that says the same already. Another amount is another line. */
export const sameToBuy = (items: ShoppingItem[], line: { name: string; quantity: string | null }, except?: string) =>
  items.find((i) => !i.checked && i.id !== except && normalizeFoodName(i.name) === normalizeFoodName(line.name) && (!line.quantity || line.quantity === i.quantity))
