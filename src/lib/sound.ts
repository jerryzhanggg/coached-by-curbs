/**
 * Every sound in the app, synthesized live with Web Audio (no files to download).
 * Two palettes: "chrome" (crisp metallic ticks, glassy chimes) on the regular pages and
 * "space" (soft synth blips, whooshes, a black-hole rumble, a faint hum) on the solar-system Home.
 */

import { hookLick, introSting, startTheme, stopTheme, themePlaying } from './theme'

const KEY = 'curbs-sound'
const HUM_KEY = 'curbs-theme'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
const listeners = new Set<() => void>()

function read(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

export const sound = {
  enabled: read(KEY, true),
  hum: read(HUM_KEY, true),
}

export function setSoundEnabled(on: boolean) {
  sound.enabled = on
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
  if (master && ctx) master.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05)
  if (on) chrome.tick()
  syncHum()
  listeners.forEach((f) => f())
}

export function setHumEnabled(on: boolean) {
  sound.hum = on
  try {
    localStorage.setItem(HUM_KEY, on ? '1' : '0')
  } catch {
    /* ignore */
  }
  syncHum()
  listeners.forEach((f) => f())
}

export function onSoundChange(f: () => void) {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** Browsers (iPhone especially) only allow audio after a tap, so the context starts on the first one. */
function ac(): AudioContext | null {
  if (!sound.enabled) return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.9
    const comp = ctx.createDynamicsCompressor()
    master.connect(comp).connect(ctx.destination)
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

function env(c: AudioContext, peak: number, attack: number, decay: number, at = c.currentTime) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  g.connect(master!)
  return g
}

function tone(type: OscillatorType, freq: number, peak: number, attack: number, decay: number, delay = 0, glideTo?: number) {
  const c = ac()
  if (!c) return
  const at = c.currentTime + delay
  const o = c.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, at + attack + decay)
  o.connect(env(c, peak, attack, decay, at))
  o.start(at)
  o.stop(at + attack + decay + 0.05)
}

function noise(peak: number, attack: number, decay: number, filter: BiquadFilterType, from: number, to = from, q = 1, delay = 0) {
  const c = ac()
  if (!c || !noiseBuf) return
  const at = c.currentTime + delay
  const s = c.createBufferSource()
  s.buffer = noiseBuf
  const f = c.createBiquadFilter()
  f.type = filter
  f.Q.value = q
  f.frequency.setValueAtTime(from, at)
  f.frequency.exponentialRampToValueAtTime(to, at + attack + decay)
  s.connect(f).connect(env(c, peak, attack, decay, at))
  s.start(at, Math.random() * 0.5)
  s.stop(at + attack + decay + 0.05)
}

/** Polished-steel palette for the regular pages. */
export const chrome = {
  tick() {
    noise(0.22, 0.001, 0.03, 'highpass', 5200, 5200, 0.7)
    tone('sine', 3150, 0.05, 0.001, 0.05)
  },
  hover() {
    noise(0.045, 0.001, 0.018, 'bandpass', 7000, 7000, 3)
  },
  /** A save: bright glassy chime with slightly inharmonic partials, like a struck rod. */
  save() {
    ;[
      [1318.5, 0],
      [1975.5, 0.07],
      [2637, 0.14],
    ].forEach(([f, d]) => {
      tone('sine', f, 0.12, 0.004, 0.7, d)
      tone('sine', f * 2.76, 0.025, 0.002, 0.25, d)
    })
  },
  /** Bigger win: the chime plus a rising shimmer. */
  win() {
    chrome.save()
    noise(0.06, 0.08, 0.5, 'bandpass', 3000, 9000, 4, 0.05)
    tone('triangle', 3520, 0.06, 0.01, 0.9, 0.24)
  },
  error() {
    tone('square', 220, 0.05, 0.003, 0.12)
    tone('square', 185, 0.05, 0.003, 0.16, 0.1)
  },
}

/** Soft synth palette for the solar system. */
export const space = {
  tick() {
    tone('sine', 880, 0.09, 0.003, 0.09, 0, 1320)
  },
  hover() {
    tone('sine', 1760, 0.025, 0.004, 0.06)
  },
  planetHover() {
    tone('sine', 660, 0.05, 0.01, 0.35)
    tone('sine', 990, 0.025, 0.01, 0.3, 0.03)
  },
  /** Flying toward a planet. */
  whoosh() {
    noise(0.16, 0.12, 0.55, 'bandpass', 400, 2400, 1.4)
    tone('sine', 330, 0.07, 0.05, 0.5, 0.05, 660)
  },
  /** Pulling back out to the whole system. */
  back() {
    noise(0.1, 0.08, 0.45, 'bandpass', 2000, 350, 1.4)
  },
  /** Falling into the black hole. */
  rumble() {
    const c = ac()
    if (!c) return
    tone('sine', 70, 0.35, 0.05, 1.3, 0, 38)
    tone('sine', 105, 0.12, 0.05, 1.0, 0, 52)
    noise(0.12, 0.2, 0.9, 'lowpass', 600, 120, 0.8)
  },
}

/** The orb catch: a lick of the theme's cowbell hook with a sparkle. */
export function orbCatch() {
  hookLick()
  noise(0.1, 0.002, 0.25, 'highpass', 4000, 9000, 0.7, 0.2)
  tone('sine', 2093, 0.08, 0.005, 0.6, 0.26)
}

// ---- Theme song on Home (replaces the old hum) ----

let themeWanted = true // plays on every page; the Theme button turns it off

/** Shared engine for the theme module. */
export function audio() {
  const c = ac()
  if (!c || !master || !noiseBuf) return null
  return { c, master, noise: noiseBuf }
}

function syncHum() {
  const should = themeWanted && sound.enabled && sound.hum && document.visibilityState === 'visible' && !!ctx
  if (should && !themePlaying()) startTheme()
  if (!should && themePlaying()) stopTheme()
}

export function wantHum(on: boolean) {
  themeWanted = on
  syncHum()
}

// ---- Global wiring: taps and Mac hovers anywhere in the app ----

const TAPPABLE = 'button, a, select, summary, [role="tab"], [role="button"], input[type="checkbox"], input[type="file"], label:has(input[type="checkbox"])'
const HOVERABLE = 'button, a, .pill, .card, [role="tab"], select'

let installed = false
export function installSoundEffects() {
  if (installed) return
  installed = true
  themeWanted = true
  const onHome = () => window.location.pathname === '/'

  document.addEventListener(
    'pointerdown',
    (e) => {
      const first = !ctx
      if (first) ac() // unlock audio on the very first tap
      const el = (e.target as Element | null)?.closest?.(TAPPABLE)
      if (el) (onHome() ? space : chrome).tick()
      if (first) {
        let played = false
        try {
          played = sessionStorage.getItem('curbs-sting') === '1'
          sessionStorage.setItem('curbs-sting', '1')
        } catch {
          /* ignore */
        }
        if (!played && sound.enabled) introSting()
        setTimeout(syncHum, played ? 0 : 1800)
      }
    },
    { capture: true },
  )

  let lastHover: Element | null = null
  let lastAt = 0
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !ctx) return
    const el = (e.target as Element | null)?.closest?.(HOVERABLE) ?? null
    if (!el || el === lastHover) {
      if (!el) lastHover = null
      return
    }
    lastHover = el
    const now = performance.now()
    if (now - lastAt < 70) return
    lastAt = now
    ;(onHome() ? space : chrome).hover()
  })

  document.addEventListener('visibilitychange', syncHum)
}
