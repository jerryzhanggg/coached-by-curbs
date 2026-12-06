import * as THREE from 'three'

/**
 * The galactic bodybuilder: a men's-physique figure made of thousands of tiny stars.
 *
 * Joints (x, y in figure units, about 9 heads tall):
 * 0 head, 1 neck, 2/3 shoulders (L/R), 4/5 elbows, 6/7 wrists, 8/9 pecs, 10 abs centre,
 * 11/12 waist, 13/14 hips, 15/16 knees, 17/18 ankles.
 *
 * Each muscle is an ellipse. Limb muscles ride their bone (they turn and stretch with it); torso
 * muscles are blended from nearby joints. Stars bunch up along each muscle's edge, which draws the
 * separations between muscles, and are lit from the upper left.
 */

export type Pose = { name: string; j: [number, number][] }

type XY = [number, number]
const mirror = (r: XY[]): XY[] => r.map(([x, y]) => [-x, y] as XY)

/** Builds a symmetric pose from the right-hand side, then lets a pose override single joints. */
function pose(name: string, right: { sh: XY; el: XY; wr: XY; pec?: XY; waist?: XY; hip?: XY; knee?: XY; ankle?: XY; head?: XY; neck?: XY }, override: Partial<Record<number, XY>> = {}): Pose {
  const r = {
    head: right.head ?? [0, 8.95],
    neck: right.neck ?? [0, 8.0],
    pec: right.pec ?? [1.05, 6.55],
    waist: right.waist ?? [1.2, 3.35],
    hip: right.hip ?? [1.3, 2.0],
    knee: right.knee ?? [1.35, -2.3],
    ankle: right.ankle ?? [1.25, -6.6],
  }
  const [lsh, lel, lwr, lpec, lwa, lhip, lkn, lan] = mirror([right.sh, right.el, right.wr, r.pec, r.waist, r.hip, r.knee, r.ankle])
  const j: XY[] = [r.head, r.neck, lsh, right.sh, lel, right.el, lwr, right.wr, lpec, r.pec, [0, 4.75], lwa, r.waist, lhip, r.hip, lkn, r.knee, lan, r.ankle]
  for (const [k, v] of Object.entries(override)) if (v) j[Number(k)] = v
  return { name, j }
}

export const POSES: Pose[] = [
  pose('Front double biceps', { sh: [2.75, 7.35], el: [4.75, 7.75], wr: [4.25, 9.95] }),
  pose('Men’s physique front', { sh: [2.65, 7.3], el: [3.55, 5.05], wr: [3.75, 2.95] }, { 4: [-3.65, 5.0], 6: [-1.55, 3.45], 17: [-1.0, -6.6], 15: [-1.2, -2.3] }),
  pose('Front lat spread', { sh: [2.95, 7.3], el: [4.0, 5.6], wr: [1.6, 3.45], waist: [1.15, 3.35] }),
  pose('Vacuum', { sh: [2.55, 7.35], el: [2.45, 10.05], wr: [0.75, 11.2], waist: [1.05, 3.4] }),
  pose('Most muscular', { sh: [2.8, 7.6], el: [3.0, 5.25], wr: [0.6, 4.6], neck: [0, 7.85], head: [0, 8.75] }),
]

