/**
 * "Orbit": the Coached by Curbs theme. A peaceful ambient space loop, composed in code and
 * synthesized live: slow warm chords, a soft sub swell, sparse glassy bells drifting through a
 * stereo echo, faint star twinkles and a long cosmic reverb. No drums. ~27 s loop, D major.
 */
import { audio } from './sound'

const BPM = 72
const STEP = 60 / BPM / 2 // one 8th note
const BAR = 8
const BARS = 8
const STEPS = BARS * BAR

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
const _ = null

// Two bars per chord: Dmaj9, Bm11, Gmaj7(#11), Asus
const CHORDS = [
  [50, 57, 61, 64, 69],
  [47, 54, 57, 62, 64],
  [43, 50, 54, 57, 61],
  [45, 52, 57, 59, 64],
]
const ROOTS = [38, 35, 31, 33]
// Bell melody, two bars (16 eighths) per chord, mostly space
const MELODY = [
  [78, _, _, _, 76, _, _, _, 73, _, _, _, _, _, _, _],
  [74, _, _, 76, _, _, 78, _, _, _, _, _, _, _, 81, _],
  [79, _, _, _, 78, _, _, 74, _, _, _, _, _, _, _, _],
  [76, _, _, _, _, _, 73, _, 71, _, _, _, 69, _, _, _],
]

let bus: GainNode | null = null
let space: AudioNode | null = null
let echo: AudioNode | null = null
let timer: number | null = null
let nextTime = 0
let step = 0
let playing = false

function ensureBus() {
  const a = audio()
  if (!a) return null
  if (!bus) {
    const c = a.c
    bus = c.createGain()
    bus.gain.value = 0
    bus.connect(a.master)

    // cosmic reverb: 6 s of decaying stereo noise, darkened
    const len = Math.floor(c.sampleRate * 6)
    const ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < len; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.35
        d[i] = lp * Math.pow(1 - i / len, 2.2)
      }
    }
    const verb = c.createConvolver()
    verb.buffer = ir
    const verbIn = c.createGain()
    const verbOut = c.createGain()
    verbOut.gain.value = 0.9
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 180
    verbIn.connect(hp).connect(verb).connect(verbOut).connect(bus)
    space = verbIn

    // slow dotted-quarter echo drifting left and right
    const dl = c.createDelay(2)
    const dr = c.createDelay(2)
    dl.delayTime.value = STEP * 3
    dr.delayTime.value = STEP * 3
    const fb = c.createGain()
    fb.gain.value = 0.5
    const tone = c.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2600
    const pl = c.createStereoPanner()
    pl.pan.value = -0.75
    const pr = c.createStereoPanner()
    pr.pan.value = 0.75
    const echoIn = c.createGain()
    echoIn.connect(dl)
    dl.connect(tone).connect(dr)
    dr.connect(fb).connect(dl)
    const wet = c.createGain()
    wet.gain.value = 0.35
    dl.connect(pl).connect(wet)
    dr.connect(pr).connect(wet)
    wet.connect(bus)
    wet.connect(verbIn)
    echo = echoIn
  }
  return a
}

function out(c: AudioContext, at: number, peak: number, attack: number, hold: number, release: number, pan = 0, wet = 0.6, dry = 1) {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + attack)
  g.gain.setValueAtTime(peak, at + attack + Math.max(0, hold))
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + Math.max(0, hold) + release)
  const p = c.createStereoPanner()
  p.pan.value = pan
  g.connect(p)
  if (dry > 0) {
    const d = c.createGain()
    d.gain.value = dry
    p.connect(d).connect(bus!)
  }
  if (space && wet > 0) {
    const w = c.createGain()
    w.gain.value = wet
    p.connect(w).connect(space)
  }
  return g
}

/** Warm, slowly breathing chord: detuned sines + soft triangles under a moving lowpass. */
function pad(c: AudioContext, at: number, len: number, notes: number[], peak = 0.03) {
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.Q.value = 0.4
  lp.frequency.setValueAtTime(500, at)
  lp.frequency.linearRampToValueAtTime(1500, at + len * 0.5)
  lp.frequency.linearRampToValueAtTime(700, at + len)
  lp.connect(out(c, at, peak, 2.6, len - 2.6, 3.2, 0, 0.9))
  notes.forEach((n, i) => {
    ;[-6, 6].forEach((det, k) => {
      const o = c.createOscillator()
      o.type = k === 0 ? 'sine' : 'triangle'
      o.frequency.value = hz(n)
      o.detune.value = det + (i % 2 ? 3 : -3)
      o.connect(lp)
      o.start(at)
      o.stop(at + len + 3.4)
    })
  })
}

/** Deep, quiet sub swell on the chord root. */
function sub(c: AudioContext, at: number, len: number, midi: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.value = hz(midi)
  o.connect(out(c, at, 0.07, 2.2, len - 2.2, 2.5, 0, 0, 1))
  o.start(at)
  o.stop(at + len + 2.6)
}

