import { createContext } from 'react'
import type { PersonaGaze, PersonaState } from '@/shared/ui/poly-persona'

export interface AuthPersonaCue {
  state: PersonaState
  gaze?: PersonaGaze
}

export const authPersonaContext = createContext<
  ((cue: AuthPersonaCue) => void) | null
>(null)
