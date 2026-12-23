import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { App } from './App'
import { Button, FullScreenMessage, Spinner } from './components/ui'
import { HouseholdSetupPage } from './pages/HouseholdSetupPage'
import { SignInPage } from './pages/SignInPage'
import { ServicesProvider } from './services/ServicesContext'
import type { Services } from './services/types'
import { HouseholdProvider, useHousehold } from './state/household'
import { InventoryProvider } from './state/inventory'
import { ShoppingProvider } from './state/shopping'
import { ExactFoodsProvider } from './state/exactFoods'
import { SavedRecipesProvider } from './state/saved'
import { PlanProvider } from './state/plan'
import { SessionProvider, useSession } from './state/session'

/** A tapped notification asks the open app to show its screen (public/push-handler.js). */
function OpenFromNotification() {
  const navigate = useNavigate()
  // Changes with every screen: kept in a ref so that the listener is set up once.
  const go = useRef(navigate)
  useEffect(() => {
    go.current = navigate
  }, [navigate])
  useEffect(() => {
    const worker = navigator.serviceWorker
    if (!worker) return
    const open = (e: MessageEvent) => {
      const data = e.data as { type?: unknown; url?: unknown } | null
      // Only a path inside this app.
      if (data?.type !== 'open' || typeof data.url !== 'string' || !/^\/(?![/\\])/.test(data.url)) return
      void go.current(data.url)
      e.ports[0]?.postMessage('ok')
    }
    worker.addEventListener('message', open)
    return () => worker.removeEventListener('message', open)
  }, [])
  return null
}

/** Signed out → sign in. Signed in without household → setup. Otherwise the app. */
export function Root({ services }: { services: Services | null }) {
  const { t } = useTranslation()
  if (!services) {
    return (
      <FullScreenMessage>
        <h1 className="text-xl font-bold">{t('config.missingTitle')}</h1>
        <p className="text-muted">{t('config.missingBody')}</p>
      </FullScreenMessage>
    )
  }
  return (
    <ServicesProvider services={services}>
      <OpenFromNotification />
      <SessionProvider>
        <SessionGate />
      </SessionProvider>
    </ServicesProvider>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <FullScreenMessage>
      <Spinner className="size-8 text-accent" />
      <p className="sr-only">{t('common.loading')}</p>
    </FullScreenMessage>
  )
}

function SessionGate() {
  const session = useSession()
  if (session.status === 'loading') return <Loading />
  if (session.status === 'signedOut') return <SignInPage />
  return (
    // Keyed by user so nothing from a previous account survives a sign-out/sign-in.
    <HouseholdProvider key={session.session.userId}>
      <HouseholdGate />
    </HouseholdProvider>
  )
}

function HouseholdGate() {
  const { t } = useTranslation()
  const { state, reload } = useHousehold()
  if (state.status === 'loading') return <Loading />
  if (state.status === 'none') return <HouseholdSetupPage />
  if (state.status === 'error') {
    return (
      <FullScreenMessage>
        <h1 className="text-xl font-bold">{t('household.loadErrorTitle')}</h1>
        <p className="text-muted">{t(`errors.${state.error.code}`)}</p>
        <Button onClick={() => void reload()}>{t('common.retry')}</Button>
      </FullScreenMessage>
    )
  }
  const householdId = state.data.household.id
  return (
    // Keyed by household so leaving one and joining another starts clean.
    <InventoryProvider key={householdId} householdId={householdId}>
      <ShoppingProvider householdId={householdId}>
        <ExactFoodsProvider householdId={householdId}>
          <SavedRecipesProvider householdId={householdId}>
            <PlanProvider householdId={householdId}>
              <App />
            </PlanProvider>
          </SavedRecipesProvider>
        </ExactFoodsProvider>
      </ShoppingProvider>
    </InventoryProvider>
  )
}
