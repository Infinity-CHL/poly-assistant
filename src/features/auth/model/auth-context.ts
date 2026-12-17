import { createContext, useContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { Database } from '@/shared/api/database.types'
import type { createSocialAuth } from '../api/social-auth'
import type { createAuthService } from '../api/service'

export type Profile = Database['public']['Tables']['profiles']['Row']

export interface AuthContext extends ReturnType<typeof createAuthService> {
  user: User | null
  session: Session | null
  profile: Profile | null
  isLoading: boolean
  isAuthenticated: boolean
  isProfileLoading: boolean
  profileError: boolean
  social: ReturnType<typeof createSocialAuth> | null
  guestEnding?: boolean
  recovery: boolean
  configured: boolean
  refreshProfile: () => Promise<{ isError: boolean }>
}

export const authContext = createContext<AuthContext | null>(null)

export function useAuth() {
  const auth = useContext(authContext)
  if (!auth) throw new Error('AuthProvider отсутствует')
  return auth
}
