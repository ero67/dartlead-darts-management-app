import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Capacitor } from '@capacitor/core'
import { inject as injectAnalytics } from '@vercel/analytics'
import '@fontsource-variable/geist'
// Barlow Condensed is only used for numerals and short labels: latin subsets only.
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-ext-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-ext-600.css'
import './tailwind.css'
import App from './App.jsx'
import { crashReportService } from './services/crashReportService.js'
import { usageService } from './services/usageService.js'
import { initTestAPI } from './utils/testAPI.js'

crashReportService.listen()
// Before rendering: that creates darts-device-id, which would make a new device look old.
usageService.listen()

// Initialize test API for Cypress (development only)
initTestAPI()

// Vercel Web Analytics (cookieless page views). The script comes from the
// serving origin, which the Android shell does not have, so web only.
if (!Capacitor.isNativePlatform()) injectAnalytics()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
