import { useEffect, useRef, useState } from 'react'
import orbPng from '../assets/orb.png'
import { webglAvailable } from '../space/webgl'

/**
 * The floating orb as a real 3D object: a polished chrome sphere reflecting a studio
 * environment, with a thin mint ring orbiting it. three.js loads only when the orb first
 * appears; without WebGL it falls back to the flat image.
 */
export function Orb3D({ size = 56, active }: { size?: number; active: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(() => !webglAvailable())
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    if (failed || !host.current) return
    let disposed = false
    let raf = 0
    let cleanup = () => {}
    ;(async () => {
      try {
        const THREE = await import('three')
        const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
        if (disposed || !host.current) return
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
        renderer.setSize(size * 1.8, size * 1.8, false)
        renderer.domElement.style.cssText = `width:${size * 1.8}px;height:${size * 1.8}px;display:block;margin:${-size * 0.4}px`
        renderer.toneMapping = THREE.ACESFilmicToneMapping
        renderer.toneMappingExposure = 1.15
        host.current.appendChild(renderer.domElement)

        const scene = new THREE.Scene()
        const pmrem = new THREE.PMREMGenerator(renderer)
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture
        const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50)
        camera.position.set(0, 0, 7.4)

        // chrome ball
        const ball = new THREE.Mesh(
          new THREE.SphereGeometry(1, 64, 64),
          new THREE.MeshPhysicalMaterial({ color: 0xf2f4f8, metalness: 1, roughness: 0.07, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.35 }),
        )
        scene.add(ball)
        // mint rim light so it reads against the black
        const rim = new THREE.PointLight(0x9ff5d0, 18, 10)
        rim.position.set(-2.2, 1.2, -1.5)
        scene.add(rim)
        const key = new THREE.DirectionalLight(0xffffff, 1.4)
        key.position.set(2, 3, 4)
        scene.add(key)
        // orbiting ring
        const ringPivot = new THREE.Group()
        ringPivot.rotation.set(1.2, 0, -0.35)
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.55, 0.045, 16, 160),
          new THREE.MeshStandardMaterial({ color: 0xcffbea, emissive: 0x9ff5d0, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.25 }),
        )
        ringPivot.add(ring)
        const moon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 24), new THREE.MeshBasicMaterial({ color: 0x9ff5d0 }))
        moon.position.set(1.55, 0, 0)
        ringPivot.add(moon)
        scene.add(ringPivot)

        const clock = new THREE.Clock()
        const frame = () => {
          raf = requestAnimationFrame(frame)
          if (!activeRef.current) return // only spend effort while the orb is flying
          const t = clock.getElapsedTime()
          // turning the reflections makes the ball visibly spin
          scene.environmentRotation.set(0.2 * Math.sin(t * 0.7), t * 1.6, 0)
          ball.rotation.y = t * 1.6
          ringPivot.rotation.z = -0.35 + Math.sin(t * 1.3) * 0.12
          ring.rotation.z = t * 1.9
          moon.position.set(Math.cos(t * 2.4) * 1.55, Math.sin(t * 2.4) * 1.55, 0)
          renderer.render(scene, camera)
        }
        frame()
        cleanup = () => {
          cancelAnimationFrame(raf)
          renderer.dispose()
          pmrem.dispose()
          renderer.domElement.remove()
        }
      } catch {
        setFailed(true)
      }
    })()
    return () => {
      disposed = true
      cleanup()
    }
  }, [failed, size])

  if (failed) return <img src={orbPng} alt="" draggable={false} className="h-12 w-auto select-none drop-shadow-[0_0_14px_rgb(255_255_255_/_0.35)]" />
  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* motion streak trailing behind (the orb flies right-to-left) */}
      <span
        aria-hidden="true"
        className="absolute top-1/2 h-[38%] -translate-y-1/2 rounded-full"
        style={{ left: '55%', width: size * 1.6, background: 'linear-gradient(90deg, rgb(220 230 235 / 0.55), rgb(159 245 208 / 0.18) 45%, transparent)', filter: 'blur(5px)' }}
      />
      <div ref={host} className="relative" style={{ width: size, height: size }} />
    </div>
  )
}
