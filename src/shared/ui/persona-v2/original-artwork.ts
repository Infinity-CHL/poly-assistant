import type { Point, RigFrame } from './controller'
import { artEyes, artMouths, type ArtEye } from './art'

const round = (value: number) => Number(value.toFixed(3))
const bound = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function originalOutline(path: string) {
  // Persona 1.0 uses one absolute move and a series of relative cubics.
  const numbers = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
  const start: Point = [numbers[0]!, numbers[1]!]
  const segments: [Point, Point, Point, Point][] = []
  let from = start
  for (let i = 2; i < numbers.length; i += 6) {
    const at = (offset: number): Point => [from[0] + numbers[i + offset]!, from[1] + numbers[i + offset + 1]!]
    const end = at(4)
    segments.push([from, at(0), at(2), end])
    from = end
  }
  return (top: number, base: number, lean: number, turn: number) => {
    if (Math.max(Math.abs(top), Math.abs(base), Math.abs(lean), Math.abs(turn)) < .0008) return path
    const warp = ([x, y]: Point): Point => {
      const t = bound((97 - y) / 86, 0, 1)
      return [62 + (x - 62) * (1 - top * t * .36 + base * (1 - t) * .68) + (lean + turn * 6) * t ** 2,
        y - top * t * t * 57 + base * (1 - t) ** 2 * 11]
    }
    const tangent = (origin: Point, handle: Point): Point => {
      const x = handle[0] - origin[0], y = handle[1] - origin[1]
      const a = warp([origin[0] - x * .01, origin[1] - y * .01])
      const b = warp([origin[0] + x * .01, origin[1] + y * .01])
      const p = warp(origin)
      return [p[0] + (b[0] - a[0]) * 50, p[1] + (b[1] - a[1]) * 50]
    }
    const format = (p: Point) => p.map(round).join(' ')
    return 'M' + format(warp(start)) + segments.map(([first, a, b, last]) =>
      'C' + format(tangent(first, a)) + ' ' + format(tangent(last, b)) + ' ' + format(warp(last)),
    ).join('') + 'Z'
  }
}

