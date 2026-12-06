import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type BodyKey = 'ship' | 'log' | 'progress' | 'lifts' | 'training' | 'meals' | 'targets'

type PlanetDef = { key: Exclude<BodyKey, 'ship'>; name: string; tint: string; deep: string; kind: 'rock' | 'gas' | 'ice'; r: number; orbit: number; speed: number; ring?: boolean; moons?: number }

export const PLANETS: PlanetDef[] = [
  { key: 'log', name: 'Log', tint: '#c9d2db', deep: '#2a2f36', kind: 'rock', r: 1.05, orbit: 7.5, speed: 0.34 },
  { key: 'progress', name: 'Progress', tint: '#3ddc97', deep: '#0b2a1f', kind: 'ice', r: 1.2, orbit: 10.5, speed: 0.27, moons: 1 },
  { key: 'lifts', name: 'Lifts', tint: '#e3e6ea', deep: '#3a3f46', kind: 'gas', r: 1.45, orbit: 14, speed: 0.2, ring: true },
  { key: 'training', name: 'Training', tint: '#9aa6b4', deep: '#1c2129', kind: 'rock', r: 1.1, orbit: 17.5, speed: 0.15 },
  { key: 'meals', name: 'Meals', tint: '#d9ccb4', deep: '#2b241a', kind: 'gas', r: 1.3, orbit: 21, speed: 0.11, moons: 2 },
  { key: 'targets', name: 'Targets', tint: '#b9c8da', deep: '#1a2230', kind: 'ice', r: 0.95, orbit: 24.5, speed: 0.08 },
]

// ---------- constellation bodybuilder ----------
// Joints: 0 head, 1 neck, 2/3 shoulders, 4/5 elbows, 6/7 wrists, 8/9 pecs, 10 abs, 11/12 waist, 13/14 hips, 15/16 knees, 17/18 ankles
type Pose = number[][]
const sym = (h: number[], n: number[], s: number, e: number[], w: number[], pec: number[], ab: number, wa: number[], hip: number[], k: number[], a: number[]): Pose => [
  h, n, [-s, 6], [s, 6], [-e[0], e[1]], [e[0], e[1]], [-w[0], w[1]], [w[0], w[1]], [-pec[0], pec[1]], [pec[0], pec[1]], [0, ab], [-wa[0], wa[1]], [wa[0], wa[1]], [-hip[0], hip[1]], [hip[0], hip[1]], [-k[0], k[1]], [k[0], k[1]], [-a[0], a[1]], [a[0], a[1]],
]
const POSES: { name: string; p: Pose }[] = [
  { name: 'Front double biceps', p: sym([0, 8.7], [0, 7.2], 3.2, [5.6, 6.6], [4.2, 9.4], [1.5, 5], 3, [1.5, 1.4], [1.9, 0], [2.1, -4.4], [2.3, -9]) },
  { name: 'Front lat spread', p: sym([0, 8.7], [0, 7.2], 3.7, [5.2, 4.6], [2.1, 2.2], [1.6, 5], 3, [1.3, 1.4], [1.9, 0], [2.1, -4.4], [2.3, -9]) },
  { name: 'Vacuum', p: sym([0, 8.6], [0, 7.1], 3.1, [3.2, 10], [0.9, 11.3], [1.5, 5], 2.6, [1.05, 1.5], [1.8, 0], [2, -4.4], [2.2, -9]) },
  { name: 'Most muscular', p: sym([0, 8.2], [0, 6.9], 3.4, [3.8, 3.6], [0.7, 2.9], [1.6, 4.8], 2.8, [1.5, 1.4], [2, 0], [2.4, -4.2], [2.6, -9]) },
  {
    name: 'Side chest',
    p: [[0.3, 8.7], [0.2, 7.2], [-2.4, 6], [2.9, 6.3], [-3.1, 3.7], [1.8, 3.6], [0.4, 3.1], [-0.4, 3.4], [-1.2, 5], [1.6, 5.1], [0.2, 3], [-1.3, 1.5], [1.4, 1.4], [-1.7, 0], [1.8, 0], [-1.4, -4.6], [1.5, -4], [-1.8, -9], [0.6, -8.6]],
  },
]
const BONES = [[0, 1], [1, 2], [1, 3], [2, 4], [4, 6], [3, 5], [5, 7], [2, 8], [3, 9], [8, 10], [9, 10], [2, 11], [3, 12], [11, 13], [12, 14], [13, 15], [15, 17], [14, 16], [16, 18], [11, 12], [8, 9]]

