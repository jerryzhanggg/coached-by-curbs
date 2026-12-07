import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installSoundEffects } from './lib/sound'

installSoundEffects()

/**
 * iOS 26 home-screen apps can end the page ~34 pt above the bottom of the screen (above the
 * home bar) while still reporting that space as a safe-area inset, so the tab bar ends up with
 * a tall empty strip under it. Detect that and drop the extra padding.
 */
function fitTabBar() {
  const nav = navigator as Navigator & { standalone?: boolean }
  const standalone = window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  const gap = window.screen.height - window.innerHeight
  document.documentElement.style.setProperty('--nav-pad', standalone && gap > 20 ? '4px' : 'min(env(safe-area-inset-bottom), 18px)')
}
fitTabBar()
window.addEventListener('resize', fitTabBar)
window.addEventListener('orientationchange', fitTabBar)

/**
 * iOS home-screen apps also shrink the page the first time the keyboard opens and never grow
 * it back, which leaves a dead band under the tab bar. When focus leaves a text field (or the
 * app comes back on screen) and the page is still short, force WebKit to re-measure by briefly
 * hiding the app root. A quick blur veil hides the flicker.
 */
let maxVH = window.innerHeight
window.addEventListener('resize', () => {
  maxVH = Math.max(maxVH, window.innerHeight)
})
function stuck() {
  const nav = navigator as Navigator & { standalone?: boolean }
  const standalone = window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  return standalone && Math.max(maxVH, window.screen.height) - window.innerHeight > 4
}
function healViewport() {
  if (!stuck()) return
  const root = document.getElementById('root')
  if (!root) return
  const y = window.scrollY
  const veil = document.createElement('div')
  veil.style.cssText = 'position:fixed;inset:0;z-index:9000;pointer-events:none;background:rgb(0 0 0/.35);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);opacity:0;transition:opacity .15s ease-out'
  document.body.appendChild(veil)
  requestAnimationFrame(() => (veil.style.opacity = '1'))
  setTimeout(() => {
    root.style.display = 'none'
    void root.offsetHeight // forced reflow makes WebKit recompute the viewport
    root.style.display = ''
    window.scrollTo(0, y)
    fitTabBar()
    veil.style.transition = 'opacity .45s ease'
    veil.style.opacity = '0'
    setTimeout(() => veil.remove(), 500)
  }, 170)
}
document.addEventListener('focusout', (e) => {
  const t = e.target
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) setTimeout(healViewport, 160)
})
window.addEventListener('pageshow', () => setTimeout(healViewport, 300))
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') setTimeout(healViewport, 300)
})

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