// ---------- muscle definitions ----------
// Limb muscles, defined for the RIGHT limb; the left limb mirrors them.
// bone [from, to], t = centre along the bone (0..1), u = half-length as a fraction of the bone,
// v = half-width, s = sideways shift off the bone line, n = stars
type LimbMuscle = { bone: [number, number]; t: number; u: number; v: number; s: number; n: number }
const ARM: LimbMuscle[] = [
  { bone: [3, 5], t: 0.5, u: 0.56, v: 0.5, s: 0, n: 420 }, // upper arm body
  { bone: [5, 7], t: 0.5, u: 0.56, v: 0.36, s: 0, n: 300 }, // forearm body
  { bone: [3, 5], t: 0.06, u: 0.26, v: 0.7, s: 0, n: 560 }, // deltoid cap
  { bone: [3, 5], t: 0.12, u: 0.22, v: 0.34, s: -0.38, n: 220 }, // front delt
  { bone: [3, 5], t: 0.12, u: 0.22, v: 0.34, s: 0.38, n: 220 }, // rear delt
  { bone: [3, 5], t: 0.56, u: 0.34, v: 0.4, s: 0.18, n: 520 }, // biceps
  { bone: [3, 5], t: 0.5, u: 0.38, v: 0.36, s: -0.2, n: 420 }, // triceps
  { bone: [5, 7], t: 0.28, u: 0.34, v: 0.33, s: 0.1, n: 360 }, // brachioradialis
  { bone: [5, 7], t: 0.5, u: 0.42, v: 0.24, s: -0.12, n: 260 }, // forearm flexors
  { bone: [5, 7], t: 1.02, u: 0.12, v: 0.27, s: 0, n: 120 }, // fist
]
const LEG: LimbMuscle[] = [
  { bone: [14, 16], t: 0.5, u: 0.58, v: 0.72, s: 0, n: 700 }, // thigh body
  { bone: [16, 18], t: 0.5, u: 0.58, v: 0.42, s: 0, n: 380 }, // lower leg body
  { bone: [14, 16], t: 1.0, u: 0.1, v: 0.5, s: 0, n: 140 }, // knee
  { bone: [14, 16], t: 0.5, u: 0.44, v: 0.48, s: 0.3, n: 640 }, // vastus lateralis (outer sweep)
  { bone: [14, 16], t: 0.45, u: 0.44, v: 0.3, s: 0, n: 460 }, // rectus femoris
  { bone: [14, 16], t: 0.83, u: 0.17, v: 0.3, s: -0.3, n: 300 }, // vastus medialis teardrop
  { bone: [14, 16], t: 0.28, u: 0.3, v: 0.3, s: -0.48, n: 260 }, // adductors
  { bone: [16, 18], t: 0.3, u: 0.3, v: 0.36, s: 0.2, n: 320 }, // outer calf head
  { bone: [16, 18], t: 0.33, u: 0.32, v: 0.4, s: -0.16, n: 340 }, // inner calf head
  { bone: [16, 18], t: 0.62, u: 0.36, v: 0.17, s: 0.04, n: 220 }, // shin
  { bone: [16, 18], t: 1.03, u: 0.08, v: 0.32, s: 0.1, n: 90 }, // foot
]
const LEFT_OF: Record<number, number> = { 3: 2, 5: 4, 7: 6, 14: 13, 16: 15, 18: 17 }

