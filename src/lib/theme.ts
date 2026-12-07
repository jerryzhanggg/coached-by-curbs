/**
 * "Chrome Phonk" — the Coached by Curbs theme. An original loop composed in code and
 * synthesized live: pitched 808 cowbell hook, distorted sliding 808 bass, kick, clap,
 * hats with rolls, and a dark pad on the second half. 140 BPM, E phrygian.
 */
import { audio } from './sound'

const BPM = 140
const STEP = 60 / BPM / 4 // one 16th note
const BARS = 8
const STEPS = BARS * 16

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
const _ = null

// Cowbell hook, two bars at a time (null = rest)
const HOOK_A = [76, _, _, 79, _, _, 77, _, 76, _, _, 74, _, 76, _, _, 76, _, _, 79, _, _, 81, _, 79, _, 77, _, 76, _, 74, _]
const HOOK_B = [72, _, _, 76, _, _, 77, _, 76, _, _, 74, _, 72, _, _, 71, _, _, 74, _, _, 76, _, 77, _, 76, _, 74, _, 71, _]
// 808 roots per bar, with a slide note late in the bar
const BASS: [number, number][] = [
  [28, 31],
  [28, 29],
  [28, 31],
  [28, 26],
  [24, 26],
  [24, 28],
  [26, 29],
  [28, 28],
]
const KICK = new Set([0, 7, 10])
const CLAP = new Set([8])

let bus: GainNode | null = null
let shaper: WaveShaperNode | null = null
let timer: number | null = null
let nextTime = 0
let step = 0
let playing = false

function curve(amount: number) {
  const n = 1024
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1
    c[i] = Math.tanh(x * amount)
  }
  return c
}

function ensureBus() {
  const a = audio()
  if (!a) return null
  if (!bus) {
    bus = a.c.createGain()
    bus.gain.value = 0
    bus.connect(a.master)
    shaper = a.c.createWaveShaper()
    shaper.curve = curve(3.2)
    shaper.oversample = '2x'
    const g = a.c.createGain()
    g.gain.value = 0.55
    shaper.connect(g).connect(bus)
  }
  return a
}

function envGain(c: AudioContext, at: number, peak: number, attack: number, decay: number, dest: AudioNode) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  g.connect(dest)
  return g
}

/** The phonk cowbell: two detuned squares through a bandpass, pitched to the melody. */
function cowbell(c: AudioContext, at: number, midi: number, vel = 1, dest: AudioNode = bus!) {
  const f = hz(midi)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = f * 1.9
  bp.Q.value = 1.6
  const out = envGain(c, at, 0.16 * vel, 0.002, 0.32, dest)
  bp.connect(out)
  ;[1, 1.475].forEach((r) => {
    const o = c.createOscillator()
    o.type = 'square'
    o.frequency.value = f * r
    o.connect(bp)
    o.start(at)
    o.stop(at + 0.4)
  })
}

function bass808(c: AudioContext, at: number, midi: number, len: number, slideTo?: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(hz(midi) * 2.2, at)
  o.frequency.exponentialRampToValueAtTime(hz(midi), at + 0.05)
  if (slideTo !== undefined) o.frequency.exponentialRampToValueAtTime(hz(slideTo), at + len * 0.9)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.9, at + 0.01)
  g.gain.setValueAtTime(0.9, at + len * 0.6)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  o.connect(g).connect(shaper!)
  o.start(at)
  o.stop(at + len + 0.05)
}

function kick(c: AudioContext, at: number) {
  const o = c.createOscillator()
  o.frequency.setValueAtTime(160, at)
  o.frequency.exponentialRampToValueAtTime(42, at + 0.12)
  o.connect(envGain(c, at, 0.9, 0.002, 0.22, bus!))
  o.start(at)
  o.stop(at + 0.3)
  window.dispatchEvent(new CustomEvent('curbs:beat', { detail: { at, delay: Math.max(0, at - c.currentTime) } }))
}

function noiseHit(c: AudioContext, noise: AudioBuffer, at: number, type: BiquadFilterType, freq: number, peak: number, decay: number, q = 0.8) {
  const s = c.createBufferSource()
  s.buffer = noise
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  s.connect(f).connect(envGain(c, at, peak, 0.001, decay, bus!))
  s.start(at, Math.random() * 0.5)
  s.stop(at + decay + 0.05)
}

