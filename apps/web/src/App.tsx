import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { useKeepAlertsCurrent } from './state/pushAlerts'
import { useAndroidAlertPlan } from './state/androidAlerts'
import { HomePage } from './pages/HomePage'
import { lazyPage } from './lib/lazyPage'
import { LoadTheRest } from './components/LoadTheRest'

// Only Home comes with the start of the app; each other screen is its own file (lib/lazyPage.tsx).
const AlertPage = lazyPage(() => import('./pages/AlertPage').then((m) => m.AlertPage))
const EatenPage = lazyPage(() => import('./pages/EatenPage').then((m) => m.EatenPage))
const MoneyPage = lazyPage(() => import('./pages/MoneyPage').then((m) => m.MoneyPage))
const MorePage = lazyPage(() => import('./pages/MorePage').then((m) => m.MorePage))
const SettingsSectionPage = lazyPage(() => import('./pages/MorePage').then((m) => m.SettingsSectionPage))
const PricesPage = lazyPage(() => import('./pages/PricesPage').then((m) => m.PricesPage))
const FlyerScanPage = lazyPage(() => import('./pages/FlyerScanPage').then((m) => m.FlyerScanPage))
const InventoryPage = lazyPage(() => import('./pages/InventoryPage').then((m) => m.InventoryPage))
const ItemFormPage = lazyPage(() => import('./pages/ItemFormPage').then((m) => m.ItemFormPage))
const ScanPage = lazyPage(() => import('./pages/ScanPage').then((m) => m.ScanPage))
const TextUpdatePage = lazyPage(() => import('./pages/TextUpdatePage').then((m) => m.TextUpdatePage))
const SavedRecipesPage = lazyPage(() => import('./pages/SavedRecipesPage').then((m) => m.SavedRecipesPage))
const SavedRecipeEditPage = lazyPage(() => import('./pages/SavedRecipeEditPage').then((m) => m.SavedRecipeEditPage))
const WeekPlanPage = lazyPage(() => import('./pages/WeekPlanPage').then((m) => m.WeekPlanPage))
const RecipeLinkPage = lazyPage(() => import('./pages/RecipeLinkPage').then((m) => m.RecipeLinkPage))
const ChefPickPage = lazyPage(() => import('./pages/ChefPickPage').then((m) => m.ChefPickPage))
const RecipesPage = lazyPage(() => import('./pages/RecipesPage').then((m) => m.RecipesPage))
const AislesPage = lazyPage(() => import('./pages/AislesPage').then((m) => m.AislesPage))
const ListScanPage = lazyPage(() => import('./pages/ListScanPage').then((m) => m.ListScanPage))
const ShoppingListPage = lazyPage(() => import('./pages/ShoppingListPage').then((m) => m.ShoppingListPage))

export function App() {
  useKeepAlertsCurrent()
  useAndroidAlertPlan()
  return (
    <>
      <LoadTheRest />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="recipes" element={<RecipesPage />} />
          <Route path="recipes/saved" element={<SavedRecipesPage />} />
          <Route path="recipes/saved/new" element={<SavedRecipeEditPage />} />
          <Route path="recipes/saved/:id/edit" element={<SavedRecipeEditPage />} />
          <Route path="recipes/week" element={<WeekPlanPage />} />
          <Route path="recipes/pick" element={<ChefPickPage />} />
          <Route path="recipes/link" element={<RecipeLinkPage />} />
          <Route path="list" element={<ShoppingListPage />} />
          <Route path="list/scan" element={<ListScanPage />} />
          <Route path="list/aisles" element={<AislesPage />} />
          <Route path="money" element={<MoneyPage />} />
          <Route path="more" element={<MorePage />} />
          <Route path="more/:section" element={<SettingsSectionPage />} />
          <Route path="inventory" element={<InventoryPage />} />
          <Route path="inventory/update" element={<TextUpdatePage />} />
          <Route path="inventory/:id" element={<ItemFormPage />} />
          <Route path="scan" element={<ScanPage />} />
          <Route path="alert" element={<AlertPage />} />
          <Route path="eaten" element={<EatenPage />} />
          <Route path="prices" element={<PricesPage />} />
          <Route path="prices/flyer" element={<FlyerScanPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  )
}
