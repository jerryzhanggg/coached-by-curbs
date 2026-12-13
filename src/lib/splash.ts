const shownAt = performance.now()
let done = false

/** Fade out the loading screen from index.html (kept up at least ~0.7 s so it doesn't flash). */
export function hideSplash() {
  if (done) return
  done = true
  const el = document.getElementById('splash')
  if (!el) return
  const wait = Math.max(0, 700 - (performance.now() - shownAt))
  setTimeout(() => {
    el.classList.add('out')
    setTimeout(() => el.remove(), 500)
  }, wait)
}

// never leave someone stuck on it
setTimeout(hideSplash, 8000)
