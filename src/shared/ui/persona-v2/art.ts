
import type { Point, RigFrame } from './controller.ts'
import type { Mouth, PersonaV2State } from './poses.ts'

export const artDirections = {
  heritage: { label: 'Фирменная форма', width: 1, crown: 0, lean: 0, light: '#bdaaff', mid: '#8666ed', shade: '#6143c9', edge: '#8269e1' },
  soft: { label: 'Мягкий объём', width: 1.08, crown: 2, lean: -2, light: '#c7b5ff', mid: '#9678ed', shade: '#6f50cd', edge: '#8f75e2' },
} as const
export type ArtDirection = keyof typeof artDirections

export const reviewStates = ['idle', 'greeting', 'listening', 'thinking', 'responding', 'speaking', 'celebration', 'sleeping'] as const
type ReviewState = (typeof reviewStates)[number]
type Triple = readonly [number, number, number]
type Beat = readonly [time: number, x: number, lift: number, top: number, base: number, lean: number, turn: number]
type Anchor = readonly [x: number, y: number, dx: number, dy: number]

// Each knot stores one shared tangent for the incoming and outgoing cubic.
const outline: readonly Anchor[] = [
  [24, 82, 0, -13], [39, 49, 8, -9], [63, 26, 10, -5], [89, 26, 10, 4], [113, 48, 7, 9],
  [127, 80, 1, 13], [111, 106, -10, 5], [83, 106, -9, -2], [52, 111, -10, 1], [31, 102, -7, -6],
]

const tracks: Record<ReviewState, readonly Beat[]> = {
  idle: [[0, 0, 0, 0, 0, 0, 0]],
  greeting: [[0,0,0,0,0,0,0],[150,-2,0,-.045,.04,-3,-.08],[375,0,5,.075,-.025,4,.09],[640,1,1,-.025,.028,1,.03],[1120,0,0,0,0,0,0]],
  listening: [[0,0,0,0,0,0,0],[260,1,1,.02,-.02,1,.13],[700,2,0,.03,0,3,.18]],
  thinking: [[0,0,0,0,0,0,0],[320,-1,0,-.02,.01,-2,-.12],[820,-2,1,.035,0,-4,-.23]],
  responding: [[0,0,0,0,0,0,0],[165,0,0,-.035,.035,-1,0],[330,1,3,.052,-.015,2,.08],[580,1,0,-.01,.01,1,.04],[850,0,0,0,0,0,0]],
  speaking: [[0,0,0,0,0,0,0],[240,0,1,.026,-.012,1,.04],[620,0,0,0,0,0,0]],
  celebration: [[0,0,0,0,0,0,0],[145,-2,0,-.10,.09,-3,-.06],[280,0,12,.11,-.055,4,.1],[420,2,18,.065,-.028,6,.16],[580,4,0,-.11,.095,3,.12],[750,3,3,.035,-.025,-2,-.06],[965,0,0,0,0,0,0]],
  sleeping: [[0,0,0,0,0,0,0],[450,-1,0,-.06,.04,-2,-.06],[1100,-2,-1,-.105,.075,-4,-.10]],
}

const smooth = (p: number) => p * p * (3 - 2 * p)
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const n = (value: number) => Math.round(value * 100) / 100

export function artMotion(state: PersonaV2State, age: number) {
  if (!Object.hasOwn(tracks, state)) return undefined
  const beats = tracks[state as ReviewState]
  const end = beats.findIndex(beat => beat[0] > age)
  const to = beats[end] ?? beats.at(-1)!
  const from = beats[end - 1] ?? to
  const fraction = end < 1 ? 1 : smooth((age - from[0]) / (to[0] - from[0]))
  const [, x, lift, top, base, lean, turn] = from.map((value, i) => value + (to[i]! - value) * fraction)
  return { x: x!, lift: lift!, top: top!, base: base!, lean: lean!, turn: turn! }
}

