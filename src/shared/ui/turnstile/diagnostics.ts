type Issue =
  | 'script-load'
  | 'script-timeout'
  | 'script-api'
  | 'widget-render'
  | 'widget-error'
  | 'widget-timeout'
  | 'widget-unsupported'

const known = new Set([
  '110100', '110110', '110200', '110600', '110620',
  '200100', '200500', '400020', '400021', '400070',
])

export function turnstileErrorCode(value: unknown): string {
  if (typeof value !== 'string') return 'unknown'
  if (known.has(value)) return value
  if (/^(?:300|600)\d{3}$/.test(value)) return value.slice(0, 3) + '*'
  return 'unknown'
}

export function turnstileFailure(value: unknown) {
  const code = turnstileErrorCode(value)
  if (code === '110600' || code === '110620') return { status: 'timeout', automatic: false } as const
  if (code === '200100') return { status: 'clock', automatic: false } as const
  if (['110100', '110110', '110200', '400020', '400021', '400070'].includes(code))
    return { status: 'configuration', automatic: false } as const
  return { status: 'error', automatic: code === '300*' || code === '600*' } as const
}

export function reportTurnstileIssue(issue: Issue, code?: unknown) {
  console.warn('[Poly Turnstile]', issue, turnstileErrorCode(code))
}
