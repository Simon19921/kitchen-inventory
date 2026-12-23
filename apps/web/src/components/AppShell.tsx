import { Outlet, useLocation } from 'react-router-dom'
import { BottomNav } from './BottomNav'
import { ErrorBoundary } from './ErrorBoundary'
import { JustFinished } from './JustFinished'
import { TimerBar } from './TimerBar'
import { useScreenScroll } from '../state/scroll'

export function AppShell() {
  const { pathname } = useLocation()
  useScreenScroll()
  return (
    <div className="min-h-full bg-bg">
      <TimerBar />
      <main className="mx-auto max-w-[480px] px-page pb-[calc(var(--spacing-nav)+env(safe-area-inset-bottom)+16px)] pt-[calc(env(safe-area-inset-top)+16px)]">
        {/* A crash in one screen keeps the navigation; moving to another screen clears it. */}
        <ErrorBoundary resetKey={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <JustFinished />
      <BottomNav />
    </div>
  )
}