// Torso muscles: centre = weighted joints + offset (right side; mirrored copies flip x and angle)
type BodyMuscle = { js: number[]; ws: number[]; dx: number; dy: number; rx: number; ry: number; rot: number; n: number; mirror?: boolean }
const BODY: BodyMuscle[] = [
  { js: [2, 3, 11, 12], ws: [0.3, 0.3, 0.2, 0.2], dx: 0, dy: 0.1, rx: 2.15, ry: 2.05, rot: 0, n: 1300 }, // upper torso
  { js: [11, 12, 13, 14], ws: [0.25, 0.25, 0.25, 0.25], dx: 0, dy: 0.05, rx: 1.4, ry: 1.05, rot: 0, n: 520 }, // lower torso
  { js: [1, 3], ws: [0.35, 0.65], dx: -0.1, dy: -0.25, rx: 0.75, ry: 0.55, rot: 0, n: 220, mirror: true }, // shoulder fill
  { js: [0], ws: [1], dx: 0, dy: 0, rx: 0.52, ry: 0.66, rot: 0, n: 520 }, // head
  { js: [1, 0], ws: [0.75, 0.25], dx: 0, dy: -0.05, rx: 0.42, ry: 0.42, rot: 0, n: 220 }, // neck
  { js: [1, 3], ws: [0.55, 0.45], dx: 0, dy: 0.12, rx: 0.78, ry: 0.32, rot: -0.38, n: 300, mirror: true }, // traps
  { js: [9], ws: [1], dx: -0.05, dy: 0, rx: 1.1, ry: 0.64, rot: 0.14, n: 680, mirror: true }, // pec
  { js: [3, 12], ws: [0.5, 0.5], dx: 0.42, dy: 0, rx: 0.48, ry: 1.25, rot: 0.12, n: 460, mirror: true }, // lat flare
  { js: [10, 12], ws: [0.5, 0.5], dx: 0.35, dy: -0.35, rx: 0.36, ry: 0.85, rot: 0.08, n: 300, mirror: true }, // oblique
  { js: [10], ws: [1], dx: 0.36, dy: 1.0, rx: 0.3, ry: 0.27, rot: 0, n: 130, mirror: true }, // abs row 1
  { js: [10], ws: [1], dx: 0.36, dy: 0.36, rx: 0.31, ry: 0.28, rot: 0, n: 130, mirror: true }, // abs row 2
  { js: [10], ws: [1], dx: 0.35, dy: -0.28, rx: 0.3, ry: 0.28, rot: 0, n: 130, mirror: true }, // abs row 3
  { js: [10], ws: [1], dx: 0.32, dy: -0.95, rx: 0.27, ry: 0.3, rot: 0, n: 110, mirror: true }, // abs row 4
  { js: [13, 14], ws: [0.5, 0.5], dx: 0, dy: 0.25, rx: 0.95, ry: 0.55, rot: 0, n: 300 }, // lower abs / V
  { js: [14], ws: [1], dx: 0.15, dy: 0.05, rx: 0.62, ry: 0.55, rot: 0, n: 260, mirror: true }, // hip
]

const MIRROR_J: Record<number, number> = { 2: 3, 3: 2, 4: 5, 5: 4, 6: 7, 7: 6, 8: 9, 9: 8, 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 17: 18, 18: 17 }

function dot(size: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, 'rgba(255,255,255,1)')
  gr.addColorStop(0.25, 'rgba(255,255,255,.8)')
  gr.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  void size
  return new THREE.CanvasTexture(c)
}

export class ParticleBody {
  points: THREE.Points
  // limb stars
  private la = new Uint8Array(0)
  private lb = new Uint8Array(0)
  private lf = new Float32Array(0) // per star: t, u*lx, s+ly*v, z, flip  (5 floats)
  // body stars
  private bj = new Uint8Array(0)
  private bw = new Float32Array(0)
  private bo = new Float32Array(0) // ox, oy, oz
  private ph = new Float32Array(0)
  private nLimb = 0
  private nBody = 0

