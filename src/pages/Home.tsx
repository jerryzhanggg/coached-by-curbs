import { Component, Suspense, lazy } from 'react'
import type { ReactNode } from 'react'
import HomeCards from './HomeCards'
import { webglAvailable } from '../space/webgl'

// The 3D scene is only downloaded when Home opens.
const SolarHome = lazy(() => import('../space/SolarHome'))

/** If the 3D scene ever crashes, fall back to the regular Home cards. */
class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <HomeCards /> : this.props.children
  }
}

export default function Home() {
  if (!webglAvailable()) return <HomeCards />
  return (
    <Fallback>
      <Suspense fallback={<HomeCards />}>
        <SolarHome />
      </Suspense>
    </Fallback>
  )
}
