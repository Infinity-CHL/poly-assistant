import { artEyeCurvature, artMotion, artMouths } from './art.ts'
import { faces, mouths, poses, type Blink, type Mouth, type Move, type PersonaV2State } from './poses.ts'

const blend = (from: number, to: number, amount: number) => from + (to - from) * amount
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const wave = (time: number, period: number) => Math.sin(time / period * Math.PI * 2)
const envelope = (time: number, start: number, end: number) => {
  const phase = clamp((time - start) / (end - start), 0, 1)
  return Math.sin(phase * Math.PI) ** 2
}

function body(move: Move, time: number) {
  switch (move) {
    case 'lift': return { lift: 6 * envelope(time, 0, 700), squash: -.045 * envelope(time, 50, 490), tilt: -3 * envelope(time, 0, 820) }
    case 'bounce': return {
      lift: 15 * envelope(time, 115, 690) + 2 * envelope(time, 700, 990),
      squash: .105 * envelope(time, 0, 210) - .08 * envelope(time, 150, 500) + .1 * envelope(time, 575, 800),
      tilt: 5 * envelope(time, 110, 640) - 2 * envelope(time, 680, 1020),
    }
    case 'lean': return { lift: 0, squash: -.018, tilt: -4 }
    case 'droop': return { lift: -1, squash: .055, tilt: 2 }
    case 'jolt': return { lift: 7 * envelope(time, 0, 390), squash: -.069 * envelope(time, 0, 335), tilt: 4 * envelope(time, 0, 530) }
    case 'chuckle': return { lift: Math.abs(wave(time, 270)) * 4 * envelope(time, 0, 1250), squash: .05 * wave(time, 270) * envelope(time, 0, 1250), tilt: 2 * envelope(time, 0, 1150) }
    case 'recover': return { lift: 5 * envelope(time, 0, 720), squash: -.065 * envelope(time, 0, 800), tilt: -2 * envelope(time, 50, 900) }
    default: return { lift: 0, squash: 0, tilt: 0 }
  }
}

export type Point = readonly [number, number]
export type RigFrame = ReturnType<ReturnType<typeof createPersonaController>['advance']>