function pad(c: AudioContext, at: number, len: number, notes: number[]) {
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(400, at)
  lp.frequency.linearRampToValueAtTime(1100, at + len * 0.5)
  lp.frequency.linearRampToValueAtTime(500, at + len)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.06, at + 0.4)
  g.gain.setValueAtTime(0.06, at + len - 0.3)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  lp.connect(g).connect(bus!)
  notes.forEach((n) =>
    [-7, 7].forEach((det) => {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = hz(n)
      o.detune.value = det
      o.connect(lp)
      o.start(at)
      o.stop(at + len + 0.05)
    }),
  )
}

function scheduleStep(c: AudioContext, noise: AudioBuffer, s: number, at: number) {
  const bar = Math.floor(s / 16)
  const i = s % 16
  // hook: A for bars 1–4, B for bars 5–8
  const hook = bar < 4 ? HOOK_A : HOOK_B
  const note = hook[(bar % 2) * 16 + i]
  if (note !== null) cowbell(c, at, note, i % 4 === 0 ? 1 : 0.8)

  const [root, slide] = BASS[bar]
  if (i === 0) bass808(c, at, root, STEP * 9)
  if (i === 10) bass808(c, at, root, STEP * 6, slide)

  if (KICK.has(i) && !(bar === 7 && i === 10)) kick(c, at)
  if (CLAP.has(i)) {
    noiseHit(c, noise, at, 'bandpass', 1500, 0.35, 0.16, 0.9)
    noiseHit(c, noise, at + 0.012, 'bandpass', 1500, 0.25, 0.12, 0.9)
  }
  // hats: 8ths, with 32nd rolls at the end of every 4th bar
  const roll = bar % 4 === 3 && i >= 12
  if (i % 2 === 0 || roll) noiseHit(c, noise, at, 'highpass', 8000, i % 4 === 2 ? 0.11 : 0.07, 0.035)
  if (roll) noiseHit(c, noise, at + STEP / 2, 'highpass', 8500, 0.06, 0.03)

  // dark pad across the second half
  if (bar >= 4 && i === 0 && bar % 2 === 0) pad(c, at, STEP * 32, bar === 4 ? [52, 55, 59] : [50, 53, 57])
}

function tick() {
  const a = audio()
  if (!a || !playing) return
  while (nextTime < a.c.currentTime + 0.15) {
    scheduleStep(a.c, a.noise, step, nextTime)
    nextTime += STEP
    step = (step + 1) % STEPS
  }
}

export function startTheme(volume = 0.42) {
  const a = ensureBus()
  if (!a || playing) return
  playing = true
  step = 0
  nextTime = a.c.currentTime + 0.08
  bus!.gain.cancelScheduledValues(a.c.currentTime)
  bus!.gain.setTargetAtTime(volume, a.c.currentTime, 0.6)
  tick()
  timer = window.setInterval(tick, 25)
}

export function stopTheme() {
  if (!playing) return
  playing = false
  if (timer !== null) window.clearInterval(timer)
  timer = null
  const a = audio()
  if (a && bus) {
    bus.gain.cancelScheduledValues(a.c.currentTime)
    bus.gain.setTargetAtTime(0, a.c.currentTime, 0.25)
  }
}

export const themePlaying = () => playing

/** The signature: first phrase of the hook over an 808 hit, about three seconds. */
export function introSting() {
  const a = ensureBus()
  if (!a) return
  const t = a.c.currentTime + 0.05
  bus!.gain.cancelScheduledValues(t)
  bus!.gain.setValueAtTime(playing ? bus!.gain.value : 0.5, t)
  const notes: [number, number][] = [
    [76, 0],
    [79, 3],
    [77, 6],
    [76, 8],
    [74, 11],
    [76, 13],
  ]
  notes.forEach(([n, s]) => cowbell(a.c, t + s * STEP, n))
  kick(a.c, t)
  bass808(a.c, t, 28, STEP * 16, 26)
  noiseHit(a.c, a.noise, t + 8 * STEP, 'bandpass', 1500, 0.35, 0.18, 0.9)
  if (!playing) bus!.gain.setTargetAtTime(0, t + STEP * 20, 0.3)
}

/** A quick piece of the hook for wins (the orb catch). */
export function hookLick() {
  const a = ensureBus()
  if (!a) return
  const t = a.c.currentTime + 0.02
  if (!playing) {
    bus!.gain.cancelScheduledValues(t)
    bus!.gain.setValueAtTime(0.5, t)
    bus!.gain.setTargetAtTime(0, t + 1.2, 0.3)
  }
  ;[76, 79, 81, 83].forEach((n, i) => cowbell(a.c, t + i * STEP * 1.5, n, 1))
}
