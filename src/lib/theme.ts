/**
 * "Chrome Phonk" (galactic mix): the Coached by Curbs theme, an original loop composed in code
 * and synthesized live. Cowbell + FM-bell hook through a stereo echo and a long cosmic reverb,
 * sliding 808, kick, clap, hats with rolls, a nebula pad, star sparkles and whoosh risers. 140 BPM.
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
let space: AudioNode | null = null // send into a long cosmic reverb
let echo: AudioNode | null = null // send into a stereo echo that also feeds the reverb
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
    shaper.curve = curve(2.4)
    shaper.oversample = '2x'
    const g = a.c.createGain()
    g.gain.value = 0.5
    shaper.connect(g).connect(bus)

    // cosmic reverb: 4.5 s of decaying stereo noise as the impulse
    const len = Math.floor(a.c.sampleRate * 4.5)
    const ir = a.c.createBuffer(2, len, a.c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6)
    }
    const verb = a.c.createConvolver()
    verb.buffer = ir
    const verbIn = a.c.createGain()
    verbIn.gain.value = 1
    const verbOut = a.c.createGain()
    verbOut.gain.value = 0.55
    const verbHp = a.c.createBiquadFilter()
    verbHp.type = 'highpass'
    verbHp.frequency.value = 220
    verbIn.connect(verbHp).connect(verb).connect(verbOut).connect(bus)
    space = verbIn

    // dotted-8th echo, bouncing left/right
    const dl = a.c.createDelay(1)
    const dr = a.c.createDelay(1)
    dl.delayTime.value = STEP * 3
    dr.delayTime.value = STEP * 3
    const fb = a.c.createGain()
    fb.gain.value = 0.42
    const tone = a.c.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 3200
    const panL = a.c.createStereoPanner()
    panL.pan.value = -0.7
    const panR = a.c.createStereoPanner()
    panR.pan.value = 0.7
    const echoIn = a.c.createGain()
    echoIn.gain.value = 1
    echoIn.connect(dl)
    dl.connect(tone).connect(dr)
    dr.connect(fb).connect(dl)
    const wet = a.c.createGain()
    wet.gain.value = 0.38
    dl.connect(panL).connect(wet)
    dr.connect(panR).connect(wet)
    wet.connect(bus)
    wet.connect(verbIn)
    echo = echoIn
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
  const out = envGain(c, at, 0.085 * vel, 0.002, 0.3, dest)
  bp.connect(out)
  if (echo) out.connect(echo)
  if (space) out.connect(space)
  // glassy FM bell layered on top: this is what makes it float
  const car = c.createOscillator()
  const mod = c.createOscillator()
  const modGain = c.createGain()
  car.frequency.value = f
  mod.frequency.value = f * 3.5
  modGain.gain.setValueAtTime(f * 2.2, at)
  modGain.gain.exponentialRampToValueAtTime(f * 0.05, at + 0.8)
  mod.connect(modGain).connect(car.frequency)
  const bell = envGain(c, at, 0.11 * vel, 0.004, 1.4, dest)
  car.connect(bell)
  if (echo) bell.connect(echo)
  if (space) bell.connect(space)
  car.start(at)
  mod.start(at)
  car.stop(at + 1.5)
  mod.stop(at + 1.5)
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

function noiseHit(c: AudioContext, noise: AudioBuffer, at: number, type: BiquadFilterType, freq: number, peak: number, decay: number, q = 0.8, wet = false) {
  const s = c.createBufferSource()
  s.buffer = noise
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const e = envGain(c, at, peak, 0.001, decay, bus!)
  if (wet && space) e.connect(space)
  s.connect(f).connect(e)
  s.start(at, Math.random() * 0.5)
  s.stop(at + decay + 0.05)
}

function pad(c: AudioContext, at: number, len: number, notes: number[], peak = 0.05) {
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(400, at)
  lp.frequency.linearRampToValueAtTime(1100, at + len * 0.5)
  lp.frequency.linearRampToValueAtTime(500, at + len)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(peak, at + 1.2)
  g.gain.setValueAtTime(peak, at + len - 0.6)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  lp.connect(g).connect(bus!)
  if (space) g.connect(space)
  notes.forEach((n) =>
    [-12, 0, 12].forEach((det) => {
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
    noiseHit(c, noise, at, 'bandpass', 1500, 0.35, 0.16, 0.9, true)
    noiseHit(c, noise, at + 0.012, 'bandpass', 1500, 0.25, 0.12, 0.9)
  }
  // hats: 8ths, with 32nd rolls at the end of every 4th bar
  const roll = bar % 4 === 3 && i >= 12
  if (i % 2 === 0 || roll) noiseHit(c, noise, at, 'highpass', 8000, i % 4 === 2 ? 0.11 : 0.07, 0.035)
  if (roll) noiseHit(c, noise, at + STEP / 2, 'highpass', 8500, 0.06, 0.03)

  // nebula pad under everything, swelling in the second half
  if (i === 0 && bar % 2 === 0) pad(c, at, STEP * 32, CHORDS[bar / 2], bar >= 4 ? 0.06 : 0.035)

  // star sparkle: high plucks drifting across the stereo field (second half, plus a few in the first)
  if ((bar >= 4 && i % 2 === 1) || (bar < 4 && i % 4 === 3 && bar % 2 === 1)) {
    const chord = CHORDS[Math.floor(bar / 2)]
    sparkle(c, at, chord[(s * 7) % chord.length] + 24 + (i % 3 === 0 ? 12 : 0), ((s * 37) % 17) / 8 - 1)
  }

  // whoosh riser into each half
  if ((bar === 3 || bar === 7) && i === 8) riser(c, noise, at, STEP * 8)
}

const CHORDS = [
  [52, 55, 59, 62],
  [53, 57, 60, 64],
  [48, 52, 55, 59],
  [50, 53, 57, 60],
]

function sparkle(c: AudioContext, at: number, midi: number, pan: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.value = hz(midi)
  const p = c.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  const e = envGain(c, at, 0.035, 0.003, 0.5, p)
  p.connect(bus!)
  if (space) p.connect(space)
  o.connect(e)
  o.start(at)
  o.stop(at + 0.6)
}

function riser(c: AudioContext, noise: AudioBuffer, at: number, len: number) {
  const s = c.createBufferSource()
  s.buffer = noise
  s.loop = true
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.Q.value = 2
  f.frequency.setValueAtTime(300, at)
  f.frequency.exponentialRampToValueAtTime(7000, at + len)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.09, at + len * 0.95)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len + 0.05)
  s.connect(f).connect(g).connect(bus!)
  if (space) g.connect(space)
  s.start(at)
  s.stop(at + len + 0.1)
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
  pad(a.c, t, STEP * 18, [52, 59, 64, 71], 0.06)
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
