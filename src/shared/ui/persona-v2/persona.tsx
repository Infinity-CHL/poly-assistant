import { memo, useEffect, useId, useLayoutEffect, useRef } from 'react'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { bindOriginalArtwork } from './original-artwork'
import { reducedMotionMedia } from '@/shared/theme/preferences'
import { createPersonaController, type Point, type RigFrame } from './controller'
import { artCoat, artDirections, artEye, artEyeCurvature, artEyes, artFace, artMotion, artMouth, artMouths, type ArtDirection, type ArtEye } from './art'
import { directions, poses, type Blink, type Direction, type Mouth, type PersonaV2State } from './poses'

type Detail = 'micro' | 'small' | 'medium' | 'large' | 'hero'
const sizes = { micro: 24, small: 62, medium: 112, large: 210, hero: 300 }
const star = 'M0 -10Q2 -2 10 0Q2 2 0 10Q-2 2 -10 0Q-2 -2 0 -10Z'
const seal = 'M-4 -1H4M0 -5V3'

type Props = {
  artwork?: 'original'
  direction?: Direction
  art?: ArtDirection
  eye?: ArtEye
  sampleAt?: number
  poseTurn?: number
  layers?: { face: boolean; star: boolean; shadow: boolean }
  state?: PersonaV2State
  detail?: Detail
  paused?: boolean
  still?: boolean
  interactive?: boolean
  strength?: number
  speed?: number
  gaze?: Point
  mouth?: Mouth
  blink?: { kind: Blink; sequence: number }
  boundary?: number
  articulation?: boolean
  step?: number
  deformation?: number
  openness?: number
  reaction?: { state: PersonaV2State; sequence: number }
  label?: string
}

function shape(direction: Direction, squash: number, tilt: number) {
  const { crown, side, base, lean, asymmetry } = directions[direction]
  const top = crown + squash * 12
  const shoulder = side + squash * 16
  const bottom = base + squash * 11
  const head = 70 + lean + tilt / 3
  return 'M ' + (70 - bottom) + ' 108 C ' +
    (65 - shoulder) + ' 104 ' + (65 - shoulder) + ' 87 ' + (74 - shoulder) + ' 73 C ' +
    (83 - shoulder) + ' 58 ' + (head - 29) + ' ' + (top + 9) + ' ' + head + ' ' + top +
    ' C ' + (head + 24) + ' ' + (top - 4) + ' ' + (59 + side) + ' 44 ' + (67 + side) + ' ' + (60 - asymmetry) +
    ' C ' + (79 + shoulder) + ' 72 ' + (83 + shoulder) + ' 92 ' + (73 + bottom) + ' 102' +
    ' C ' + (69 + bottom) + ' 113 93 114 78 109 C 63 104 48 118 ' + (70 - bottom) + ' 108Z'
}

