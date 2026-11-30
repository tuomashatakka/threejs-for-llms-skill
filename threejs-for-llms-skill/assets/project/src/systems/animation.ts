// src/systems/animation.ts
import { AnimationMixer, LoopRepeat } from 'three/webgpu'
import type { AnimationAction, AnimationClip, Object3D } from 'three/webgpu'

// Authored clips (glTF skeletal or keyframe animation) stay on the CPU mixer. Feed it the loop's delta.
export function createClipPlayer (root: Object3D, clips: AnimationClip[]) {
  const mixer   = new AnimationMixer(root)
  const actions = new Map(clips.map(clip => [ clip.name, mixer.clipAction(clip) ]))
  let current: AnimationAction | undefined

  const play = (name: string, fade = 0.3) => {
    const next = actions.get(name)
    if (!next || next === current)
      return
    next.reset().setLoop(LoopRepeat, Infinity)
      .fadeIn(fade)
      .play()
    current?.fadeOut(fade)
    current = next
  }

  const dispose = () => {
    mixer.stopAllAction()
    mixer.uncacheRoot(root)
  }

  return { play, update: (delta: number) => mixer.update(delta), dispose }
}
