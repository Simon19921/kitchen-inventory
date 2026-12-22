import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { AlertPage } from './pages/AlertPage'
import { useKeepAlertsCurrent } from './state/pushAlerts'
import { useAndroidAlertPlan } from './state/androidAlerts'
import { HomePage } from './pages/HomePage'
import { EatenPage } from './pages/EatenPage'
import { MorePage, SettingsSectionPage } from './pages/MorePage'
import { PricesPage } from './pages/PricesPage'
import { FlyerScanPage } from './pages/FlyerScanPage'
import { InventoryPage } from './pages/InventoryPage'
import { ItemFormPage } from './pages/ItemFormPage'
import { ScanPage } from './pages/ScanPage'
import { TextUpdatePage } from './pages/TextUpdatePage'
import { SavedRecipesPage } from './pages/SavedRecipesPage'
import { SavedRecipeEditPage } from './pages/SavedRecipeEditPage'
import { WeekPlanPage } from './pages/WeekPlanPage'
import { RecipeLinkPage } from './pages/RecipeLinkPage'
import { ChefPickPage } from './pages/ChefPickPage'
import { RecipesPage } from './pages/RecipesPage'
import { ShoppingListPage } from './pages/ShoppingListPage'

export function App() {
  useKeepAlertsCurrent()
  useAndroidAlertPlan()
  return (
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
  )
}
