import { Outlet } from 'react-router-dom'
import { BottomNav } from './BottomNav'

export function AppShell() {
  return (
    <div className="min-h-full bg-bg">
      <main className="mx-auto max-w-[480px] px-page pb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+16px)]">
        <Outlet />
      </main>
      <BottomNav />
    </div>
  )
}
