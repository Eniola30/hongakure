import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { notifyNativeAppReady } from './appUpdater.js'
import './index.css'
import { isNativeWrapper } from './platform.js'

// Confirm bundle health immediately on Android Capacitor launch before any network work
notifyNativeAppReady()

if ('serviceWorker' in navigator) {
  if (isNativeWrapper()) {
    // Skip registering sw.js inside Electron or Capacitor and remove any stale SW/caches
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((registration) => registration.unregister())),
      )
      .catch(() => {
        /* Service worker cleanup is best-effort in native wrappers. */
      })
    if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith('hidden-book-village-'))
              .map((key) => caches.delete(key)),
          ),
        )
        .catch(() => {
          /* Cache cleanup is best-effort in native wrappers. */
        })
    }
  } else if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* Service worker registration is optional. */
      })
    })
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