// ---------- helpers ----------
let seed = 1
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d') as CanvasRenderingContext2D]
}

function planetTexture(p: PlanetDef, i: number) {
  seed = i * 977 + 13
  const [cv, g] = canvas(1024, 512)
  g.fillStyle = p.deep
  g.fillRect(0, 0, 1024, 512)
  if (p.kind === 'gas') {
    for (let b = 0; b < 70; b++) {
      const y = rnd() * 512
      const h = 3 + rnd() * 34
      g.globalAlpha = 0.15 + rnd() * 0.55
      g.fillStyle = rnd() > 0.4 ? p.tint : p.deep
      g.beginPath()
      g.moveTo(0, y)
      for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * 0.012 + b) * 6 * rnd())
      g.lineTo(1024, y + h)
      g.lineTo(0, y + h)
      g.fill()
    }
  } else {
    for (let b = 0; b < 2000; b++) {
      g.globalAlpha = 0.05 + rnd() * 0.12
      g.fillStyle = rnd() > 0.5 ? p.tint : '#000'
      g.beginPath()
      g.arc(rnd() * 1024, rnd() * 512, 8 + rnd() * 70, 0, 7)
      g.fill()
    }
    const n = p.kind === 'ice' ? 60 : 140
    for (let k = 0; k < n; k++) {
      const x = rnd() * 1024
      const y = 40 + rnd() * 432
      const r = 2 + rnd() * rnd() * 26
      g.globalAlpha = 0.5
      g.fillStyle = 'rgba(0,0,0,.6)'
      g.beginPath()
      g.arc(x, y, r, 0, 7)
      g.fill()
      g.globalAlpha = 0.35
      g.strokeStyle = p.tint
      g.lineWidth = Math.max(1, r * 0.18)
      g.beginPath()
      g.arc(x - r * 0.12, y - r * 0.12, r, 3.4, 5.6)
      g.stroke()
    }
    if (p.kind === 'ice') {
      g.globalAlpha = 0.6
      g.fillStyle = '#f2f6fa'
      g.fillRect(0, 0, 1024, 30)
      g.fillRect(0, 482, 1024, 30)
    }
  }
  g.globalAlpha = 0.07
  for (let k = 0; k < 6000; k++) {
    g.fillStyle = rnd() > 0.5 ? '#fff' : '#000'
    g.fillRect(rnd() * 1024, rnd() * 512, 2, 2)
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function glowTexture(color: string) {
  const [cv, g] = canvas(256, 256)
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  gr.addColorStop(0, color)
  gr.addColorStop(0.2, color + 'aa')
  gr.addColorStop(0.5, color + '33')
  gr.addColorStop(1, '#00000000')
  g.fillStyle = gr
  g.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(cv)
}

function glowSprite(color: string, size: number, opacity = 1) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity }))
  sp.scale.set(size, size, 1)
  return sp
}

function atmosphere(color: string, r: number, power: number, intensity: number) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(r, 48, 48),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { c: { value: new THREE.Color(color) }, p: { value: power }, k: { value: intensity } },
      vertexShader: 'varying vec3 n;varying vec3 v;void main(){n=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);v=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 c;uniform float p;uniform float k;varying vec3 n;varying vec3 v;void main(){float f=pow(1.-max(dot(n,v),0.),p);gl_FragColor=vec4(c*f*k,f);}',
    }),
  )
}

function starLayer(n: number, rMin: number, rMax: number, size: number, color: number, opacity: number) {
  const g = new THREE.BufferGeometry()
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const r = rMin + Math.random() * (rMax - rMin)
    const t = Math.random() * Math.PI * 2
    const p = Math.acos(2 * Math.random() - 1)
    a.set([r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)], i * 3)
  }
  g.setAttribute('position', new THREE.BufferAttribute(a, 3))
  return new THREE.Points(g, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, fog: false, sizeAttenuation: true }))
}

