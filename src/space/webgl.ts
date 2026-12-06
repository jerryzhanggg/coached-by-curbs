/** Whether this browser can draw 3D. Kept apart from the scene so checking it does not load the 3D engine. */
export function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}
