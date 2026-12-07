import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installSoundEffects } from './lib/sound'

installSoundEffects()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/**
 * When the app comes back into view, check whether a newer version has been deployed.
 * The built script's file name changes with every deploy, so a different name means reload.
 */
function currentScript() {
  return document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute('src') ?? ''
}
async function checkForUpdate() {
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text()
    const latest = /<script[^>]*type="module"[^>]*src="([^"]*\/assets\/[^"]+)"/.exec(html)?.[1]
    if (latest && currentScript() && latest !== currentScript()) window.location.reload()
  } catch {
    /* offline: try again next time */
  }
}
if (import.meta.env.PROD) {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate()
  })
  window.addEventListener('focus', () => void checkForUpdate())
  window.addEventListener('pageshow', () => void checkForUpdate())
  void checkForUpdate()
  setInterval(() => void checkForUpdate(), 5 * 60 * 1000)
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {})
  })
}