// ---------- the scene ----------
export type SceneOptions = {
  container: HTMLElement
  labels: HTMLElement
  logoUrl: string
  onSelect: (key: BodyKey | null) => void
  onPose: (name: string) => void
}

export class SpaceScene {
  private opts: SceneOptions
  private renderer: THREE.WebGLRenderer
  private composer: EffectComposer | null = null
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(50, 1, 0.1, 800)
  private clock = new THREE.Clock()
  private raf = 0
  private ro: ResizeObserver
  private phone = false
  private reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  private system = new THREE.Group()
  private planets: { def: PlanetDef; pivot: THREE.Group; mesh: THREE.Mesh; orbit: THREE.Mesh; label: HTMLDivElement; moons: { g: THREE.Group; s: number }[] }[] = []
  private ship = new THREE.Group()
  private shipHits: THREE.Object3D[] = []
  private shipLabel!: HTMLDivElement
  private engineGlows: THREE.Sprite[] = []
  private hullLights: { m: THREE.MeshBasicMaterial; phase: number }[] = []
  private drones: { obj: THREE.Group; target: number; t: number; speed: number }[] = []
  private waves: { w: THREE.Mesh; t: number; r: number }[] = []

  private figure = new THREE.Group()
  private figStars!: THREE.Points
  private figLines!: THREE.LineSegments
  private figHit!: THREE.Mesh
  private figPos: number[][] = POSES[0].p.map((v) => [...v])
  private poseIdx = 0
  private poseFrom: number[][] = POSES[0].p.map((v) => [...v])
  private poseT = 1
  private poseHold = 0
  private figFlash = 0

  private current: BodyKey | null = null
  private hover: BodyKey | 'figure' | null = null
  private home = new THREE.Vector3(0, 13, 36)
  private target = new THREE.Vector3()
  private look = new THREE.Vector3()
  private lookTarget = new THREE.Vector3()
  private mouse = { x: 0, y: 0 }
  private speed = 1
  private offX = 0
  private offY = 0
  private ray = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private sidebar = 0

  constructor(opts: SceneOptions) {
    this.opts = opts
    this.phone = window.innerWidth < 640
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x000000, 0)
    // The canvas always fills its box, whatever the screen's pixel density
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'
    opts.container.appendChild(this.renderer.domElement)

    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.7
    this.scene.fog = new THREE.FogExp2(0x040506, 0.006)
    this.camera.position.set(0, 70, 130)

