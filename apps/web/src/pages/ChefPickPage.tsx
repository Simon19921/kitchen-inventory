import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '../components/PageHeader'
import { RecipeCard } from '../components/RecipeCard'
import { Spinner } from '../components/ui'
import { missingForList, withInventory } from '../lib/recipes'
import { ServiceError, type Recipe } from '../services/types'
import { useServices } from '../services/ServicesContext'
import { forgetFromChefPick, useChefPick } from '../state/chefPick'
import { useMyHousehold } from '../state/household'
import { useInventory } from '../state/inventory'
import { useShopping } from '../state/shopping'

/** Chef Popote's pick, opened from Home: the recipe card, and a link to today's other ideas. */
export function ChefPickPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { recipes } = useServices()
  const { household } = useMyHousehold()
  const { items } = useInventory()
  const shopping = useShopping()
  const { pick, loading } = useChefPick()
  // The recipe opened stays on screen: cooking it changes the inventory, and so the pick.
  const [opened, setOpened] = useState<Recipe | null>(pick?.recipe ?? null)
  if (!opened && pick) setOpened(pick.recipe)
  const [error, setError] = useState<ServiceError | null>(null)

  async function hide(recipe: Recipe) {
    try {
      await recipes.hide(household.id, recipe.title)
      forgetFromChefPick(household.id, recipe.title)
      navigate('/', { replace: true })
    } catch (e) {
      setError(e instanceof ServiceError ? e : new ServiceError('unknown'))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('chefPick.title')} backTo="/" />
      {error && (
        <p role="alert" className="text-warn">
          {t(`errors.${error.code}`)}
        </p>
      )}
      {opened ? (
        <section aria-labelledby="chef-pick-recipe">
          <h2 id="chef-pick-recipe" className="sr-only">
            {t('chefPick.today')}
          </h2>
          <RecipeCard
            recipe={items ? withInventory(opened, items) : opened}
            onAddMissing={async (r) => {
              await shopping.add(missingForList(r))
            }}
            onHide={(r) => void hide(r)}
            disabled={!shopping.canEdit}
          />
        </section>
      ) : loading ? (
        <Spinner className="self-center text-accent" />
      ) : (
        <p className="text-muted">{t('chefPick.none')}</p>
      )}
      <Link to="/recipes" className="flex min-h-touch items-center justify-center rounded-pill border border-accent px-5 text-center font-semibold text-accent">
        {t('chefPick.ideas')}
      </Link>
    </div>
  )
}
