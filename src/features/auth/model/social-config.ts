// Normal production builds cannot activate OAuth while the server-side policy is pending.
export const googleOAuthEnabled = import.meta.env.VITE_GOOGLE_OAUTH_ENABLED === 'true' &&
  (import.meta.env.DEV || import.meta.env.MODE === 'oauth-preview')
