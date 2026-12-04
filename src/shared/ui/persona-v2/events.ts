import type { PersonaV2State } from './poses.ts'

export const personaEvents = {
  signedIn: 'greeting', voiceFocused: 'attention', microphoneActive: 'listening',
  requestStarted: 'thinking', chunkReceived: 'responding', speechStarted: 'speaking',
  speechPaused: 'paused', speechEnded: 'idle', responseFinished: 'idle',
  taskCreated: 'success', taskCompleted: 'celebration', failed: 'error',
  offline: 'offline', online: 'reconnecting', interrupted: 'interrupted',
  rested: 'sleeping', resumed: 'waking',
} as const satisfies Record<string, PersonaV2State>
export type PersonaEvent = keyof typeof personaEvents

export function personaStateForEvent(state: PersonaV2State, event: PersonaEvent): PersonaV2State {
  return state === 'offline' && event !== 'online' ? state : personaEvents[event]
}
