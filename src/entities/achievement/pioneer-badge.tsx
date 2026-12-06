import { useId } from 'react'
import { cn } from '@/shared/lib/utils'
import './pioneer-badge.css'

export function PioneerBadge({
  compact = false,
  inline = false,
  recent = false,
}: {
  compact?: boolean
  inline?: boolean
  recent?: boolean
}) {
  const id = useId()
  const color = (name: string) => 'url(#' + id + '-' + name + ')'
  const shield =
    'M60 7C46 16 28 22 12 25v29c0 26 15 45 48 62 33-17 48-36 48-62V25C92 22 74 16 60 7Z'
  return (
    <svg
      viewBox="0 0 120 122"
      aria-hidden="true"
      focusable="false"
      className={cn(
        'pioneer-badge shrink-0',
        inline
          ? 'inline-block size-[1em] align-[-.08em]'
          : compact
            ? 'size-10'
            : 'size-24',
      )}
      data-animated={(!compact && !inline) || undefined}
      data-recent={recent || undefined}
    >
      <defs>
        <linearGradient id={id + '-gold'} x2=".92" y2="1">
          <stop stopColor="#fff0b0" />
          <stop offset=".36" stopColor="#e9b64b" />
          <stop offset=".61" stopColor="#ffde82" />
          <stop offset="1" stopColor="#ad711d" />
        </linearGradient>
        <radialGradient id={id + '-purple'} cx=".48" cy=".35" r=".72">
          <stop stopColor="#6835ad" />
          <stop offset="1" stopColor="#261440" />
        </radialGradient>
        <clipPath id={id + '-trim'}>
          <path d={shield} />
        </clipPath>
        <linearGradient id={id + '-gleam'}>
          <stop stopColor="#fff0b0" stopOpacity="0" />
          <stop offset=".5" stopColor="#fff0b0" stopOpacity=".4" />
          <stop offset="1" stopColor="#fff0b0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={shield}
        fill={color('purple')}
        stroke={color('gold')}
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d={shield}
        fill="none"
        stroke="#ffe0a0"
        strokeOpacity=".5"
        strokeWidth="1"
      />
      <g className="pioneer-stars">
        <path
          d="M104 15q7-1 8-8 1 7 8 8-7 1-8 8-1-7-8-8Z"
          fill="#ead4ff"
          transform="translate(-231.2 7) scale(2.6)"
        />
        <path
          d="m31 53 2 4 4 2-4 2-2 4-2-4-4-2 4-2Zm58-12 1.5 3.5L94 46l-3.5 1.5L89 51l-1.5-3.5L84 46l3.5-1.5Z"
          fill="#f3c970"
        />
      </g>
      <text
        x="60"
        y="88"
        textAnchor="middle"
        fill="#ffdc82"
        fontSize="18"
        fontWeight="800"
        letterSpacing="2"
      >
        2026
      </text>
      {!compact && (
        <g clipPath={color('trim')}>
          <path
            className="pioneer-gleam"
            d="M-25 122 42 0h25L0 122Z"
            fill={color('gleam')}
          />
        </g>
      )}
    </svg>
  )
}
