import {
  memo,
  useContext,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
} from 'react'
import { cn } from '@/shared/lib/utils'

import { themeContext } from '@/shared/theme/theme-context'

export type PersonaState =
  'idle' | 'blink' | 'happy' | 'thinking' | 'speaking' | 'success' | 'error'
export type PersonaGaze =
  { direction: 'input' | 'otp'; position: number } | { direction: 'hidden' | 'away' }

type PersonaMotion = 'none' | 'calm' | 'playful'

interface PersonaProps {
  state?: PersonaState
  size?: number
  label?: string
  className?: string
  motion?: PersonaMotion
  greet?: boolean
  star?: boolean
  settle?: boolean
  gaze?: PersonaGaze
  winter?: boolean
}

// The original Persona assets share a single coat. Keep their expressions in separate SVG groups.
const starShape = 'M104 15q7-1 8-8 1 7 8 8-7 1-8 8-1-7-8-8Z'
const happyEyes = 'M45 57q4-7 9 0m22-4q4-7 9 0'
const smile = 'M59 67c4 6 10 7 15 0'

export const PolyPersona = memo(function PolyPersona({
  state = 'idle',
  size = 64,
  label,
  className,
  motion = 'none',
  greet = false,
  star = false,
  settle = false,
  gaze,
  winter = false,
}: PersonaProps) {
  const motionEnabled = useContext(themeContext)?.motionEnabled ?? true
  const svg = useRef<SVGSVGElement>(null)
  const greeted = useRef(false)
  const id = useId()
  const coat = id + '-coat'
  const edge = id + '-edge'

  const gazeDirection = gaze?.direction
  const gazeStyle =
    gaze?.direction === 'input' || gaze?.direction === 'otp'
      ? ({
          '--persona-gaze-x': gaze.position * 7 - 3.5 + 'px',
        } as CSSProperties)
      : undefined

  useEffect(() => {
    const node = svg.current
    if (!node || (motion === 'none' && !greet && !settle)) return
    const element = node
    const transient = settle && (state === 'success' || state === 'error')

    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    let blinkTimer: number | undefined
    let reactionTimer: number | undefined
    let blinks = 0

    function stop() {
      window.clearTimeout(blinkTimer)
      window.clearTimeout(reactionTimer)
      delete element.dataset.reaction
    }

    function react(
      reaction: 'blink' | 'happy',
      duration: number,
      next?: () => void,
    ) {
      window.clearTimeout(reactionTimer)
      element.dataset.reaction = reaction
      reactionTimer = window.setTimeout(() => {
        delete element.dataset.reaction
        next?.()
      }, duration)
    }

    function scheduleBlink() {
      blinkTimer = window.setTimeout(
        () => {
          blinks += 1
          const smileAfter = motion === 'playful' && blinks % 3 === 0
          react(
            'blink',
            170,
            smileAfter ? () => react('happy', 680) : undefined,
          )
          scheduleBlink()
        },
        4_000 + Math.random() * 5_000,
      )
    }

    function sync() {
      stop()
      const hidden = document.hidden
      element.toggleAttribute('data-hidden', hidden)
      if (transient && !element.hasAttribute('data-settled')) {
        if (hidden) element.setAttribute('data-settled', '')
        else
          reactionTimer = window.setTimeout(
            () => element.setAttribute('data-settled', ''),
            950,
          )
      }
      if (
        hidden ||
        !motionEnabled ||
        preference.matches ||
        state !== 'idle' ||
        gazeDirection === 'hidden' ||
        gazeDirection === 'away'
      )
        return
      if (greet && !greeted.current) {
        greeted.current = true
        react('happy', 780)
      }
      if (motion !== 'none') scheduleBlink()
    }

    sync()
    document.addEventListener('visibilitychange', sync)
    preference.addEventListener('change', sync)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', sync)
      preference.removeEventListener('change', sync)
      element.removeAttribute('data-hidden')
      element.removeAttribute('data-settled')
    }
  }, [gazeDirection, greet, motion, motionEnabled, settle, state])

  return (
    <svg
      ref={svg}
      viewBox="0 0 128 102"
      width={size}
      height={Math.round((size * 102) / 128)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
      data-state={state}
      data-gaze={gazeDirection}
      style={gazeStyle}
      data-persona-motion={motion}
      data-persona-star={star || undefined}
      className={cn('poly-persona h-auto max-w-full select-none', className)}
    >
      <defs>
        <radialGradient id={coat} cx="24%" cy="15%" r="94%">
          <stop stopColor="#BEAAFF" />
          <stop offset=".38" stopColor="#8461E9" />
          <stop offset=".72" stopColor="#593AC6" />
          <stop offset="1" stopColor="#7159D8" />
        </radialGradient>
        <linearGradient id={edge} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#D5C5FF" stopOpacity=".46" />
          <stop offset="1" stopColor="#9782FA" stopOpacity=".05" />
        </linearGradient>
      </defs>
      <g className="persona-body" color="#FFF" fill="currentColor">
        <path
          d="M13 68c0-11 5-19 12-28 9-11 13-24 29-27 18-4 34 5 44 19 9 12 15 24 13 37-2 15-13 25-28 25-8 0-14-3-22-2-9 1-17 6-27 5C20 95 12 84 13 68Z"
          fill={'url(#' + coat + ')'}
          stroke={'url(#' + edge + ')'}
          strokeWidth="1.25"
        />
        {winter && (
          <g data-winter-hat="true">
            <path
              d="M27 29C30 17 42 5 56 4c12-1 22 5 35 17L81 24C64 17 44 21 27 29Z"
              fill="#a82956"
              stroke="#842047"
              strokeWidth="1.2"
            />
            <path
              d="M26 26C41 19 63 15 83 19q5 1 4 6l-1 3C65 23 43 27 29 34q-5 1-6-3Z"
              fill="#fff5f9"
              stroke="#c9b9de"
              strokeWidth="1"
            />
            <circle cx="92" cy="21" r="7" fill="#fff5f9" stroke="#c9b9de" />
            <path
              d="M38 20Q49 8 61 10"
              fill="none"
              stroke="#ef9cb6"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        )}
        <g className="persona-face persona-idle">
          <g className="persona-gaze">
            <g className="persona-eye">
              <ellipse
                cx="50"
                cy="56"
                rx="4.4"
                ry="7"
                transform="rotate(-13 50 56)"
              />
            </g>
            <g className="persona-eye">
              <ellipse
                cx="81"
                cy="52"
                rx="4.4"
                ry="7"
                transform="rotate(-12 81 52)"
              />
            </g>
          </g>
          <path
            d={smile}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </g>
        <g className="persona-face persona-happy" opacity="0">
          <path
            d={happyEyes}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d={smile}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        </g>
        <g className="persona-face persona-thinking" opacity="0">
          <circle cx="53" cy="63" r="2.5" />
          <circle cx="63" cy="63" r="2.5" />
          <circle cx="73" cy="63" r="2.5" />
        </g>
        <g className="persona-face persona-speaking" opacity="0">
          <ellipse
            cx="50"
            cy="54"
            rx="4.4"
            ry="7"
            transform="rotate(-13 50 54)"
          />
          <ellipse
            cx="81"
            cy="51"
            rx="4.4"
            ry="7"
            transform="rotate(-12 81 51)"
          />
          <ellipse className="persona-mouth" cx="65" cy="67" rx="4.9" ry="4" />
        </g>
        <g className="persona-face persona-error" opacity="0">
          <path
            d={happyEyes}
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M60 67q5 5 12 1"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
        <g className="persona-star">
          <path
            className="persona-star-normal"
            d={starShape}
            fill="#704CE0"
            opacity="0"
          />
          <path
            className="persona-star-speaking"
            d="M104 17q7-1 8-8 1 7 8 8-7 1-8 8-1-7-8-8Z"
            fill="#9877F0"
            opacity="0"
          />
          <path
            className="persona-star-success"
            d="M101 14q7-1 8-8 1 7 8 8-7 1-8 8-1-7-8-8Z"
            fill="#FFE08C"
            opacity="0"
          />
        </g>
      </g>
    </svg>
  )
})