export function bindOriginalArtwork(svg: SVGSVGElement) {
  const part = <T extends SVGElement = SVGElement>(selector: string) => svg.querySelector<T>(selector)!
  const body = part('.persona-body')
  const coat = part<SVGPathElement>('.persona-body > path')
  const face = part('.persona-idle')
  const gaze = part('.persona-idle .persona-gaze')
  const eyeNodes = [...gaze.querySelectorAll('ellipse')]
  const smile = part<SVGPathElement>('.persona-idle > path')
  const happyEyes = part<SVGPathElement>('.persona-happy > path:first-child')
  const voice = part<SVGEllipseElement>('.persona-speaking .persona-mouth')
  const voiceLayer = part('.persona-speaking')
  const voiceEyes = [...voiceLayer.querySelectorAll<SVGEllipseElement>('ellipse:not(.persona-mouth)')]
  const happyLayer = part('.persona-happy')
  const happySmile = part('.persona-happy > path:last-child')
  const star = part('.persona-star')
  const originalCoat = coat.getAttribute('d')!
  const originalSmile = smile.getAttribute('d')!
  const eyeSizes = eyeNodes.map(node => Number(node.getAttribute('ry')))
  const deform = originalOutline(originalCoat)
  const set = (node: SVGElement, attribute: string, value: string | number) => {
    const next = typeof value === 'string' ? value : String(round(value))
    if (node.getAttribute(attribute) !== next) node.setAttribute(attribute, next)
  }
  const opacity = (node: SVGElement, value: number) => set(node, 'style', 'opacity:' + round(value))
  coat.dataset.part = 'coat'
  smile.dataset.part = 'mouth'
  eyeNodes.forEach((node, i) => { node.dataset.part = i === 0 ? 'left-eye' : 'right-eye' })
  svg.dataset.personaV2 = ''
  svg.dataset.originalArtwork = ''
  svg.dataset.state = 'idle'

  return (frame: RigFrame, options: {
    neutral?: boolean
    eye?: ArtEye
    deformation?: number
    poseTurn?: number
    layers?: { face: boolean; star: boolean }
  }) => {
    const neutral = options.neutral === true
    const { surface, amplitude, eyeBend } = frame
    const ambient = frame.state === 'idle'
      ? bound(1 - frame.age / 620, 0, 1) + bound((frame.age - 1250) / 650, 0, 1)
      : 1
    const breath = neutral ? 0 : Math.sin(frame.clock / 640) * .012 * amplitude * ambient
    const top = neutral ? 0 : bound(surface.top + breath + (options.deformation ?? 0), -.14, .16)
    const lean = neutral ? 0 : surface.lean + (options.poseTurn ?? 0) * 5
    const turn = neutral ? 0 : surface.turn + (options.poseTurn ?? 0)
    const base = neutral ? 0 : surface.base - breath * .45
    const lift = neutral ? 0 : surface.lift * .73
    const x = neutral ? 0 : surface.x * .75
    set(coat, 'd', deform(top, base, lean, turn))
    set(body, 'transform', neutral ? '' : 'translate(' + round(x) + ' ' + round(-lift) + ') rotate(' + round(lean * .38) + ' 62 91)')
    const dx = neutral ? 0 : turn * 3.2 + lean * .28 + (frame.gazeX - frame.gazeDrift * (1 - ambient)) * .52
    const dy = neutral ? 0 : -top * 13 + frame.gazeY * .6
    const expressionTransform = neutral ? '' : 'translate(' + round(dx) + ' ' + round(dy) + ')'
    for (const layer of [face, happyLayer, voiceLayer]) set(layer, 'transform', expressionTransform)
    const visible = neutral || options.layers?.face !== false
    opacity(face, visible ? 1 : 0)
    const preset = options.eye ? artEyes[options.eye] : undefined
    const cheer = neutral ? 0 : Math.max(0, preset?.[2] ?? eyeBend)
    const lids = 1 - (frame.lid[0]! + frame.lid[1]!) / 2
    const happy = cheer * (1 - lids)
    opacity(happyLayer, visible ? happy : 0)
    opacity(happySmile, 0)
    opacity(happyEyes, 1)
    eyeNodes.forEach((node, i) => {
      const ratio = neutral ? 1 : preset ? preset[i]! * frame.lid[i]! : frame.eyes[i]!
      set(node, 'ry', eyeSizes[i]! * ratio)
      opacity(node, 1 - happy)
    })
    const [width = 8.8, cap = 3.1, depth = 7, slant = -.5] = frame.mouth
    const rest = artMouths.smile
    const delta = Math.max(Math.abs(width - rest[0]), Math.abs(cap - rest[1]), Math.abs(depth - rest[2]), Math.abs(slant - rest[3]))
    const y = bound((cap - rest[1]) * .72 + (depth - rest[2]) * .25, -5, 5)
    const w = bound((width - rest[0]) * .75, -3.2, 3.2)
    const endY = bound((slant - rest[3]) * -.6, -2.6, 2.6)
    set(smile, 'd', neutral || delta < .01 ? originalSmile :
      'M' + round(59 - w / 2) + ' 67c' + [4 + w * .3, 6 + y, 10 + w * .7, 7 + y, 15 + w, endY].map(round).join(' '))
    const open = neutral ? 0 : bound((depth - cap - 4.65) / 9, 0, .92)
    opacity(voiceLayer, visible ? open : 0)
    opacity(smile, 1 - open)
    voiceEyes.forEach(node => opacity(node, 0))
    set(voice, 'rx', 3.5 + open * 2.45)
    set(voice, 'ry', 1 + open * 4.4)
    const scale = neutral ? 1 : 1 + (frame.star - .75) * .24
    set(star, 'transform', neutral ? '' :
      'translate(0 ' + round(-frame.starLift * .34 + frame.starFloat * .6 * ambient) + ') translate(112 15) rotate(' + round(lean * -1.3 + frame.starFloat * 2 * ambient) + ') scale(' + round(scale) + ') translate(-112 -15)')
    opacity(star, neutral || options.layers?.star !== false ? 1 : 0)
  }
}