/** Glassy FM bell, soft attack, long tail into the echo and reverb. */
function bell(c: AudioContext, at: number, midi: number, vel = 1, pan = 0) {
  const f = hz(midi)
  const car = c.createOscillator()
  const mod = c.createOscillator()
  const idx = c.createGain()
  car.frequency.value = f
  mod.frequency.value = f * 2.0
  idx.gain.setValueAtTime(f * 1.1, at)
  idx.gain.exponentialRampToValueAtTime(f * 0.02, at + 1.6)
  mod.connect(idx).connect(car.frequency)
  const g = out(c, at, 0.11 * vel, 0.02, 0.05, 2.8, pan, 0.8)
  if (echo) g.connect(echo)
  car.connect(g)
  car.start(at)
  mod.start(at)
  car.stop(at + 3)
  mod.stop(at + 3)
  window.dispatchEvent(new CustomEvent('curbs:beat', { detail: { at, delay: Math.max(0, at - c.currentTime), soft: true } }))
}

/** A faint star twinkle high up, placed somewhere in the stereo field. */
function twinkle(c: AudioContext, at: number, midi: number, pan: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.value = hz(midi)
  o.connect(out(c, at, 0.018, 0.01, 0, 1.1, pan, 1, 0.6))
  o.start(at)
  o.stop(at + 1.2)
}

/** A slow airy swoosh, like something passing far away. */
function drift(c: AudioContext, noise: AudioBuffer, at: number, len: number) {
  const s = c.createBufferSource()
  s.buffer = noise
  s.loop = true
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = 3
  f.frequency.setValueAtTime(400, at)
  f.frequency.exponentialRampToValueAtTime(2400, at + len * 0.6)
  f.frequency.exponentialRampToValueAtTime(900, at + len)
  const pan = c.createStereoPanner()
  pan.pan.setValueAtTime(-0.8, at)
  pan.pan.linearRampToValueAtTime(0.8, at + len)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.03, at + len * 0.5)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  s.connect(f).connect(g).connect(pan).connect(bus!)
  if (space) pan.connect(space)
  s.start(at)
  s.stop(at + len + 0.1)
}

function scheduleStep(c: AudioContext, noise: AudioBuffer, s: number, at: number) {
  const bar = Math.floor(s / BAR)
  const pair = Math.floor(bar / 2)
  const i = s % (BAR * 2)

  if (i === 0) {
    pad(c, at, STEP * 16, CHORDS[pair], bar >= 4 ? 0.034 : 0.028)
    sub(c, at, STEP * 16, ROOTS[pair])
  }
  const note = MELODY[pair][i]
  if (note !== null) bell(c, at, note, i === 0 ? 1 : 0.8, ((s * 5) % 7) / 6 - 0.5)

  // twinkles: a few per chord, high chord tones
  if ((s * 11) % 5 === 0 && i % 2 === 1) {
    const ch = CHORDS[pair]
    twinkle(c, at + STEP * 0.5, ch[(s * 3) % ch.length] + 24, ((s * 13) % 11) / 5 - 1)
  }
  if (s === BAR * 6) drift(c, noise, at, STEP * 14)
}

function tick() {
  const a = audio()
  if (!a || !playing) return
  while (nextTime < a.c.currentTime + 0.2) {
    scheduleStep(a.c, a.noise, step, nextTime)
    nextTime += STEP
    step = (step + 1) % STEPS
  }
}

export function startTheme(volume = 0.8) {
  const a = ensureBus()
  if (!a || playing) return
  playing = true
  step = 0
  nextTime = a.c.currentTime + 0.1
  bus!.gain.cancelScheduledValues(a.c.currentTime)
  bus!.gain.setTargetAtTime(volume, a.c.currentTime, 1.2)
  tick()
  timer = window.setInterval(tick, 40)
}

export function stopTheme() {
  if (!playing) return
  playing = false
  if (timer !== null) window.clearInterval(timer)
  timer = null
  const a = audio()
  if (a && bus) {
    bus.gain.cancelScheduledValues(a.c.currentTime)
    bus.gain.setTargetAtTime(0, a.c.currentTime, 0.5)
  }
}

export const themePlaying = () => playing

/** Open the bus for a one-off phrase when the loop isn't running. */
function borrowBus(t: number, hold: number) {
  if (playing) return
  bus!.gain.cancelScheduledValues(t)
  bus!.gain.setValueAtTime(0.8, t)
  bus!.gain.setTargetAtTime(0, t + hold, 0.8)
}

/** The opening: a slow chord bloom with the first bells of the melody. */
export function introSting() {
  const a = ensureBus()
  if (!a) return
  const t = a.c.currentTime + 0.05
  borrowBus(t, 4.5)
  pad(a.c, t, 3.5, [50, 57, 62, 66, 69], 0.035)
  sub(a.c, t, 3.5, 38)
  ;[78, 81, 85].forEach((n, i) => bell(a.c, t + 0.3 + i * STEP * 1.5, n, 0.9, i - 1))
}

/** A short rising bell figure for wins (the orb catch). */
export function hookLick() {
  const a = ensureBus()
  if (!a) return
  const t = a.c.currentTime + 0.02
  borrowBus(t, 2)
  ;[74, 78, 81, 86].forEach((n, i) => bell(a.c, t + i * 0.11, n, 1, (i - 1.5) / 2))
}
