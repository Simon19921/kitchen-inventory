import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import i18n, { i18nReady } from './i18n'
import './index.css'
import { Root } from './Root'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateOnRoute } from './components/UpdateOnRoute'
import { servicesFromEnv } from './services/config'
import { captureInviteFromUrl } from './lib/pendingInvite'
import { captureInstallPrompt } from './lib/install'
import { applyAccent, savedAccent } from './lib/theme'
import { catchUncaught, setErrorSink } from './lib/errorLog'
import { sendAndroidCrash } from './lib/androidCrash'
import { READY_EVENT } from './lib/androidAlerts'
import { startAppUpdates } from './lib/appUpdate'
import { reloadOnce } from './lib/lazyPage'

// The app's code is here and runs: start-check.js looks for this mark.
document.documentElement.setAttribute('data-app', '')

// Service worker: precaches the app shell so the app opens offline and can be installed. New
// versions are looked for while the app is open and applied at a safe moment (lib/appUpdate.ts).
startAppUpdates((handlers) => registerSW({ immediate: true, ...handlers }))
applyAccent(savedAccent())
captureInstallPrompt()
captureInviteFromUrl()

catchUncaught()

const services = servicesFromEnv()
if (services) {
  setErrorSink((line) => services.diagnostics.logError(line), `${__APP_VERSION__}+${__APP_BUILD__}`)
  // A crash of the Android app itself: sent when the app has given the page its key, and again
  // when someone signs in (it stays in the app until the server has it).
  const sendCrash = () => void sendAndroidCrash((line) => services.diagnostics.logError(line))
  sendCrash()
  window.addEventListener(READY_EVENT, sendCrash)
  services.auth.onSessionChange((session) => {
    // After the callback: a Supabase call made inside it can wait on the sign-in it is part of.
    if (session) setTimeout(sendCrash, 0)
  })
}

function start() {
  // The language file did not come (an update deleted it): reload once for matching files.
  if (!i18n.hasResourceBundle(i18n.resolvedLanguage ?? 'en', 'translation') && reloadOnce()) return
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
}

void i18nReady.then(start)
