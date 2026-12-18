import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { AlertPage } from './pages/AlertPage'
import { useKeepAlertsCurrent } from './state/pushAlerts'
import { HomePage } from './pages/HomePage'
import { MorePage } from './pages/MorePage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { InventoryPage } from './pages/InventoryPage'
import { ItemFormPage } from './pages/ItemFormPage'
import { ScanPage } from './pages/ScanPage'
import { TextUpdatePage } from './pages/TextUpdatePage'
import { SavedRecipesPage } from './pages/SavedRecipesPage'
import { RecipeLinkPage } from './pages/RecipeLinkPage'
import { RecipesPage } from './pages/RecipesPage'
import { ShoppingListPage } from './pages/ShoppingListPage'
import { TagIcon } from './components/icons'

const big = { width: 32, height: 32 }

export function App() {
  useKeepAlertsCurrent()
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="recipes" element={<RecipesPage />} />
        <Route path="recipes/saved" element={<SavedRecipesPage />} />
        <Route path="recipes/link" element={<RecipeLinkPage />} />
        <Route path="list" element={<ShoppingListPage />} />
        <Route path="more" element={<MorePage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="inventory/update" element={<TextUpdatePage />} />
        <Route path="inventory/:id" element={<ItemFormPage />} />
        <Route path="scan" element={<ScanPage />} />
        <Route path="alert" element={<AlertPage />} />
        <Route path="prices" element={<PlaceholderPage page="prices" back icon={<TagIcon {...big} />} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