export function createPersonaController(random = Math.random) {
  let clock = 0
  let base: PersonaV2State = 'idle'
  let reaction: { state: PersonaV2State; start: number } | undefined
  let lastReaction = -Infinity
  let entered = 0
  let active: PersonaV2State = 'idle'
  let nextBlink = 4200 + random() * 4500
  let blinkStart = -Infinity
  let blinkKind: Blink = 'natural'
  let face: number[] = [...faces.neutral]
  let mouth: number[] = [...mouths.smile]
  let artVocabulary = false
  let gaze: Point = [0, 0]
  let trackedGaze: Point = [0, 0]
  let speechFace: number[] | undefined
  let speechMouth: number[] | undefined
  let lift = 0, squash = 0, tilt = 0, star = .75, starLift = 0
  let boundary = -Infinity
  let lastActivity = 0
  const surface = { x: 0, lift: 0, top: 0, base: 0, lean: 0, turn: 0 }
  let eyeBend = 0

  function setBase(state: PersonaV2State) {
    if (state === base) return
    base = state
    lastActivity = clock
    if (reaction && poses[state].priority > poses[reaction.state].priority) reaction = undefined
  }
  function react(state: PersonaV2State) {
    if (clock - lastReaction < 320 || poses[state].priority < poses[base].priority) return false
    if (reaction && poses[state].priority < poses[reaction.state].priority) return false
    reaction = { state, start: clock }
    lastReaction = lastActivity = clock
    return true
  }
  function blink(kind: Blink = 'natural') {
    blinkKind = kind
    blinkStart = clock
    nextBlink = clock + 4100 + random() * 4700
  }
  return {
    setBase, react, blink,
    clearReaction() { reaction = undefined },
    look(point: Point) {
      gaze = [clamp(point[0], -1, 1), clamp(point[1], -1, 1)]
      if (active === 'sleeping' && base === 'idle') react('waking')
      lastActivity = clock
    },
    boundary() { boundary = clock },
    advance(dt: number, options: { still?: boolean; strength?: number; compact?: boolean; mouth?: Mouth; articulation?: boolean; gaze?: Point; sleep?: boolean; deformation?: number; openness?: number; art?: boolean } = {}) {
      const elapsed = clamp(dt, 0, 50)
      clock += elapsed
      if (reaction && clock - reaction.start >= (poses[reaction.state].duration || 750)) reaction = undefined
      if (Boolean(options.art) !== artVocabulary) {
        artVocabulary = Boolean(options.art)
        mouth = [...(artVocabulary ? artMouths.smile : mouths.smile)]
        speechMouth = undefined
      }
      const state = reaction?.state ?? (options.sleep && base === 'idle' && clock - lastActivity > 35000 ? 'sleeping' : base)
      if (state !== active) {
        const speechSession = state === 'speaking' || state === 'paused'
        if (speechSession && active !== 'speaking' && active !== 'paused') {
          speechFace = [...face]
          speechMouth = [...mouth]
        } else if (!speechSession) {
          speechFace = speechMouth = undefined
        }
        entered = clock
        active = state
      }
      const profile = poses[state]
      const age = clock - entered
      const strength = clamp(options.strength ?? 1, 0, 1.25)
      const still = options.still === true
      const gain = still ? 1 : 1 - Math.exp(-elapsed / 80)
      const target = speechFace ?? faces[profile.face]
      face = face.map((value, i) => blend(value, blend(faces.neutral[i]!, target[i]!, strength), gain))
      const syllable = clock - boundary < 230 ? envelope(clock - boundary, 0, 230) :
        (options.art ? .34 : .17) * Math.max(0, wave(clock + 40 * wave(clock, 620), 282)) * (.6 + .4 * wave(clock, 1150))
      const vocabulary = options.art ? artMouths : mouths
      const mouthTarget = options.mouth ? vocabulary[options.mouth] : speechMouth ?? vocabulary[profile.mouth]
      const speaking = (options.articulation ?? (state === 'speaking')) && !still
      const articulation = speaking ? syllable : 0
      mouth = mouth.map((value, i) => {
        const spoken = (Math.floor(clock / 215) % 3 === 1 ? vocabulary.round : vocabulary.open)[i]!
        return blend(value, blend(mouthTarget[i]!, spoken, articulation), gain)
      })
      const movement = body(profile.move, age)
      const amplitude = still ? 0 : strength * (options.compact ? .45 : 1)
      lift = blend(lift, movement.lift * amplitude, gain)
      squash = blend(squash, (movement.squash + .017 * wave(clock, 3600)) * amplitude + (options.deformation ?? 0), gain)
      tilt = blend(tilt, movement.tilt * amplitude, gain)
      if (options.art) {
        const goal = artMotion(state, age) ?? { x: 0, lift: movement.lift, top: movement.squash, base: movement.squash * .6, lean: movement.tilt, turn: 0 }
        for (const axis of Object.keys(surface) as (keyof typeof surface)[]) {
          surface[axis] = blend(surface[axis], goal[axis] * amplitude, still ? 1 : 1 - Math.exp(-elapsed / 46))
        }
        eyeBend = blend(eyeBend, artEyeCurvature(state), gain)
      }
      starLift = blend(starLift, options.art ? surface.lift : lift, still ? 1 : 1 - Math.exp(-elapsed / 140))
      star = blend(star, profile.star, gain)
      if (!still && state !== 'sleeping' && clock >= nextBlink)
        blink((['natural', 'quick', 'slow', 'double', 'wink'] as const)[Math.floor(random() * 5)] ?? 'natural')
      const blinkAge = clock - blinkStart
      const length = blinkKind === 'slow' ? 350 : blinkKind === 'quick' ? 130 : 185
      const naturalBlink = (age: number, duration: number) => {
        const progress = clamp(age / duration, 0, 1)
        const phase = progress < .36 ? progress / .36 : (1 - progress) / .64
        return phase * phase * (3 - 2 * phase)
      }
      const eyelid = options.art ? naturalBlink : (age: number, duration: number) => envelope(age, 0, duration)
      const closure = still ? 0 : eyelid(blinkAge, length) + (blinkKind === 'double' ? eyelid(blinkAge - 240, 165) : 0)
      const lid = [1 - closure * .92, 1 - closure * (blinkKind === 'wink' ? .19 : .92)]
      const point = options.gaze ?? gaze
      trackedGaze = [blend(trackedGaze[0], point[0], gain), blend(trackedGaze[1], point[1], gain)]
      const openness = options.openness ?? 1
      const gazeDrift = amplitude * .07 * wave(clock, 3120)
      return {
        state, age, clock, amplitude, surface, eyeBend, lid, trackedGaze, gazeDrift: gazeDrift * 4.7, lift, squash, tilt, star, starLift, mouth,
        eyes: [Math.max(.09, face[0]! * openness * lid[0]!), Math.max(.09, face[1]! * openness * lid[1]!)],
        brows: [face[2]!, face[3]!], blush: face[4]!,
        gazeX: clamp(face[5]! + trackedGaze[0] * .75 + gazeDrift, -1, 1) * 4.7,
        gazeY: clamp(face[6]! + trackedGaze[1] * .7, -1, 1) * 4.1,
        starFloat: amplitude * wave(clock, 2480) * 2,
        spark: state === 'celebration' || state === 'success' ? envelope(age, 60, 950) * amplitude : 0,
      }
    },
  }
}
