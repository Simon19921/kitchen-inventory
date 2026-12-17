import type { Category } from '../services/types'

// Food category pictures: Microsoft Fluent Emoji (flat), MIT licence, bundled with the app
// (see src/assets/food/LICENSE). Never user photos.
const ICONS = import.meta.glob<string>('../assets/food/*.svg', { eager: true, query: '?url', import: 'default' })

export function foodIconUrl(category: Category): string {
  return ICONS[`../assets/food/${category}.svg`] ?? ICONS['../assets/food/other.svg']
}

export function FoodIcon({ category, size = 40 }: { category: Category; size?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center rounded-card bg-card-raised" style={{ width: size + 12, height: size + 12 }}>
      <img src={foodIconUrl(category)} alt="" width={size} height={size} draggable={false} />
    </span>
  )
}
