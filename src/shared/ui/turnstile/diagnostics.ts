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

export function reportTurnstileIssue(issue: Issue, code?: unknown) {
  console.warn('[Poly Turnstile]', issue, turnstileErrorCode(code))
}
