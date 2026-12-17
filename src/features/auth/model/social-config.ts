import { googlePolicy } from './social-policy'

const policy = googlePolicy({
  origin: window.location.origin,
  backend: import.meta.env.VITE_SUPABASE_URL,
  mode: import.meta.env.MODE,
  deployment: __OAUTH_DEPLOYMENT__,
  approved: __OAUTH_ACCEPTED__,
  enabled: import.meta.env.VITE_GOOGLE_OAUTH_ENABLED,
  previewOrigin: import.meta.env.VITE_GOOGLE_PREVIEW_ORIGIN,
  manual: import.meta.env.VITE_GOOGLE_MANUAL_LINKING_ENABLED,
})

export const googleOAuthEnabled = policy.signIn
export const googleLinkingEnabled = policy.link
