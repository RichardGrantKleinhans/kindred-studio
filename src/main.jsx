import React from 'react'
import ReactDOM from 'react-dom/client'
import KindredStudio from './kindred-studio'
import './i18n'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <KindredStudio />
  </React.StrictMode>
)

// PWA: offline app shell. Production only — the dev server
// shouldn't fight the service worker cache.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
