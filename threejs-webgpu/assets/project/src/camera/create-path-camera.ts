// src/camera/create-path-camera.ts
import { CatmullRomCurve3, MathUtils, Vector3 } from 'three/webgpu'
import type { PerspectiveCamera } from 'three/webgpu'


const desired = new Vector3()

type PathCameraOptions = {
  points:     Vector3[] // closed loop of waypoints
  target?:    Vector3 // what to look at
  duration?:  number // seconds per lap
  stiffness?: number // 1/s, higher = snappier
}

export function createPathCamera (camera: PerspectiveCamera, {
  points, target = new Vector3(), duration = 40, stiffness = 4,
}: PathCameraOptions) {
  const curve = new CatmullRomCurve3(points, true, 'centripetal')
  curve.getPointAt(0, camera.position)
  camera.lookAt(target)

  // Call once per frame. Exponential smoothing keeps the motion identical at 30, 60 or 144 fps.
  return (elapsed: number, delta: number) => {
    curve.getPointAt(MathUtils.euclideanModulo(elapsed / duration, 1), desired)
    camera.position.lerp(desired, 1 - Math.exp(-stiffness * delta))
    camera.lookAt(target)
  }
}