    this.buildLights()
    this.buildStars()
    this.buildShip()
    this.buildPlanets()
    this.buildDrones()
    ;[this.figStars, this.figLines, this.figHit] = this.buildFigure()
    this.shipLabel = this.makeLabel('THE SHIP · TODAY')

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.5, 0.86))
    this.composer.addPass(new OutputPass())

    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(opts.container)
    this.resize()

    window.addEventListener('pointermove', this.onMove)
    opts.container.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKey)
    this.raf = requestAnimationFrame(this.frame)
  }

  // ----- build -----
  private buildLights() {
    this.scene.add(new THREE.AmbientLight(0x30363d, 1.2))
    const key = new THREE.PointLight(0xffffff, 90, 220, 1.6)
    key.position.set(4, 18, 12)
    this.scene.add(key)
    const rim = new THREE.DirectionalLight(0x8fa8c8, 0.6)
    rim.position.set(-30, 18, -40)
    this.scene.add(rim)
    const fill = new THREE.DirectionalLight(0xffffff, 0.5)
    fill.position.set(20, 30, 30)
    this.scene.add(fill)
  }

  private buildStars() {
    const stars = new THREE.Group()
    stars.add(starLayer(this.phone ? 1600 : 3200, 160, 320, 0.6, 0xffffff, 0.85), starLayer(this.phone ? 300 : 700, 160, 320, 1.1, 0xdfe7ef, 0.9), starLayer(200, 160, 320, 1.6, 0xb8f5da, 0.55))
    stars.name = 'stars'
    this.scene.add(stars)
    ;([
      ['#18664e', 200, [-130, 40, -230]],
      ['#2a3340', 240, [160, -30, -250]],
      ['#9aa6b4', 120, [40, 90, -270]],
      ['#0b2a1f', 260, [-40, -80, -210]],
    ] as const).forEach(([c, s, p]) => {
      const n = glowSprite(c, s, 0.32)
      n.material.fog = false
      n.position.set(p[0], p[1], p[2])
      this.scene.add(n)
    })
  }

  private chrome(color = 0xe8ebef, rough = 0.18) {
    return new THREE.MeshStandardMaterial({ color, metalness: 1, roughness: rough, envMapIntensity: 1.3 })
  }

  private buildShip() {
    const ship = this.ship
    // Hull: a long flattened capsule pointing along +x
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 4.6, 12, 32), this.chrome())
    hull.rotation.z = Math.PI / 2
    hull.scale.set(0.62, 1, 1)
    ship.add(hull)
    // Nose cone
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.66, 2.2, 32), this.chrome(0xf4f6f8, 0.12))
    nose.rotation.z = -Math.PI / 2
    nose.scale.set(1, 1, 1.55)
    nose.position.x = 3.75
    ship.add(nose)
    // Cockpit canopy
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x0b0f0d, metalness: 0.9, roughness: 0.05, emissive: 0x0e3b2a, emissiveIntensity: 0.6 }),
    )
    canopy.scale.set(1.9, 0.75, 0.9)
    canopy.position.set(2.1, 0.5, 0)
    ship.add(canopy)
    // Swept wings
    const wing = new THREE.Shape()
    wing.moveTo(0, 0)
    wing.lineTo(-3.4, 0)
    wing.lineTo(-4.6, 3.6)
    wing.lineTo(-3.7, 3.75)
    wing.lineTo(0.9, 0.2)
    const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 })
    for (const side of [1, -1]) {
      const w = new THREE.Mesh(wingGeo, this.chrome(0xd6dbe1, 0.22))
      w.rotation.x = side === 1 ? -Math.PI / 2 : Math.PI / 2
      w.position.set(0.8, -0.15, side * 0.45)
      ship.add(w)
      // Wingtip light
      const tip = new THREE.MeshBasicMaterial({ color: side === 1 ? 0x3ddc97 : 0xff4d5e, transparent: true })
      const tipM = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), tip)
      tipM.position.set(-3.9, -0.1, side * 4.1)
      ship.add(tipM)
      this.hullLights.push({ m: tip, phase: side === 1 ? 0 : Math.PI })
    }
    // Tail fin
    const fin = new THREE.Shape()
    fin.moveTo(0, 0)
    fin.lineTo(-1.9, 0)
    fin.lineTo(-2.5, 1.7)
    fin.lineTo(-1.9, 1.75)
    fin.lineTo(0.4, 0.15)
    const finM = new THREE.Mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.1, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), this.chrome(0xd6dbe1, 0.22))
    finM.position.set(-1.2, 0.45, -0.05)
    ship.add(finM)
    // Engines with glow
    for (const z of [-0.42, 0.42]) {
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 1.1, 24, 1, true), this.chrome(0xaab2bb, 0.3))
      eng.rotation.z = Math.PI / 2
      eng.position.set(-3.3, -0.05, z)
      ship.add(eng)
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.33, 24), new THREE.MeshBasicMaterial({ color: 0xdffcff }))
      core.rotation.y = -Math.PI / 2
      core.position.set(-3.86, -0.05, z)
      ship.add(core)
      const g1 = glowSprite('#bff7ff', 2.6, 0.95)
      g1.position.set(-4.2, -0.05, z)
      const g2 = glowSprite('#3ddc97', 4.5, 0.4)
      g2.position.set(-4.9, -0.05, z)
      ship.add(g1, g2)
      this.engineGlows.push(g1, g2)
    }
    // Running lights along the hull
    for (let i = 0; i < 7; i++) {
      for (const z of [-0.66, 0.66]) {
        const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true })
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), m)
        l.position.set(-2.4 + i * 0.75, -0.28, z)
        ship.add(l)
        this.hullLights.push({ m, phase: i * 0.6 })
      }
    }
    // CURBS logo on both sides of the hull
    new THREE.TextureLoader().load(this.opts.logoUrl, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      const aspect = tex.image.width / tex.image.height
      const h = 0.52
      const geo = new THREE.PlaneGeometry(h * aspect, h)
      for (const side of [1, -1]) {
        const decal = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }))
        decal.position.set(0.1, 0.08, side * 0.67)
        if (side === -1) decal.rotation.y = Math.PI
        ship.add(decal)
      }
    })
    ship.scale.setScalar(1.35)
    ship.rotation.y = -0.5
    this.shipHits = [hull, nose, canopy]
    this.scene.add(ship)
  }

  private buildPlanets() {
    this.system.rotation.x = 0.3
    this.system.rotation.z = -0.05
    this.scene.add(this.system)
    PLANETS.forEach((def, i) => {
      const orbit = new THREE.Mesh(new THREE.RingGeometry(def.orbit - 0.025, def.orbit + 0.025, 256), new THREE.MeshBasicMaterial({ color: 0xdfe6ee, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }))
      orbit.rotation.x = -Math.PI / 2
      this.system.add(orbit)
      const pivot = new THREE.Group()
      pivot.rotation.y = i * 1.07 + 0.4
      this.system.add(pivot)
      const tex = planetTexture(def, i)
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(def.r, 64, 64),
        new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: def.kind === 'gas' ? 0.01 : 0.05, roughness: def.kind === 'ice' ? 0.35 : 0.75, metalness: def.kind === 'ice' ? 0.35 : 0.15, emissive: new THREE.Color(def.tint), emissiveIntensity: 0.04, envMapIntensity: 0.6 }),
      )
      mesh.position.x = def.orbit
      mesh.rotation.z = 0.25
      mesh.userData.key = def.key
      pivot.add(mesh)
      mesh.add(atmosphere(def.tint, def.r * 1.12, def.kind === 'gas' ? 2.6 : 3.2, def.key === 'progress' ? 1.6 : 1.0))
      if (def.ring) {
        const rg = new THREE.RingGeometry(def.r * 1.4, def.r * 2.4, 160)
        const uv = rg.attributes.uv
        const ps = rg.attributes.position
        const v = new THREE.Vector3()
        for (let k = 0; k < ps.count; k++) {
          v.fromBufferAttribute(ps, k)
          uv.setXY(k, (v.length() - def.r * 1.4) / def.r, 0.5)
        }
        const [cv, g] = canvas(256, 8)
        seed = 99
        for (let x = 0; x < 256; x++) {
          g.globalAlpha = 0.2 + rnd() * 0.7
          g.fillStyle = rnd() > 0.3 ? '#e9edf1' : '#6b7078'
          g.fillRect(x, 0, 1, 8)
        }
        const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }))
        ring.rotation.x = 1.25
        mesh.add(ring)
      }
      const moons: { g: THREE.Group; s: number }[] = []
      for (let k = 0; k < (def.moons ?? 0); k++) {
        const mp = new THREE.Group()
        mp.rotation.x = 0.3 * k
        const mo = new THREE.Mesh(new THREE.SphereGeometry(0.22 + 0.1 * k, 24, 24), this.chrome(0xc9ccd1, 0.35))
        mo.position.x = def.r * 1.9 + k * 0.9
        mp.add(mo)
        mesh.add(mp)
        moons.push({ g: mp, s: 1.3 - k * 0.5 })
      }
      this.planets.push({ def, pivot, mesh, orbit, label: this.makeLabel(def.name.toUpperCase()), moons })
    })
  }

  private buildDrones() {
    const body = new THREE.ConeGeometry(0.12, 0.42, 10)
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group()
      const d = new THREE.Mesh(body, this.chrome(0xf0f2f4, 0.15))
      d.rotation.z = -Math.PI / 2
      g.add(d)
      const trail = glowSprite('#bff7ff', 0.8, 0.9)
      trail.position.x = -0.3
      g.add(trail)
      this.scene.add(g)
      this.drones.push({ obj: g, target: i, t: Math.random(), speed: 0.08 + Math.random() * 0.05 })
    }
  }

  private buildFigure(): [THREE.Points, THREE.LineSegments, THREE.Mesh] {
    const fig = this.figure
    fig.position.set(this.phone ? 0 : 34, this.phone ? 10 : -8, this.phone ? -75 : -70)
    fig.scale.setScalar(this.phone ? 1.9 : 2.1)
    const n = this.figPos.length
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ map: glowTexture('#ffffff'), color: 0xeafff6, size: 2.2, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    const lg = new THREE.BufferGeometry()
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BONES.length * 6), 3))
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9ff0cf, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(14, 24), new THREE.MeshBasicMaterial({ visible: false }))
    hit.position.y = 1
    fig.add(stars, lines, hit)
    const halo = glowSprite('#18664e', 34, 0.35)
    halo.material.fog = false
    halo.position.y = 1
    fig.add(halo)
    this.scene.add(fig)
    return [stars, lines, hit]
  }

  private makeLabel(text: string) {
    const d = document.createElement('div')
    d.className = 'space-label'
    d.textContent = text
    this.opts.labels.appendChild(d)
    return d
  }

  // ----- interaction -----
  select(key: BodyKey | null) {
    if (key === this.current) return
    this.current = key
    if (key && key !== 'ship') {
      const p = this.planets.find((x) => x.def.key === key)
      if (p) this.shock(p.mesh, p.def.tint, p.def.r)
    }
    if (key === 'ship') this.shock(this.shipHits[0], '#bff7ff', 2.4)
  }

  nextPose() {
    this.poseFrom = this.figPos.map((v) => [...v])
    this.poseIdx = (this.poseIdx + 1) % POSES.length
    this.poseT = 0
    this.poseHold = 0
    this.opts.onPose(POSES[this.poseIdx].name)
  }

  private shock(obj: THREE.Object3D, color: string, r: number) {
    const w = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }))
    obj.getWorldPosition(w.position)
    this.scene.add(w)
    this.waves.push({ w, t: 0, r })
  }

  private pick(x: number, y: number): BodyKey | 'figure' | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
    const hit = this.ray.intersectObjects([...this.planets.map((p) => p.mesh), ...this.shipHits, this.figHit], false)[0]
    if (!hit) return null
    if (hit.object === this.figHit) return 'figure'
    if (this.shipHits.includes(hit.object)) return 'ship'
    return (hit.object.userData.key as BodyKey) ?? null
  }

  private onMove = (e: PointerEvent) => {
    this.mouse.x = e.clientX / window.innerWidth - 0.5
    this.mouse.y = e.clientY / window.innerHeight - 0.5
    if (e.pointerType === 'mouse' && e.target === this.renderer.domElement) {
      this.hover = this.pick(e.clientX, e.clientY)
      this.renderer.domElement.style.cursor = this.hover ? 'pointer' : 'default'
    } else if (e.pointerType === 'mouse') this.hover = null
  }

  private onClick = (e: MouseEvent) => {
    const h = this.pick(e.clientX, e.clientY)
    if (h === 'figure') {
      this.nextPose()
      this.figFlash = 1
      return
    }
    if (h) this.opts.onSelect(h)
    else if (this.current) this.opts.onSelect(null)
  }

  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select')) return
    if (e.key === 'Escape') this.opts.onSelect(null)
    else if (/^[1-6]$/.test(e.key)) this.opts.onSelect(PLANETS[Number(e.key) - 1].key)
    else if (e.key === '0') this.opts.onSelect('ship')
  }

  private resize() {
    const el = this.opts.container
    const w = el.clientWidth
    const h = el.clientHeight
    this.phone = w < 640
    this.sidebar = window.innerWidth >= 1024 ? 256 : 0
    this.renderer.setSize(w, h, false)
    this.composer?.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.composer?.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.fov = this.phone ? 64 : 50
    this.camera.updateProjectionMatrix()
  }

  // ----- loop -----
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()
  private wp = new THREE.Vector3()
  private one = new THREE.Vector3()

  private frame = () => {
    const dt = Math.min(this.clock.getDelta(), 0.05)
    const t = this.clock.elapsedTime
    const ease = (n: number) => 1 - Math.exp(-dt * n)
    const W = this.opts.container.clientWidth
    const H = this.opts.container.clientHeight
    this.speed += ((this.current && this.current !== 'ship' ? 0.06 : 1) - this.speed) * ease(3)

    // planets
    if (!this.reduce) {
      for (const p of this.planets) {
        p.pivot.rotation.y += p.def.speed * 0.12 * dt * this.speed
        p.mesh.rotation.y += 0.22 * dt
        p.moons.forEach((m) => (m.g.rotation.y += m.s * dt))
      }
    }
    // ship: hover, slow turn, engines, lights
    this.ship.position.y = Math.sin(t * 0.9) * 0.35
    this.ship.rotation.y = -0.5 + Math.sin(t * 0.15) * 0.5
    this.ship.rotation.x = Math.sin(t * 0.7) * 0.05
    this.engineGlows.forEach((g, i) => {
      const base = i % 2 === 0 ? 2.6 : 4.5
      const s = base * (1 + Math.sin(t * 14 + i) * 0.08 + Math.sin(t * 3.1) * 0.06)
      g.scale.set(s, s, 1)
    })
    this.hullLights.forEach((l) => (l.m.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(t * 3 + l.phase))))

    // drones fly ship -> planet -> ship
    const shipPos = this.ship.getWorldPosition(this.tmp2).clone()
    for (const d of this.drones) {
      d.t += dt * d.speed
      if (d.t >= 1) {
        d.t = 0
        d.target = Math.floor(Math.random() * this.planets.length)
      }
      this.planets[d.target].mesh.getWorldPosition(this.wp)
      const out = d.t < 0.5
      const k = out ? d.t * 2 : (1 - d.t) * 2
      const s = k * k * (3 - 2 * k)
      const prev = d.obj.position.clone()
      d.obj.position.lerpVectors(shipPos, this.wp, s)
      d.obj.position.y += Math.sin(s * Math.PI) * 2.2
      if (prev.distanceToSquared(d.obj.position) > 1e-6) d.obj.lookAt(this.tmp.copy(d.obj.position).add(d.obj.position.clone().sub(prev)))
      d.obj.rotateY(-Math.PI / 2)
    }

    // shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]
      w.t += dt * 1.4
      const s = w.r * (1.2 + w.t * 3.2)
      w.w.scale.set(s, s, s)
      w.w.lookAt(this.camera.position)
      ;(w.w.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - w.t)
      if (w.t > 1) {
        this.scene.remove(w.w)
        this.waves.splice(i, 1)
      }
    }

    // constellation: morph toward current pose, hold, then move on
    if (this.poseT < 1) {
      this.poseT = Math.min(1, this.poseT + dt / 1.3)
      const k = this.poseT * this.poseT * (3 - 2 * this.poseT)
      const to = POSES[this.poseIdx].p
      for (let i = 0; i < this.figPos.length; i++) {
        this.figPos[i][0] = this.poseFrom[i][0] + (to[i][0] - this.poseFrom[i][0]) * k
        this.figPos[i][1] = this.poseFrom[i][1] + (to[i][1] - this.poseFrom[i][1]) * k
      }
      if (this.poseT >= 1) this.figFlash = 1
    } else if (!this.reduce) {
      this.poseHold += dt
      if (this.poseHold > 4.2) this.nextPose()
    }
    const sp = this.figStars.geometry.attributes.position as THREE.BufferAttribute
    this.figPos.forEach((p, i) => sp.setXYZ(i, p[0], p[1] + Math.sin(t * 2 + i) * 0.04, 0))
    sp.needsUpdate = true
    const lp = this.figLines.geometry.attributes.position as THREE.BufferAttribute
    BONES.forEach(([a, b], i) => {
      lp.setXYZ(i * 2, this.figPos[a][0], this.figPos[a][1], 0)
      lp.setXYZ(i * 2 + 1, this.figPos[b][0], this.figPos[b][1], 0)
    })
    lp.needsUpdate = true
    this.figFlash = Math.max(0, this.figFlash - dt * 1.6)
    const hoverFig = this.hover === 'figure' ? 0.15 : 0
    ;(this.figLines.material as THREE.LineBasicMaterial).opacity = 0.28 + hoverFig + this.figFlash * 0.6
    ;(this.figStars.material as THREE.PointsMaterial).size = 2.2 + this.figFlash * 1.6 + hoverFig * 3
    this.figure.lookAt(this.camera.position)

    // orbits highlight
    this.planets.forEach((p) => {
      const m = p.orbit.material as THREE.MeshBasicMaterial
      m.opacity += ((p.def.key === this.current ? 0.5 : this.hover === p.def.key ? 0.3 : 0.12) - m.opacity) * ease(6)
    })

    // camera
    const panelOpen = this.current !== null
    if (!this.current || this.current === 'ship') {
      this.target.copy(this.home)
      if (this.phone) this.target.set(0, 44, 78)
      if (this.current === 'ship') this.target.set(4, 4.5, 11)
      this.target.x += this.mouse.x * 6
      this.target.y -= this.mouse.y * 4
      this.lookTarget.set(0, 0, 0)
    } else {
      const p = this.planets.find((x) => x.def.key === this.current)!
      p.mesh.getWorldPosition(this.wp)
      const dir = this.tmp.copy(this.wp).setY(0).normalize()
      const d = (p.def.r * 6 + 3.5) * (this.phone ? 1.5 : 1)
      this.target.copy(this.wp).addScaledVector(dir, d * 0.3).add(new THREE.Vector3(-dir.z * d * 0.85, d * 0.42 + this.mouse.x * 1.2 - this.mouse.y, dir.x * d * 0.85))
      this.lookTarget.copy(this.wp)
    }
    const wantX = (panelOpen && !this.phone ? Math.min(220, W * 0.16) : 0) - this.sidebar / 2
    const wantY = this.phone ? (panelOpen ? H * 0.2 : -H * 0.1) : 0
    this.offX += (wantX - this.offX) * ease(3)
    this.offY += (wantY - this.offY) * ease(3)
    if (Math.abs(this.offX) > 0.5 || Math.abs(this.offY) > 0.5) this.camera.setViewOffset(W, H, this.offX, this.offY, W, H)
    else this.camera.clearViewOffset()
    this.camera.position.lerp(this.target, this.reduce ? 1 : ease(2.4))
    this.look.lerp(this.lookTarget, this.reduce ? 1 : ease(3.4))
    this.camera.lookAt(this.look)

    // labels
    const project = (pos: THREE.Vector3) => {
      this.tmp.copy(pos).project(this.camera)
      return { vis: this.tmp.z < 1, x: (this.tmp.x * 0.5 + 0.5) * W, y: (-this.tmp.y * 0.5 + 0.5) * H }
    }
    for (const p of this.planets) {
      p.mesh.getWorldPosition(this.wp)
      const s = this.hover === p.def.key || this.current === p.def.key ? 1.12 : 1
      p.mesh.scale.lerp(this.one.set(s, s, s), ease(9))
      const { vis, x, y } = project(this.wp)
      const pr = (p.def.r / (this.wp.distanceTo(this.camera.position) * Math.tan((this.camera.fov * Math.PI) / 360))) * H * 0.5
      const show = vis && (!panelOpen || this.current === 'ship' || this.hover === p.def.key)
      p.label.style.opacity = show ? '1' : '0'
      p.label.classList.toggle('hot', this.hover === p.def.key)
      p.label.style.transform = `translate(${x}px, ${y + pr + 10}px) translateX(-50%)`
    }
    const sl = project(shipPos)
    this.shipLabel.style.opacity = !panelOpen && sl.vis ? '1' : '0'
    this.shipLabel.classList.toggle('hot', this.hover === 'ship')
    this.shipLabel.style.transform = `translate(${sl.x}px, ${sl.y + 52}px) translateX(-50%)`

    const stars = this.scene.getObjectByName('stars')
    if (stars) stars.rotation.y += 0.003 * dt

    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.frame)
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    window.removeEventListener('pointermove', this.onMove)
    this.opts.container.removeEventListener('click', this.onClick)
    window.removeEventListener('keydown', this.onKey)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
    this.composer?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.opts.labels.innerHTML = ''
  }
}
