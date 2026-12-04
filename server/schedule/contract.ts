export type ScheduleMode = 'regular' | 'session'
export type Provenance = 'approved' | 'fixture'

export interface Scope {
  group: string
  mode: ScheduleMode
  periodStart: string
  periodEnd: string
}

export interface Reading {
  provenance: Provenance
  payload: unknown
}

export interface ScheduleSource {
  provenance: Provenance
  read(scope: Pick<Scope, 'group' | 'mode'>): Promise<Reading>
}

export class ScheduleError extends Error {
  readonly code: string

  readonly retryAt?: number

  constructor(code: string, retryAt?: number) {
    super(code)
    this.code = code
    this.retryAt = retryAt
  }
}

export function requireSchedule(
  condition: unknown,
  code: string,
): asserts condition {
  if (!condition) throw new ScheduleError(code)
}

export function object(
  value: unknown,
  code = 'invalid_structure',
): Record<string, unknown> {
  requireSchedule(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    code,
  )
  return value as Record<string, unknown>
}

export function list(value: unknown): unknown[] {
  requireSchedule(Array.isArray(value), 'invalid_structure')
  return value
}

export function string(value: unknown, max = 500): string {
  requireSchedule(
    typeof value === 'string' && value.length <= max,
    'invalid_structure',
  )
  return value
}

export function groupCode(value: unknown): string {
  const code = string(value, 32)
  requireSchedule(
    /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+$/u.test(code),
    'invalid_group',
  )
  return code
}

export function scheduleMode(value: unknown): ScheduleMode {
  requireSchedule(value === 'regular' || value === 'session', 'invalid_mode')
  return value
}
