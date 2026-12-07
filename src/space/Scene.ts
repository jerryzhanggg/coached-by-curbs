import { space } from '../lib/sound'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type BodyKey = 'ship' | 'log' | 'progress' | 'lifts' | 'training' | 'meals' | 'targets'

/** How a planet reflects your progress: bigger, brighter, and flaring after a big moment. */
export type Boost = { scale?: number; glow?: number; flare?: boolean }

type PlanetDef = { key: Exclude<BodyKey, 'ship'>; name: string; tint: string; deep: string; kind: 'rock' | 'gas' | 'ice'; r: number; orbit: number; speed: number; ring?: boolean; moons?: number }

export const PLANETS: PlanetDef[] = [
  { key: 'log', name: 'Log', tint: '#c9d2db', deep: '#2a2f36', kind: 'rock', r: 1.05, orbit: 7.5, speed: 0.34 },
  { key: 'progress', name: 'Progress', tint: '#9ff5d0', deep: '#1d4a3e', kind: 'ice', r: 1.2, orbit: 10.5, speed: 0.27, moons: 1 },
  { key: 'lifts', name: 'Lifts', tint: '#e3e6ea', deep: '#3a3f46', kind: 'gas', r: 1.45, orbit: 14, speed: 0.2, ring: true },
  { key: 'training', name: 'Training', tint: '#9aa6b4', deep: '#1c2129', kind: 'rock', r: 1.1, orbit: 17.5, speed: 0.15 },
  { key: 'meals', name: 'Meals', tint: '#d9ccb4', deep: '#2b241a', kind: 'gas', r: 1.3, orbit: 21, speed: 0.11, moons: 2 },
  { key: 'targets', name: 'Targets', tint: '#b9c8da', deep: '#1a2230', kind: 'ice', r: 0.95, orbit: 24.5, speed: 0.08 },
]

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
  private planets: { def: PlanetDef; pivot: THREE.Group; mesh: THREE.Mesh; orbit: THREE.Mesh; label: HTMLDivElement; moons: { g: THREE.Group; s: number }[]; halo: THREE.Sprite; boost: Required<Boost>; cur: { scale: number; glow: number } }[] = []
  private myStars: { pts: THREE.Points; fresh: THREE.Sprite[] } | null = null
  private consistency = 0.5
  private diskK = 0.8
  private ship = new THREE.Group()
  private shipHits: THREE.Object3D[] = []
  private shipLabel!: HTMLDivElement
  private engineGlows: THREE.Sprite[] = []
  private bhDisks: THREE.ShaderMaterial[] = []
  private infall!: { pts: THREE.Points; r: Float32Array; a: Float32Array; y: Float32Array }
  private waves: { w: THREE.Mesh; t: number; r: number }[] = []

  private current: BodyKey | null = null
  private hover: BodyKey | null = null
  private home = new THREE.Vector3(0, 13, 36)
  private fit = 1
  private zoom = 1
  private fitY = 0
  private yaw = 0
  private pitch = 0
  private drag: { id: number; x: number; y: number; moved: boolean } | null = null
  private justDragged = 0
  private pulse = 0
  private onBeat = (e: Event) => {
    const { delay, soft } = (e as CustomEvent<{ delay: number; soft?: boolean }>).detail
    setTimeout(() => (this.pulse = Math.max(this.pulse, soft ? 0.45 : 1)), delay * 1000)
  }
  private pinch: Map<number, { x: number; y: number }> = new Map()
  private pinchD = 0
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
    this.shipLabel = this.makeLabel('TODAY')

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.5, 0.86))
    this.composer.addPass(new OutputPass())

    try { const z = Number(localStorage.getItem('curbs-zoom')); if (z) this.zoom = Math.min(2.6, Math.max(0.45, z)) } catch { /* ignore */ }
    opts.container.style.touchAction = 'none'
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(opts.container)
    this.resize()

    window.addEventListener('pointermove', this.onMove)
    opts.container.addEventListener('click', this.onClick)
    window.addEventListener('keydown', this.onKey)
    window.addEventListener('curbs:beat', this.onBeat)
    opts.container.addEventListener('wheel', this.onWheel, { passive: false })
    opts.container.addEventListener('pointerdown', this.onPDown)
    window.addEventListener('pointerup', this.onPUp)
    window.addEventListener('pointercancel', this.onPUp)
    opts.container.addEventListener('pointermove', this.onPMove)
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
      ['#1d5a4a', 200, [-130, 40, -230]],
      ['#2a2f36', 240, [160, -30, -250]],
      ['#9aa1ab', 110, [40, 90, -270]],
      ['#0e2a21', 260, [-40, -80, -210]],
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

  /** The center: a black hole with a swirling accretion disk, a lensed halo and matter spiraling in. */
  private buildShip() {
    const bh = this.ship
    const diskShader = (lensed: boolean) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { t: { value: 0 }, lensed: { value: lensed ? 1 : 0 }, k: { value: 1 } },
        vertexShader: 'varying vec2 vUv;varying vec3 vPos;void main(){vUv=uv;vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `
          uniform float t; uniform float lensed; uniform float k; varying vec3 vPos;
          float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
          float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
            return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
          void main(){
            float r=length(vPos.xy); float a=atan(vPos.y,vPos.x);
            float inner=2.35, outer=6.2;
            float x=(r-inner)/(outer-inner);
            if(x<0.||x>1.) discard;
            float swirl=a*3.+t*(1.8/(0.25+x))+r*1.6;
            float n=noise(vec2(swirl,r*3.))*.6+noise(vec2(swirl*2.1,r*7.))*.4;
            float bands=.55+.45*sin(r*9.-t*2.+n*4.);
            vec3 hot=vec3(1.,.99,.97), mint=vec3(.62,.96,.82), deep=vec3(.25,.85,.63);
            vec3 col=mix(hot,mint,smoothstep(0.,.45,x)); col=mix(col,deep,smoothstep(.45,1.,x));
            float fade=pow(1.-x,1.15)*smoothstep(0.,.04,x);
            float alpha=clamp(fade*(.4+.7*n)*bands*(lensed>.5?.7:1.)*1.15*k,0.,1.);
            gl_FragColor=vec4(col*alpha*1.05,alpha);
          }`,
      })
    // Accretion disk in the orbital plane
    const diskGeo = new THREE.RingGeometry(2.35, 6.2, 192, 8)
    const disk = new THREE.Mesh(diskGeo, diskShader(false))
    disk.rotation.x = -Math.PI / 2 + 0.3
    bh.add(disk)
    // The same disk seen bent over the top and under the bottom (gravitational lensing look)
    const halo = new THREE.Mesh(new THREE.RingGeometry(2.35, 5, 192, 6), diskShader(true))
    halo.name = 'lensed'
    bh.add(halo)
    this.bhDisks = [disk.material as THREE.ShaderMaterial, halo.material as THREE.ShaderMaterial]
    // Event horizon
    const core = new THREE.Mesh(new THREE.SphereGeometry(2.05, 64, 64), new THREE.MeshBasicMaterial({ color: 0x000000 }))
    bh.add(core)
    // Photon ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.08, 2.2, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }))
    ring.name = 'photon'
    bh.add(ring)
    const glow = glowSprite('#9ff0cf', 16, 0.18)
    bh.add(glow)
    this.engineGlows.push(glow)
    // Matter spiraling in
    const n = this.phone ? 1400 : 3000
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    this.infall = { pts: new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture('#ffffff'), size: 0.16, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), r: new Float32Array(n), a: new Float32Array(n), y: new Float32Array(n) }
    for (let i = 0; i < n; i++) {
      this.infall.r[i] = 2.3 + Math.random() * 6.5
      this.infall.a[i] = Math.random() * Math.PI * 2
      this.infall.y[i] = (Math.random() - 0.5) * 0.25
    }
    this.infall.pts.rotation.x = 0.3
    bh.add(this.infall.pts)
    // Invisible target so the whole thing is easy to tap
    const hit = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 16), new THREE.MeshBasicMaterial({ visible: false }))
    bh.add(hit)
    this.shipHits = [hit]
    bh.scale.setScalar(1.15)
    this.scene.add(bh)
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
      const halo = glowSprite(def.tint, def.r * 7, 1)
      ;(halo.material as THREE.SpriteMaterial).opacity = 0
      mesh.add(halo)
      this.planets.push({ def, pivot, mesh, orbit, label: this.makeLabel(def.name.toUpperCase()), moons, halo, boost: { scale: 1, glow: 0, flare: false }, cur: { scale: 1, glow: 0 } })
    })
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
    if (key === 'ship') this.shock(this.shipHits[0], '#9ff0cf', 3.2)
  }

  private shock(obj: THREE.Object3D, color: string, r: number) {
    const w = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }))
    obj.getWorldPosition(w.position)
    this.scene.add(w)
    this.waves.push({ w, t: 0, r })
  }

  private pick(x: number, y: number): BodyKey | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1)
    this.ray.setFromCamera(this.ndc, this.camera)
    const hit = this.ray.intersectObjects([...this.planets.map((p) => p.mesh), ...this.shipHits], false)[0]
    if (!hit) return null
    if (this.shipHits.includes(hit.object)) return 'ship'
    return (hit.object.userData.key as BodyKey) ?? null
  }

  private onMove = (e: PointerEvent) => {
    this.mouse.x = e.clientX / window.innerWidth - 0.5
    this.mouse.y = e.clientY / window.innerHeight - 0.5
    if (e.pointerType === 'mouse' && e.target === this.renderer.domElement) {
      const h = this.pick(e.clientX, e.clientY)
      if (h && h !== this.hover && !this.drag?.moved) space.planetHover()
      this.hover = h
      this.renderer.domElement.style.cursor = this.hover ? 'pointer' : 'default'
    } else if (e.pointerType === 'mouse') this.hover = null
  }

  private onClick = (e: MouseEvent) => {
    if (performance.now() - this.justDragged < 300) return
    const h = this.pick(e.clientX, e.clientY)
    if (h) this.opts.onSelect(h)
    else if (this.current) this.opts.onSelect(null)
  }

  private onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, textarea, select')) return
    if (e.key === 'Escape') this.opts.onSelect(null)
    else if (/^[1-6]$/.test(e.key)) this.opts.onSelect(PLANETS[Number(e.key) - 1].key)
    else if (e.key === '0') this.opts.onSelect('ship')
    else if (e.key === 'r' || e.key === 'R') this.resetView()
    else if (e.key === 'ArrowLeft') this.yaw -= 0.25
    else if (e.key === 'ArrowRight') this.yaw += 0.25
    else if (e.key === '-' || e.key === '_') this.zoomBy(1.15)
    else if (e.key === '=' || e.key === '+') this.zoomBy(1 / 1.15)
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
    this.fitCamera(w, h)
  }

  // Pull the camera back until the outermost orbit (with its planet + label) projects
  // inside the visible area, checking width AND height on this exact screen.
  private fitCamera(w: number, h: number) {
    const side = this.sidebar
    const usable = Math.max(0.3, (w - side) / w)
    const xLim = 0.9 * usable
    const yTop = 1 - (this.phone ? 120 : 130) / (h / 2) // hint chip / header
    const yBot = -1 + (this.phone ? 110 : 110) / (h / 2) // quick-jump chips / tab bar
    const cam = this.camera.clone()
    const R = 24.5 + 2.2
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * R, -1.6, Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * R, 1.6, Math.sin(a) * R))
    }
    const v = new THREE.Vector3()
    let s = 1
    for (; s < 6; s += 0.04) {
      cam.position.copy(this.home).multiplyScalar(s)
      cam.lookAt(0, 0, 0)
      cam.updateMatrixWorld()
      let ok = true
      let top = -9, bot = 9
      for (const p of pts) {
        v.copy(p).project(cam)
        if (Math.abs(v.x) > xLim) { ok = false; break }
        top = Math.max(top, v.y); bot = Math.min(bot, v.y)
      }
      // vertical: the band can be shifted to center it, so compare its span to the room we have
      if (ok && top - bot <= yTop - yBot) { this.fitY = (((yTop + yBot) / 2 - (top + bot) / 2) * h) / 2; break }
    }
    this.fit = s
  }

  private onWheel = (e: WheelEvent) => {
    if (this.current) return
    e.preventDefault()
    const k = e.ctrlKey ? 0.012 : 0.0016 // trackpad pinch arrives as ctrl+wheel
    this.setZoom(this.zoom * Math.exp(e.deltaY * k))
  }
  private onPDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!this.drag) this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
    if (e.pointerType !== 'touch') return
    this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pinch.size === 2) {
      this.pinchD = this.pinchDist()
      this.drag = null
    }
  }
  private onPMove = (e: PointerEvent) => {
    // one finger / mouse drag spins and tilts the system (only in the overview)
    if (this.drag && this.drag.id === e.pointerId && !this.current) {
      const dx = e.clientX - this.drag.x
      const dy = e.clientY - this.drag.y
      if (!this.drag.moved && Math.hypot(dx, dy) > 6) this.drag.moved = true
      if (this.drag.moved) {
        this.yaw -= dx * 0.006
        this.pitch = Math.min(0.9, Math.max(-0.28, this.pitch + dy * 0.004))
        this.drag.x = e.clientX
        this.drag.y = e.clientY
        this.opts.container.style.cursor = 'grabbing'
      }
    }
    if (!this.pinch.has(e.pointerId)) return
    this.pinch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (this.pinch.size === 2 && this.pinchD > 0 && !this.current) {
      const d = this.pinchDist()
      this.setZoom(this.zoom * (this.pinchD / d))
      this.pinchD = d
    }
  }
  private onPUp = (e: PointerEvent) => {
    if (this.drag && this.drag.id === e.pointerId) {
      if (this.drag.moved) this.justDragged = performance.now()
      this.drag = null
      this.opts.container.style.cursor = ''
    }
    this.pinch.delete(e.pointerId)
    if (this.pinch.size < 2) this.pinchD = 0
  }
  private pinchDist() {
    const [a, b] = [...this.pinch.values()]
    return Math.hypot(a.x - b.x, a.y - b.y) || 1
  }
  setZoom(z: number) {
    this.zoom = Math.min(2.6, Math.max(0.45, z))
    try { localStorage.setItem('curbs-zoom', String(this.zoom)) } catch { /* ignore */ }
  }
  zoomBy(f: number) { this.setZoom(this.zoom * f) }
  resetView() {
    this.yaw = 0
    this.pitch = 0
    this.setZoom(1)
  }

  // ----- loop -----
  private tmp = new THREE.Vector3()
  private tmp2 = new THREE.Vector3()
  private wp = new THREE.Vector3()
  private one = new THREE.Vector3()

  /** A star for every workout you've logged, spread along two spiral arms around the system. */
  setWorkoutStars(dates: string[]) {
    if (this.myStars) {
      this.scene.remove(this.myStars.pts)
      this.myStars.fresh.forEach((f) => this.scene.remove(f))
      this.myStars.pts.geometry.dispose()
    }
    const sorted = [...new Set(dates)].sort()
    const n = sorted.length
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const today = new Date()
    const fresh: THREE.Sprite[] = []
    sorted.forEach((d, i) => {
      // deterministic spot per date: older workouts sit further out along the arms
      let h = 0
      for (const ch of d) h = (h * 31 + ch.charCodeAt(0)) >>> 0
      const rand = (k: number) => ((Math.sin(h * 0.001 + k * 12.9898) * 43758.5453) % 1 + 1) % 1
      const arm = i % 2
      const u = i / Math.max(1, n - 1)
      const rr = 27.5 + (1 - u) * 16 + rand(1) * 2.5
      const ang = arm * Math.PI + rr * 0.32 + rand(2) * 0.35
      pos.set([Math.cos(ang) * rr, (rand(3) - 0.5) * 1.6, Math.sin(ang) * rr], i * 3)
      const age = (today.getTime() - new Date(`${d}T12:00:00`).getTime()) / 864e5
      const mint = age < 7
      col.set(mint ? [0.7, 1, 0.88] : [0.95, 0.96, 1], i * 3)
      if (age < 1.5) {
        const f = glowSprite('#9ff5d0', 2.4, 0.9)
        f.position.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
        this.system.add(f)
        fresh.push(f)
      }
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture('#ffffff'), size: 2.2, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    pts.name = 'myStars'
    this.system.add(pts)
    this.myStars = { pts, fresh }
  }

  /** Planets grow, glow and flare with your progress. */
  setBoosts(b: Partial<Record<Exclude<BodyKey, 'ship'>, Boost>>) {
    for (const p of this.planets) {
      const v = b[p.def.key] ?? {}
      p.boost = { scale: Math.min(1.45, Math.max(0.8, v.scale ?? 1)), glow: Math.min(1, Math.max(0, v.glow ?? 0)), flare: !!v.flare }
    }
  }

  /** 0–1: how consistent this week has been. Feeds the black hole's accretion disk. */
  setConsistency(c: number) {
    this.consistency = Math.min(1, Math.max(0, c))
  }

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
    // black hole: disk swirl, lensed halo faces the camera, matter spirals in
    // the disk thickens and brightens with a consistent week
    this.diskK += (0.45 + this.consistency * 0.95 - this.diskK) * ease(1.5)
    this.bhDisks.forEach((m) => {
      m.uniforms.t.value = t
      m.uniforms.k.value = this.diskK
    })
    for (const p of this.planets) {
      p.cur.scale += (p.boost.scale - p.cur.scale) * ease(2)
      const flare = p.boost.flare ? 0.55 + 0.45 * Math.sin(t * 3.2) : 0
      p.cur.glow += (Math.max(p.boost.glow * 0.55, flare) - p.cur.glow) * ease(4)
      p.mesh.scale.setScalar(p.cur.scale)
      ;(p.halo.material as THREE.SpriteMaterial).opacity = p.cur.glow
      const hs = p.def.r * 7 * (1 + (p.boost.flare ? 0.25 * Math.sin(t * 3.2) : 0))
      p.halo.scale.set(hs, hs, 1)
    }
    if (this.myStars) {
      ;(this.myStars.pts.material as THREE.PointsMaterial).size = 2.2 + Math.sin(t * 1.7) * 0.2
      this.myStars.fresh.forEach((f, i) => {
        const s = 2 + 1.4 * (0.5 + 0.5 * Math.sin(t * 2.4 + i))
        f.scale.set(s, s, 1)
      })
    }
    const lensed = this.ship.getObjectByName('lensed')
    const photon = this.ship.getObjectByName('photon')
    lensed?.lookAt(this.camera.position)
    photon?.lookAt(this.camera.position)
    this.pulse *= Math.exp(-dt * 2.5)
    this.ship.scale.setScalar(1.15 * (1 + this.pulse * 0.045))
    this.engineGlows.forEach((g) => {
      const s = 16 * (1 + Math.sin(t * 1.3) * 0.06 + this.pulse * 0.22)
      g.scale.set(s, s, 1)
    })
    {
      const pos = this.infall.pts.geometry.attributes.position as THREE.BufferAttribute
      const col = this.infall.pts.geometry.attributes.color as THREE.BufferAttribute
      for (let i = 0; i < this.infall.r.length; i++) {
        let r = this.infall.r[i]
        r -= dt * (0.35 + 1.6 / (r * r)) * (this.reduce ? 0 : 1)
        if (r < 2.15) r = 8.5 + Math.random() * 0.6
        this.infall.r[i] = r
        this.infall.a[i] += dt * (2.6 / Math.pow(r, 1.5)) * (this.reduce ? 0 : 1)
        const a = this.infall.a[i]
        pos.setXYZ(i, Math.cos(a) * r, this.infall.y[i] * (r / 4), Math.sin(a) * r)
        const heat = Math.max(0, Math.min(1, (6 - r) / 4))
        col.setXYZ(i, 0.3 + heat * 0.7, 0.75 + heat * 0.25, 0.6 + heat * 0.35)
      }
      pos.needsUpdate = true
      col.needsUpdate = true
    }
    const shipPos = this.ship.getWorldPosition(this.tmp2).clone()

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

    // orbits highlight
    this.planets.forEach((p) => {
      const m = p.orbit.material as THREE.MeshBasicMaterial
      m.opacity += ((p.def.key === this.current ? 0.5 : this.hover === p.def.key ? 0.3 : 0.12) - m.opacity) * ease(6)
    })

    // camera
    const panelOpen = this.current !== null
    if (!this.current || this.current === 'ship') {
      const el = Math.min(1.4, Math.max(0.08, Math.atan2(this.home.y, this.home.z) + this.pitch))
      const R = this.home.length() * this.fit * this.zoom
      this.target.set(Math.sin(this.yaw) * Math.cos(el) * R, Math.sin(el) * R, Math.cos(this.yaw) * Math.cos(el) * R)
      if (this.current === 'ship') this.target.set(3, 5.5, 15).applyAxisAngle(this.one.set(0, 1, 0), this.yaw)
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
    const wantY = !this.current ? this.fitY : this.phone && panelOpen ? H * 0.2 : 0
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
    this.shipLabel.style.transform = `translate(${sl.x}px, ${sl.y + 70}px) translateX(-50%)`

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
    window.removeEventListener('curbs:beat', this.onBeat)
    this.opts.container.removeEventListener('wheel', this.onWheel)
    this.opts.container.removeEventListener('pointerdown', this.onPDown)
    window.removeEventListener('pointerup', this.onPUp)
    window.removeEventListener('pointercancel', this.onPUp)
    this.opts.container.removeEventListener('pointermove', this.onPMove)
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
