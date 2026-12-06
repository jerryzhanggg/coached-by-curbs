import { useEffect } from 'react'

/** Restarts a CSS animation class on an element, so it plays again on every tap. */
export function replay(el: Element | null, cls: string) {
  if (!el) return
  el.classList.remove(cls)
  void (el as HTMLElement).offsetWidth
  el.classList.add(cls)
}

const buzz = (ms: number | number[] = 8) => {
  if (navigator.vibrate) navigator.vibrate(ms)
}

/**
 * Little touch toys that run everywhere in the app:
 * - drag a finger (or the mouse button) anywhere to leave a trail of chrome sparkles
 * - tap empty space for a chrome ripple
 * - tap any pill to make it jiggle
 * - on a Mac, cards tilt toward the cursor
 */
export function Fidgets() {
  useEffect(() => {
    let down = false
    let last = 0
    const layer = document.createElement('div')
    layer.className = 'fidget-layer'
    document.body.appendChild(layer)

    const spawn = (cls: string, x: number, y: number, life: number, style: Record<string, string> = {}) => {
      const n = document.createElement('span')
      n.className = cls
      n.style.left = `${x}px`
      n.style.top = `${y}px`
      Object.entries(style).forEach(([k, v]) => n.style.setProperty(k, v))
      layer.appendChild(n)
      setTimeout(() => n.remove(), life)
    }

    const onDown = (e: PointerEvent) => {
      down = true
      const t = e.target as HTMLElement
      const pill = t.closest('.pill')
      if (pill) {
        replay(pill, 'jiggle')
        buzz(6)
      }
      // Ripple only on empty space, not on things that do something
      if (!t.closest('button, a, input, select, textarea, label, .card, nav, aside, header')) {
        spawn('fidget-ripple', e.clientX, e.clientY, 700)
        buzz(5)
      }
    }
    const onUp = () => {
      down = false
    }
    const onMove = (e: PointerEvent) => {
      // Sparkle trail while dragging
      if (down) {
        const now = performance.now()
        if (now - last > 28) {
          last = now
          const dx = (Math.random() - 0.5) * 40
          const dy = (Math.random() - 0.5) * 40 + 18
          spawn('fidget-spark', e.clientX, e.clientY, 750, { '--dx': `${dx}px`, '--dy': `${dy}px` })
        }
      }
      // Card tilt for mouse users
      if (e.pointerType === 'mouse') {
        const card = (e.target as HTMLElement).closest<HTMLElement>('.card')
        document.querySelectorAll<HTMLElement>('.card[data-tilt]').forEach((c) => {
          if (c !== card) {
            c.style.removeProperty('--rx')
            c.style.removeProperty('--ry')
            c.removeAttribute('data-tilt')
          }
        })
        if (card) {
          const r = card.getBoundingClientRect()
          const px = (e.clientX - r.left) / r.width - 0.5
          const py = (e.clientY - r.top) / r.height - 0.5
          card.setAttribute('data-tilt', '')
          card.style.setProperty('--rx', `${(-py * 5).toFixed(2)}deg`)
          card.style.setProperty('--ry', `${(px * 5).toFixed(2)}deg`)
          card.style.setProperty('--mx', `${((px + 0.5) * 100).toFixed(1)}%`)
          card.style.setProperty('--my', `${((py + 0.5) * 100).toFixed(1)}%`)
        }
      }
    }

    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('pointermove', onMove)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('pointermove', onMove)
      layer.remove()
    }
  }, [])
  return null
}

export { buzz }
