// src/systems/lighting.ts
import { Color, DirectionalLight, MathUtils, PMREMGenerator, Scene, Vector3 } from 'three/webgpu'
import type { WebGPURenderer } from 'three/webgpu'
import { fog, rangeFogFactor, uniform } from 'three/tsl'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'


type LightingOptions = {
  elevation?:    number // sun height in degrees above the horizon
  azimuth?:      number // degrees
  sunIntensity?: number
  envIntensity?: number
  shadowRange?:  number // half-size of the shadow frustum in world units
  shadowSize?:   number
}

export function createLighting (renderer: WebGPURenderer, scene: Scene, {
  elevation = 22, azimuth = 150, sunIntensity = 3.2, envIntensity = 1, shadowRange = 48, shadowSize = 2048,
}: LightingOptions = {}) {
  const sunDirection = new Vector3().setFromSphericalCoords(
    1, MathUtils.degToRad(90 - elevation), MathUtils.degToRad(azimuth),
  )

  // 1. Analytic sky as the background.
  const sky = new SkyMesh()
  sky.scale.setScalar(4000)
  sky.turbidity.value       = 5
  sky.rayleigh.value        = 1.6
  sky.mieCoefficient.value  = 0.004
  sky.mieDirectionalG.value = 0.82
  sky.sunPosition.value.copy(sunDirection)

  // 2. The same sky, prefiltered, lights the scene. Hide the sun disc while baking to avoid fireflies.
  const pmrem    = new PMREMGenerator(renderer)
  const envScene = new Scene()
  envScene.add(sky)
  sky.showSunDisc.value = 0

  const environment     = pmrem.fromScene(envScene, 0, 0.1, 10000)
  sky.showSunDisc.value = 1
  pmrem.dispose()
  scene.add(sky)
  scene.environment          = environment.texture
  scene.environmentIntensity = envIntensity

  // 3. One directional light for the sun, with a tight shadow frustum.
  const sun = new DirectionalLight('#ffe7c4', sunIntensity)
  sun.position.copy(sunDirection).multiplyScalar(80)
  sun.castShadow = true
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.camera.near  = 1
  sun.shadow.camera.far   = 200
  sun.shadow.camera.left  = sun.shadow.camera.bottom = -shadowRange
  sun.shadow.camera.right = sun.shadow.camera.top = shadowRange
  sun.shadow.normalBias   = 0.04
  scene.add(sun, sun.target)

  // 4. Aerial perspective. Fog is a node too.
  const fogColor = uniform(new Color('#c6d8e6'))
  scene.fogNode  = fog(fogColor, rangeFogFactor(120, 1400))

  const dispose = () => {
    environment.dispose()
    sun.shadow.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
    scene.remove(sky, sun, sun.target)
  }

  return { sun, sky, sunDirection, fogColor, dispose }
}
// perf: 1 shadow pass at shadowSize^2 plus a one-off PMREM bake. Use 1024 shadows and no fog on mobile.
