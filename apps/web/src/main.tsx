import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './i18n'
import './index.css'
import { Root } from './Root'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateOnRoute } from './components/UpdateOnRoute'
import { servicesFromEnv } from './services/config'
import { captureInviteFromUrl } from './lib/pendingInvite'
import { captureInstallPrompt } from './lib/install'
import { applyAccent, savedAccent } from './lib/theme'
import { setErrorSink } from './lib/errorLog'
import { startAppUpdates } from './lib/appUpdate'

// Service worker: precaches the app shell so the app opens offline and can be installed. New
// versions are looked for while the app is open and applied at a safe moment (lib/appUpdate.ts).
startAppUpdates((handlers) => registerSW({ immediate: true, ...handlers }))
applyAccent(savedAccent())
captureInstallPrompt()
captureInviteFromUrl()

const services = servicesFromEnv()
if (services) setErrorSink((line) => services.diagnostics.logError(line), `${__APP_VERSION__}+${__APP_BUILD__}`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <UpdateOnRoute />
        <Root services={services} />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
