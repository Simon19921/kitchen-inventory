import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import { PageHeader } from '../components/PageHeader'
import { EmptyState } from '../components/EmptyState'

type Key = 'inventory' | 'recipes' | 'list' | 'prices'

/** Screens that later milestones fill in. Each shows its empty state for now. */
export function PlaceholderPage({ page, icon, back = false }: { page: Key; icon: ReactNode; back?: boolean }) {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t(`pages.${page}`)} back={back} />
      <EmptyState icon={icon}>{t(`empty.${page}`)}</EmptyState>
    </>
  )
}
