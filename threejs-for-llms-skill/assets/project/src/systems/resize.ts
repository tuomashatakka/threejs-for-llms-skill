// src/systems/resize.ts
import type { PerspectiveCamera, WebGPURenderer } from 'three/webgpu'

// Watches the canvas container, not the window: catches layout changes and devtools docking too.
export function observeResize (renderer: WebGPURenderer, camera: PerspectiveCamera, container: HTMLElement) {
  const apply = () => {
    const { clientWidth: width, clientHeight: height } = container
    if (width === 0 || height === 0)
      return
    renderer.setSize(width, height, false) // false: the stylesheet owns the CSS size
    camera.aspect = width / height
    camera.updateProjectionMatrix()
  }
  const observer = new ResizeObserver(apply)
  observer.observe(container)
  apply()
  return () => observer.disconnect()
}