function bind(node: SVGSVGElement) {
  const part = (id: string) => node.querySelector<SVGElement>('[data-part="' + id + '"]')!
  const rig = part('rig'), coat = part('coat'), specular = part('specular'), face = part('face')
  const eyes = [part('left-eye'), part('right-eye')]
  const brows = [part('left-brow'), part('right-brow')]
  const blushPart = part('blush')
  const mouth = part('mouth'), matte = part('matte'), shadow = part('shadow'), sparkle = part('star'), sparks = part('sparks')
  const set = (element: SVGElement, attribute: string, value: string | number) =>
    element.setAttribute(attribute, typeof value === 'number' ? value.toFixed(2) : value)
  return (frame: RigFrame, direction: Direction, options: Props) => {
    const { state, lift, squash, tilt, gazeX, gazeY, blush } = frame
    if (options.art) {
      const animated = artMotion(state, frame.age)
      const a = frame.amplitude
      const tone = animated ?? { x: 0, lift, top: squash, base: squash * .6, lean: tilt, turn: 0 }
      const breath = Math.sin(frame.clock / 640) * .013 * a
      const top = tone.top * a + breath + (options.deformation ?? 0)
      const base = tone.base * a - breath * .45
      const yaw = tone.turn * a + (options.poseTurn ?? 0)
      const lean = tone.lean * a + (options.poseTurn ?? 0) * 5
      const height = tone.lift * a
      const path = artCoat(options.art, top, base, lean, yaw)
      set(rig, 'transform', 'translate(' + tone.x * a + ' ' + -height + ') rotate(' + (lean * .38) + ' 76 103)')
      set(coat, 'd', path)
      set(matte, 'd', path)
      set(face, 'transform', artFace(frame, yaw, lean, top))
      set(face, 'opacity', options.layers?.face === false ? 0 : 1)
      const preset = options.eye ? artEyes[options.eye] : undefined
      eyes.forEach((eye, i) => {
        const sign = i === 0 ? -1 : 1
        const open = preset ? preset[i]! * frame.lid[i]! : frame.eyes[i]!
        const px = (i === 0 ? 56 : 88) + sign * yaw * 2.8 + frame.gazeX * .36
        const py = (i === 0 ? 69 : 65) + sign * yaw * 2 + frame.gazeY * .38
        set(eye, 'd', artEye(open, preset?.[2] ?? artEyeCurvature(state)))
        set(eye, 'transform', 'translate(' + px + ' ' + py + ') rotate(' + (-12 - sign * yaw * 5) + ')')
      })
      set(mouth, 'd', artMouth(frame.mouth))
      set(shadow, 'rx', 38 - height * .47 + base * 21)
      set(shadow, 'opacity', options.layers?.shadow === false ? 0 : .12 - height * .0032)
      set(sparkle, 'transform', 'translate(133 ' + (22 - frame.starLift * .26 + frame.starFloat * .65) + ') rotate(' + (lean * -1.7 + frame.starFloat * 3) + ') scale(' + frame.star * .82 + ')')
      set(sparkle, 'opacity', options.layers?.star === false ? 0 : Math.min(1, .30 + frame.star * .58))
      set(sparks, 'opacity', options.layers?.star === false ? 0 : frame.spark * .58)
      if (node.dataset.state !== state) node.dataset.state = state
      return
    }
    const path = shape(direction, squash, tilt)
    const transform = 'translate(0 ' + -lift + ') translate(73 108) rotate(' + tilt + ') scale(' +
      (1 + squash * .56) + ' ' + (1 - squash * .8) + ') translate(-73 -108)'
    set(rig, 'transform', transform)
    set(coat, 'd', path)
    set(face, 'transform', 'translate(' + gazeX.toFixed(2) + ' ' + gazeY.toFixed(2) + ')')
    set(specular, 'opacity', node.dataset.detail === 'small' || node.dataset.detail === 'micro' ? 0 : .5 + squash * 2)
    for (const [i, eye] of eyes.entries()) {
      set(eye, 'ry', 8.6 * frame.eyes[i]!)
      const sign = i === 0 ? -1 : 1
      set(brows[i]!, 'transform', 'translate(0 ' + -frame.brows[0]! + ') rotate(' +
        sign * frame.brows[1]! * 12 + ' ' + (i === 0 ? 53 : 87) + ' 61)')
    }
    const [width = 10, corner = 0, upper = 3, lower = 6] = frame.mouth
    set(mouth, 'd', 'M' + (72 - width) + ' ' + (86 + corner) + ' Q72 ' + (86 + upper) + ' ' +
      (72 + width) + ' ' + (86 - corner) + ' Q72 ' + (86 + lower) + ' ' + (72 - width) + ' ' + (86 + corner) + 'Z')
    set(shadow, 'rx', 38 - lift * .6 + squash * 38)
    set(shadow, 'opacity', .22 - lift * .009)
    set(sparkle, 'transform', 'translate(128 ' + (33 - frame.starLift * .52 + frame.starFloat) +
      ') rotate(' + (tilt * -1.7 + frame.starFloat * 3) + ') scale(' + frame.star + ')')
    set(sparkle, 'opacity', Math.min(1, frame.star * 1.65))
    set(sparks, 'opacity', frame.spark)
    set(blushPart, 'opacity', blush * .48)
    if (node.dataset.state !== state) node.dataset.state = state
  }
}

export function PersonaV2(props: Props) {
  return <PersonaRig key={props.artwork ?? (props.art ? 'revision' : 'previous')} {...props} />
}

