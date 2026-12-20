import type { Category } from '../services/types'
import type { ReactNode } from 'react'
import { foodPictureUrl, recipePictureUrl } from '../lib/foodPictures'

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

/** A recipe's picture on a one-line row (the dish its title names, else its main food). Decorative. */
export function RecipeIcon({ title, ingredients = [], size = 32, badge }: { title: string; ingredients?: string[]; size?: number; badge?: ReactNode }) {
  return (
    <span className="relative flex shrink-0 items-center justify-center rounded-card bg-card-raised" style={{ width: size + 12, height: size + 12 }}>
      <img src={recipePictureUrl(title, ingredients)} alt="" width={size} height={size} draggable={false} loading="lazy" decoding="async" />
      {badge && <span className="absolute -top-1.5 -left-1.5">{badge}</span>}
    </span>
  )
}