export function artCoat(direction: ArtDirection, top = 0, base = 0, lean = 0, turn = 0) {
  const style = artDirections[direction]
  const crown = clamp(top, -.17, .18)
  const sole = clamp(base, -.14, .14)
  const offset = clamp(lean, -8, 8)
  const yaw = clamp(turn, -.65, .65)
  const place = (x: number, y: number): Point => {
    const upper = Math.max(0, (111 - y) / 87)
    const width = style.width * (1 - crown * upper * .48 + sole * (1 - upper) * .75)
    return [77 + (x - 77) * width + (offset + yaw * 9 + style.lean) * upper ** 1.5,
      y + style.crown * upper - crown * 68 * upper ** 2 + sole * 14 * (1 - upper) ** 2]
  }
  const point = ([x, y]: Point) => n(x) + ' ' + n(y)
  const knots = outline.map(([x, y, dx, dy]) => {
    const center = place(x, y)
    // Central derivative keeps both handles collinear through local deformation.
    const before = place(x - dx * .05, y - dy * .05)
    const after = place(x + dx * .05, y + dy * .05)
    const tx = (after[0] - before[0]) * 10
    const ty = (after[1] - before[1]) * 10
    return { center, in: [center[0] - tx, center[1] - ty] as Point, out: [center[0] + tx, center[1] + ty] as Point }
  })
  return 'M' + point(knots[0]!.center) + knots.map((knot, i) => {
    const next = knots[(i + 1) % knots.length]!
    return 'C' + point(knot.out) + ' ' + point(next.in) + ' ' + point(next.center)
  }).join('') + 'Z'
}

export const artEyes = {
  open: [1, 1, 0], soft: [.7, .78, .08], smile: [.14, .16, 1], asleep: [.085, .09, -.75],
  curious: [1, .53, .25], surprised: [1.32, 1.28, 0], wink: [.09, .96, .44],
} as const satisfies Record<string, Triple>
export type ArtEye = keyof typeof artEyes

export function artEye(open: number, curve: number) {
  const h = clamp(open, .095, 1.38)
  const w = 4.65 + (1 - Math.min(1, h)) * 1.6
  const bend = clamp(curve, -1, 1) * (1 - Math.min(1, h)) * 3.9
  return 'M' + n(-w) + ' 0C' + n(-w) + ' ' + n(-8.1 * h - bend) + ' ' + n(w) + ' ' + n(-8.1 * h - bend) + ' ' + n(w) + ' 0C' +
    n(w) + ' ' + n(8.1 * h - bend) + ' ' + n(-w) + ' ' + n(8.1 * h - bend) + ' ' + n(-w) + ' 0Z'
}

// Half width, upper depth, lower depth, corner bias. All paths share two cubic segments.
export const artMouths = {
  smile: [8.8, 3.1, 7, -.5], wide: [12, 2.8, 12, -.7], closed: [7.6, 2.3, 5.2, -.5],
  laugh: [10.6, -2.6, 15, -.5], round: [4.1, -6.5, 6.8, 0], open: [6, -3.2, 8, -.3],
  thought: [5.2, -.65, 2.9, 1.7], worry: [6.8, -4.5, -1.6, .35], soft: [7.4, 1.2, 5.4, -.4],
  calm: [6.3, .15, 2.7, -.2], sleepy: [4.25, -2.2, 3, 0], sad: [6.7, -4.4, -.9, .7], sure: [8.5, 1.3, 5.5, -1.5],
} as const satisfies Record<Mouth, readonly [number, number, number, number]>

export function artMouth(values: readonly number[]) {
  const [width = 8.8, upper = 3.1, lower = 7, bias = 0] = values
  const y = 81
  return 'M' + n(76-width) + ' ' + n(y+bias) + 'C' +
    n(76-width*.55) + ' ' + n(y+upper+bias) + ' ' + n(76+width*.55) + ' ' + n(y+upper-bias) + ' ' + n(76+width) + ' ' + n(y-bias) + 'C' +
    n(76+width*.49) + ' ' + n(y+lower-bias) + ' ' + n(76-width*.49) + ' ' + n(y+lower+bias) + ' ' + n(76-width) + ' ' + n(y+bias) + 'Z'
}

export function artEyeCurvature(state: PersonaV2State) {
  if (state === 'sleeping' || state === 'waking') return -.75
  if (state === 'greeting' || state === 'celebration' || state === 'happy' || state === 'laugh') return 1
  return 0
}

export function artFace(frame: RigFrame, turn: number, lean: number, top: number) {
  return 'translate(' + n(turn * 5 + lean * .35 + frame.gazeX * .39) + ' ' + n(top * -12 + frame.gazeY * .48) + ')'
}