  constructor(density: number) {
    const la: number[] = []
    const lb: number[] = []
    const lf: number[] = []
    const bj: number[] = []
    const bw: number[] = []
    const bo: number[] = []
    const bright: number[] = []
    const light = new THREE.Vector3(-0.55, 0.7, 0.45).normalize()

    // A point in a unit ellipse, bunched toward the rim, with a dome-shaped depth and a light value
    const sample = () => {
      const a = Math.random() * Math.PI * 2
      const rim = Math.random() < 0.38
      const rho = rim ? Math.pow(Math.random(), 0.3) : Math.pow(Math.random(), 0.55)
      const x = Math.cos(a) * rho
      const y = Math.sin(a) * rho
      const z = Math.sqrt(Math.max(0, 1 - rho * rho))
      const lit = Math.max(0, x * light.x + y * light.y + z * light.z)
      return { x, y, z, lit: 0.35 + 0.65 * lit + (rim ? 0.12 : 0) }
    }

    const addLimb = (m: LimbMuscle, flip: number) => {
      const a = flip === 1 ? m.bone[0] : LEFT_OF[m.bone[0]]
      const b = flip === 1 ? m.bone[1] : LEFT_OF[m.bone[1]]
      for (let i = 0; i < m.n * density; i++) {
        const p = sample()
        la.push(a)
        lb.push(b)
        lf.push(m.t, p.y * m.u, m.s + p.x * m.v, p.z * m.v * 0.9, flip)
        bright.push(p.lit)
      }
    }
    for (const m of [...ARM, ...LEG]) {
      addLimb(m, 1)
      addLimb(m, -1)
    }
    const nLimb = la.length

    const addBody = (m: BodyMuscle, side: number) => {
      const js = side === 1 ? m.js : m.js.map((j) => MIRROR_J[j] ?? j)
      const cos = Math.cos(m.rot * side)
      const sin = Math.sin(m.rot * side)
      for (let i = 0; i < m.n * density; i++) {
        const p = sample()
        const ex = p.x * m.rx
        const ey = p.y * m.ry
        for (let k = 0; k < 4; k++) {
          bj.push(js[k] ?? js[0])
          bw.push(m.ws[k] ?? 0)
        }
        bo.push(m.dx * side + ex * cos - ey * sin, m.dy + ex * sin + ey * cos, p.z * Math.min(m.rx, m.ry) * 0.9)
        bright.push(p.lit)
      }
    }
    for (const m of BODY) {
      addBody(m, 1)
      if (m.mirror) addBody(m, -1)
    }

    this.la = Uint8Array.from(la)
    this.lb = Uint8Array.from(lb)
    this.lf = Float32Array.from(lf)
    this.bj = Uint8Array.from(bj)
    this.bw = Float32Array.from(bw)
    this.bo = Float32Array.from(bo)
    this.nLimb = nLimb
    this.nBody = bo.length / 3
    const n = this.nLimb + this.nBody
    this.ph = Float32Array.from({ length: n }, () => Math.random() * Math.PI * 2)

    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const b = Math.min(1.25, bright[i])
      const tint = Math.random()
      const c = tint < 0.7 ? [0.88, 1, 0.96] : tint < 0.92 ? [0.5, 0.95, 0.78] : [1, 1, 1]
      col.set([c[0] * b, c[1] * b, c[2] * b], i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ map: dot(64), size: 0.2, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
  }

  get count() {
    return this.nLimb + this.nBody
  }

  /** Places every star for the current joint positions. */
  update(J: number[][], t: number) {
    const pos = this.points.geometry.attributes.position as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    const breathe = 1 + Math.sin(t * 1.4) * 0.015
    for (let i = 0; i < this.nLimb; i++) {
      const A = J[this.la[i]]
      const B = J[this.lb[i]]
      const f = i * 5
      const dx = B[0] - A[0]
      const dy = B[1] - A[1]
      const len = Math.hypot(dx, dy) || 1
      const ux = dx / len
      const uy = dy / len
      const flip = this.lf[f + 4]
      const px = -uy * flip
      const py = ux * flip
      const along = this.lf[f] * len + this.lf[f + 1] * len
      const side = this.lf[f + 2] * breathe
      const tw = Math.sin(t * 2.2 + this.ph[i]) * 0.018
      arr[i * 3] = A[0] + ux * along + px * side + tw
      arr[i * 3 + 1] = A[1] + uy * along + py * side + Math.cos(t * 1.8 + this.ph[i]) * 0.018
      arr[i * 3 + 2] = this.lf[f + 3]
    }
    for (let i = 0; i < this.nBody; i++) {
      const k = i * 4
      const j0 = J[this.bj[k]]
      const j1 = J[this.bj[k + 1]]
      const j2 = J[this.bj[k + 2]]
      const j3 = J[this.bj[k + 3]]
      const w = this.bw
      const x = j0[0] * w[k] + j1[0] * w[k + 1] + j2[0] * w[k + 2] + j3[0] * w[k + 3]
      const y = j0[1] * w[k] + j1[1] * w[k + 1] + j2[1] * w[k + 2] + j3[1] * w[k + 3]
      const o = i * 3
      const p = this.nLimb + i
      arr[p * 3] = x + this.bo[o] * breathe + Math.sin(t * 2.2 + this.ph[p]) * 0.018
      arr[p * 3 + 1] = y + this.bo[o + 1] * breathe + Math.cos(t * 1.8 + this.ph[p]) * 0.018
      arr[p * 3 + 2] = this.bo[o + 2]
    }
    pos.needsUpdate = true
  }
}
