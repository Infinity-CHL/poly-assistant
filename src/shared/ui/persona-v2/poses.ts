export const directions = {
  original: { name: 'Refined Original', crown: 26, side: 46, base: 45, lean: 3, asymmetry: 3, eye: 6, light: '#cab4ff', mid: '#815ce0', dark: '#4c2bab', gleam: '#e8d8ff' },
  organic: { name: 'Soft Organic', crown: 31, side: 49, base: 48, lean: -4, asymmetry: 1, eye: 6.6, light: '#d8bcff', mid: '#9267e8', dark: '#5938b7', gleam: '#f1daff' },
  expressive: { name: 'Expressive', crown: 21, side: 43, base: 44, lean: 8, asymmetry: 6, eye: 6.8, light: '#cba9ff', mid: '#7850e0', dark: '#4626a6', gleam: '#f2ceff' },
} as const
export type Direction = keyof typeof directions

// Each mouth has the same two quadratic segments. Both lips meet at their corners.
export const mouths = {
  smile: [10, 0, 3.5, 6.3], closed: [9, 0, 2.5, 4], wide: [13, -1, 0, 11],
  laugh: [13, 0, -4, 17], round: [5, 1, -8, 11], open: [6, 1, -3, 7],
  thought: [6, 2, 0, 2], worry: [8, 2, -4, 0], soft: [8, 0, 2, 4],
  calm: [7, 0, 0, 2], sleepy: [5, 3, -1, 4], sad: [8, 2, -6, -2],
  sure: [11, -2, 2, 6],
} as const
export type Mouth = keyof typeof mouths

// eye openness L/R, brow height and tilt, blush strength and default gaze
const faces = {
  neutral: [1, 1, 0, 0, .12, 0, 0], joyful: [.44, .44, 1, 0, .85, 0, -.2],
  bright: [1.18, 1.18, 2, 0, .55, 0, -.3], laugh: [.13, .13, 1, 0, 1, 0, -.1],
  curious: [1.06, .72, 1, .6, .3, .46, -.28], surprise: [1.38, 1.35, 3.4, 0, .65, 0, -.3],
  doubt: [.94, .46, 1.5, -.8, .2, -.55, -.3], worry: [.76, .78, 2, -1, .12, 0, .3],
  kind: [.65, .71, .8, -.3, .38, 0, .3], tired: [.22, .26, -.8, 0, .1, 0, .58],
  sad: [.54, .56, 1.7, -.75, .1, 0, .65], assured: [.7, .97, .7, .55, .4, .36, 0],
  attentive: [1.03, 1.04, .5, 0, .22, 0, .28], thinking: [.83, .91, 1.5, .28, .17, .53, -.8],
} as const
type Face = keyof typeof faces
export { faces }
export type Move = 'still' | 'lift' | 'bounce' | 'lean' | 'droop' | 'jolt' | 'chuckle' | 'recover'

function pose(face: Face, mouth: Mouth, move: Move, star: number, duration = 0, priority = 1) {
  return { face, mouth, move, star, duration, priority }
}
export const poses = {
  idle: pose('neutral', 'smile', 'still', .75),
  greeting: pose('joyful', 'wide', 'lift', 1.12, 1250),
  listening: pose('attentive', 'calm', 'lean', .75),
  thinking: pose('thinking', 'thought', 'lean', .62),
  responding: pose('bright', 'soft', 'lift', .88),
  speaking: pose('neutral', 'smile', 'still', .92),
  sleeping: pose('tired', 'sleepy', 'droop', .15),
  waking: pose('tired', 'open', 'recover', .76, 860),
  happy: pose('joyful', 'wide', 'lift', 1.05, 1050),
  excited: pose('bright', 'laugh', 'bounce', 1.14, 1080),
  celebration: pose('joyful', 'laugh', 'bounce', 1.3, 1420, 3),
  laugh: pose('laugh', 'laugh', 'chuckle', 1.05, 1180),
  curious: pose('curious', 'open', 'lean', .81, 950),
  surprised: pose('surprise', 'round', 'jolt', 1.17, 830),
  confused: pose('doubt', 'thought', 'lean', .58, 950),
  concerned: pose('worry', 'worry', 'droop', .48, 1050),
  empathy: pose('kind', 'soft', 'droop', .69, 1300),
  encouraging: pose('bright', 'wide', 'lift', 1.04, 1050),
  sad: pose('sad', 'sad', 'droop', .3, 1350),
  apologetic: pose('sad', 'worry', 'droop', .46, 1260),
  confident: pose('assured', 'sure', 'lean', .91, 1050),
  loading: pose('thinking', 'calm', 'still', .55),
  success: pose('joyful', 'wide', 'lift', 1.12, 1050, 3),
  error: pose('worry', 'worry', 'jolt', .46, 1150, 4),
  offline: pose('sad', 'calm', 'droop', .25, 0, 5),
  reconnecting: pose('attentive', 'open', 'recover', .75, 1200, 4),
  interrupted: pose('worry', 'calm', 'droop', .53, 1050, 3),
  paused: pose('neutral', 'closed', 'still', .6),
  tap: pose('surprise', 'soft', 'jolt', .92, 580),
  hover: pose('curious', 'closed', 'lean', .91),
  lookAt: pose('attentive', 'smile', 'lean', .85),
  attention: pose('attentive', 'closed', 'lean', .84, 780),
  welcomeBack: pose('joyful', 'wide', 'bounce', 1.13, 1260),
} as const
export type PersonaV2State = keyof typeof poses
export const personaStates = Object.keys(poses) as PersonaV2State[]
export type Blink = 'natural' | 'quick' | 'slow' | 'double' | 'wink'
