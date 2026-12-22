import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { pictureUrl } from '../lib/foodPictures'
import { nextDays } from '../lib/week'
import { useChefPick } from '../state/chefPick'
import { useInventory } from '../state/inventory'
import { usePlan } from '../state/plan'
import { RecipeIcon } from './FoodIcon'
import { ChevronRightIcon } from './icons'

/**
 * Home: Chef Popote's pick of the day (owner request 2026-12-22), out of today's suggestions. None
 * yet today: a link to them instead, so opening Home never costs an AI request. Not shown when
 * supper is already planned (On the menu today says it) or when there is no food.
 */
export function ChefPickCard() {
  const { t } = useTranslation()
  const { items } = useInventory()
  const { plan } = usePlan()
  const { pick } = useChefPick()
  const [today] = nextDays(1)
  const planned = (plan ?? []).some((p) => p.day === today && p.meal === 'supper')
  if (!items?.length || planned || pick === undefined) return null
  if (pick === null) {
    return (
      <Link to="/recipes" className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-2 active:bg-card-raised">
        <img src={pictureUrl('chef')} alt="" width={40} height={40} className="size-10 shrink-0" />
        <span className="min-w-0 flex-1 font-semibold">{t('chefPick.ideas')}</span>
        <ChevronRightIcon className="shrink-0 text-accent" width={20} height={20} />
      </Link>
    )
  }
  const { recipe, uses, missing } = pick
  return (
    <section aria-labelledby="chef-pick">
      <h2 id="chef-pick" className="mb-2 flex items-center gap-2 text-lg font-bold">
        <img src={pictureUrl('chef')} alt="" width={28} height={28} className="size-7 shrink-0" />
        {t('chefPick.title')}
      </h2>
      <Link to="/recipes/pick" state={{ fromParent: true }} className="flex min-h-touch items-center gap-3 rounded-card bg-card px-4 py-2 active:bg-card-raised">
        <RecipeIcon title={recipe.title} ingredients={recipe.ingredients.map((g) => g.name)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold wrap-anywhere">{recipe.title}</span>{' '}
          {uses && (
            <>
              <span className="text-sm text-warn">
                {t('chefPick.uses', {
                  name: uses.name,
                  when: uses.daysLeft === 0 ? t('alerts.whenToday') : uses.daysLeft === 1 ? t('alerts.whenTomorrow') : t('alerts.whenDays', { count: uses.daysLeft }),
                })}
              </span>{' '}
            </>
          )}
          <span className={`text-sm ${missing === 0 ? 'text-ok' : 'text-muted'}`}>
            {missing === 0 ? t('favorites.haveAll') : t('favorites.missing', { count: missing })}
          </span>
        </span>
        <ChevronRightIcon className="shrink-0 text-accent" width={20} height={20} />
      </Link>
    </section>
  )
}
