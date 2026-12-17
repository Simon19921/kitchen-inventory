import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import './i18n'
import './index.css'
import { Root } from './Root'
import { servicesFromEnv } from './services/config'

// Service worker: precaches the app shell so the app opens offline and can be installed.
registerSW({ immediate: true })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Root services={servicesFromEnv()} />
    </BrowserRouter>
  </StrictMode>,
)
