import { Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { HomePage } from './pages/HomePage'
import { MorePage } from './pages/MorePage'
import { PlaceholderPage } from './pages/PlaceholderPage'
import { InventoryPage } from './pages/InventoryPage'
import { ItemFormPage } from './pages/ItemFormPage'
import { CartIcon, PotIcon, TagIcon } from './components/icons'

const big = { width: 32, height: 32 }

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="recipes" element={<PlaceholderPage page="recipes" icon={<PotIcon {...big} />} />} />
        <Route path="list" element={<PlaceholderPage page="list" icon={<CartIcon {...big} />} />} />
        <Route path="more" element={<MorePage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="inventory/:id" element={<ItemFormPage />} />
        <Route path="prices" element={<PlaceholderPage page="prices" back icon={<TagIcon {...big} />} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
