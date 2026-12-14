import { moscowDay } from './student-date.ts'

// The URL is absent in live Today mode; explicitly selected historical or future dates stay pinned.
export function scheduleDateParam(day: string, now = new Date()): string | null {
  return day === moscowDay(now) ? null : day
}

// Align the shared clock with calendar boundaries, including Moscow midnight.
export function nextMinuteDelay(now: number): number {
  return 60_000 - (now % 60_000) + 10
}