const PersonaRig = memo(function PersonaRig(props: Props) {
  const { direction = 'original', detail = 'large', label, interactive = false } = props
  const palette = directions[direction]
  const artPalette = props.art ? artDirections[props.art] : undefined
  const prefix = useId()
  const ref = useRef<SVGSVGElement>(null)
  const originalHost = useRef<HTMLSpanElement>(null)
  const options = useRef(props)
  const controller = useRef(createPersonaController())
  const wake = useRef<() => void>(() => undefined)

  useLayoutEffect(() => {
    options.current = { ...props, direction, detail }
    wake.current()
  }, [props, direction, detail])

  useEffect(() => {
    const svg = ref.current ?? originalHost.current?.querySelector('svg')
    if (!svg) return
    const media = matchMedia(reducedMotionMedia)
    const model = controller.current
    const renderOriginal = originalHost.current ? bindOriginalArtwork(svg) : undefined
    const drawRig = renderOriginal ? undefined : bind(svg)
    function draw(frame: RigFrame, direction: Direction, current: Props, still = false) {
      if (renderOriginal) {
        const settling = frame.age >= 760 && frame.age <= 1180 &&
          frame.lid.every(value => value === 1) && frame.trackedGaze.every(value => Math.abs(value) < .001)
        const neutral = (still || settling) && frame.state === 'idle' && !current.eye && !current.mouth &&
          !current.deformation && !current.poseTurn && !current.gaze && current.layers?.face !== false && current.layers?.star !== false
        renderOriginal(frame, { ...current, neutral })
        svg!.dataset.motionState = frame.state
      } else {
        drawRig?.(frame, direction, current)
      }
    }
    let visible = true, animation = 0, last = 0
    let blinkSequence = -1, boundary = -1, step = -1, reaction = -1
    let reactionTimer = 0

    function stop() {
      cancelAnimationFrame(animation)
      animation = last = 0
    }
    function frame(time: number, staticPreview = false) {
      animation = 0
      if (!staticPreview && (document.hidden || !visible)) { last = 0; return }
      const current = options.current
      if (current.sampleAt !== undefined) {
        const sample = createPersonaController(() => .58)
        sample.setBase(current.state ?? 'idle')
        const parameters = { art: Boolean(current.art || current.artwork), strength: current.strength }
        let moment = sample.advance(0, parameters)
        for (let time = 0; time < current.sampleAt; time += 16) {
          moment = sample.advance(Math.min(16, current.sampleAt - time), parameters)
        }
        draw(moment, current.direction ?? 'original', current)
        svg!.dataset.running = 'false'
        return
      }
      const still = media.matches || current.still === true || current.detail === 'micro'
      const paused = current.paused === true
      const state = current.state ?? 'idle'
      model.setBase(state)
      if ((current.reaction?.sequence ?? -1) !== reaction) {
        window.clearTimeout(reactionTimer)
        model.clearReaction()
        reaction = current.reaction?.sequence ?? -1
        if (current.reaction && model.react(current.reaction.state) && still) {
          reactionTimer = window.setTimeout(() => { model.clearReaction(); sync() }, poses[current.reaction.state].duration || 750)
        }
      }
      if (current.blink && current.blink.sequence !== blinkSequence) {
        blinkSequence = current.blink.sequence
        if (blinkSequence > 0) model.blink(current.blink.kind)
      }
      if (current.boundary !== undefined && current.boundary !== boundary) {
        boundary = current.boundary
        if (boundary > 0) model.boundary()
      }
      const stepped = step !== current.step && step !== -1
      step = current.step ?? -1
      const dt = still ? 0 : paused ? (stepped ? 16.67 : 0) : (last ? time - last : 16.67) * (current.speed ?? 1)
      last = time
      draw(model.advance(dt, {
        still, sleep: !current.paused, strength: current.strength, gaze: current.gaze, mouth: current.mouth,
        compact: current.detail === 'small', articulation: current.articulation,
        deformation: current.deformation, openness: current.openness, art: Boolean(current.art || current.artwork),
      }), current.direction ?? 'original', current, still)
      svg!.dataset.running = String(!still && !paused)
      if (!still && !paused) animation = requestAnimationFrame(frame)
    }
    function sync() {
      if (animation) stop()
      if (document.hidden || !visible) {
        const current = options.current
        if (media.matches || current.still || current.detail === 'micro') frame(0, true)
        svg!.dataset.running = 'false'
        return
      }
      animation = requestAnimationFrame(frame)
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false
      sync()
    })
    observer.observe(svg)
    wake.current = sync
    sync()
    media.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      stop()
      window.clearTimeout(reactionTimer)
      observer.disconnect()
      media.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      wake.current = () => undefined
    }
  }, [])

  const width = sizes[detail]
  const fine = detail !== 'micro' && detail !== 'small'
  if (props.artwork) return (
    <span ref={originalHost} className="original-persona-host inline-grid max-w-full" data-original-rig="" onPointerMove={interactive ? event => {
      if (event.pointerType === 'touch') return
      const rect = event.currentTarget.getBoundingClientRect()
      controller.current.look([(event.clientX - rect.x) / rect.width * 2 - 1, (event.clientY - rect.y) / rect.height * 2 - 1])
    } : undefined} onPointerLeave={interactive ? () => controller.current.look([0, 0]) : undefined} onPointerDown={interactive ? () => {
      controller.current.react('tap')
      wake.current()
    } : undefined}>
      <PolyPersona size={width} label={label} star motion="none" />
    </span>
  )
  return (
    <svg ref={ref} viewBox="0 0 154 126" width={width} height={width * 126 / 154} className="block h-auto max-w-full select-none"
      aria-hidden={label ? undefined : true} aria-label={label} role={label ? 'img' : undefined}
      data-persona-v2="" data-art={props.art} data-direction={direction} data-detail={detail}
      onPointerMove={interactive ? (event) => {
        if (event.pointerType === 'touch') return
        const rect = event.currentTarget.getBoundingClientRect()
        controller.current.look([(event.clientX - rect.x) / rect.width * 2 - 1, (event.clientY - rect.y) / rect.height * 2 - 1])
      } : undefined}
      onPointerLeave={interactive ? () => controller.current.look([0, 0]) : undefined}
      onPointerDown={interactive ? () => { controller.current.react('tap'); wake.current() } : undefined}>
      <defs>
        <radialGradient id={prefix + '-coat'} cx=".26" cy=".2" r=".86">
          <stop stopColor={palette.light} /><stop offset=".46" stopColor={palette.mid} /><stop offset="1" stopColor={palette.dark} />
        </radialGradient>
        <linearGradient id={prefix + '-glow'} x2=".85" y2="1">
          <stop stopColor={palette.gleam} stopOpacity=".73" /><stop offset="1" stopColor={palette.gleam} stopOpacity="0" />
        </linearGradient>
        {artPalette && <>
          <radialGradient id={prefix + '-art'} cx=".29" cy=".15" r=".92">
            <stop stopColor={artPalette.light} /><stop offset=".47" stopColor={artPalette.mid} /><stop offset=".80" stopColor={artPalette.shade} /><stop offset="1" stopColor={artPalette.edge} />
          </radialGradient>
          <radialGradient id={prefix + '-matte'} cx=".78" cy=".82" r=".62">
            <stop stopColor="#c8afff" stopOpacity=".20" /><stop offset="1" stopColor="#d7c6ff" stopOpacity="0" />
          </radialGradient>
        </>}
      </defs>
      <ellipse data-part="shadow" cx="73" cy="118" rx="38" ry="3.3" fill="#291864" opacity=".22" />
      <g data-part="rig">
        {props.art ? <>
          <path data-part="coat" d={artCoat(props.art)} fill={'url(#' + prefix + '-art)'} />
          <path data-part="matte" d={artCoat(props.art)} fill={'url(#' + prefix + '-matte)'} />
          <g data-part="face" fill="#fffcff">
            <path data-part="left-eye" d={artEye(1, 0)} transform="translate(56 69) rotate(-12)" />
            <path data-part="right-eye" d={artEye(1, 0)} transform="translate(88 65) rotate(-12)" />
            <path data-part="mouth" d={artMouth(artMouths.smile)} />
          </g>
        </> : <>
        <path data-part="coat" d={shape(direction, 0, 0)} fill={'url(#' + prefix + '-coat)'} stroke={palette.mid} strokeWidth=".8" />
        <path data-part="specular" opacity={fine ? .5 : 0} d="M37 60C43 44 55 34 71 33C77 32 78 36 73 38C60 41 50 51 44 59C42 61 39 63 37 60Z" fill={'url(#' + prefix + '-glow)'} />
        <g data-part="face">
          <g data-part="blush" fill="#f3a5df" opacity=".12"><ellipse cx="46" cy="84" rx="7" ry="3.6" /><ellipse cx="98" cy="80" rx="7" ry="3.6" /></g>
          <g fill="#fffbff">
            <ellipse data-part="left-eye" cx="54" cy="72" rx={palette.eye} ry="8.6" transform="rotate(-12 54 72)" />
            <ellipse data-part="right-eye" cx="89" cy="68" rx={palette.eye} ry="8.6" transform="rotate(-11 89 68)" />
            <path data-part="mouth" d="M62 86Q72 89 82 86Q72 92 62 86Z" />
          </g>
          <g stroke={palette.gleam} strokeOpacity={fine ? .73 : 0} fill="none" strokeLinecap="round" strokeWidth="1.7">
            <path data-part="left-brow" d="M49 60Q53 56 58 59" /><path data-part="right-brow" d="M84 56Q88 52 93 55" />
          </g>
        </g>
        </>}
      </g>
      <g data-part="star" transform="translate(128 33) scale(.75)">
        <path d={star} fill={artPalette?.shade ?? palette.mid} stroke={artPalette ? undefined : palette.gleam} strokeWidth=".9" />
        {fine && !artPalette && <path d="M-1 -5Q0 -1 4 0" fill="none" stroke={palette.gleam} strokeLinecap="round" strokeWidth="1.2" />}
      </g>
      <g data-part="sparks" opacity="0" stroke={palette.mid} strokeWidth="1.7" strokeLinecap="round">
        {fine && artPalette && <circle cx="144" cy="34" r="2" fill={artPalette.mid} stroke="none" />}
        {fine && !artPalette && <><path d={seal} transform="translate(17 57)" /><path d={seal} transform="translate(141 63) scale(.7)" /></>}
      </g>
    </svg>
  )
})
