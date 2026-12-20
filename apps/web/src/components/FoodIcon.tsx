import type { Category } from '../services/types'
import { foodPictureUrl } from '../lib/foodPictures'

/**
 * A food's picture (2026-12-20: its own 3D picture when its name says what it is, else its
 * category's; see lib/foodPictures.ts). Decorative: the name is always written next to it.
 */
export function FoodIcon({ category, name, canonicalName, size = 40 }: { category: Category; name?: string | null; canonicalName?: string | null; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-card bg-card-raised" style={{ width: size + 12, height: size + 12 }}>
      <img src={foodPictureUrl({ category, name, canonicalName })} alt="" width={size} height={size} draggable={false} loading="lazy" decoding="async" />
    </span>
  )
}
