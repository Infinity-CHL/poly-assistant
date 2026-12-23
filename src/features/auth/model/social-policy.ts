const production = 'https://hey-poli.vercel.app'
const hosted = 'https://hstvofipasoatdcechdq.supabase.co'
const loopback = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/

// Controls availability only. Auth and the database must enforce the identity policy.
export function googlePolicy(config: {
  origin: string
  backend?: string
  mode: string
  deployment: string
  enabled?: string
  previewOrigin?: string
  approved: boolean
  manual?: string
}) {
  const { origin, mode, deployment, previewOrigin } = config
  const backend = config.backend?.trim().replace(/\/$/, '') ?? ''
  const local = !deployment && (mode === 'development' || mode === 'oauth-preview') &&
    loopback.test(origin) && loopback.test(backend)
  const preview = deployment === 'preview' && mode === 'oauth-preview' &&
    origin === previewOrigin && origin !== production && /^https:\/\/[a-z0-9.-]+$/.test(origin) &&
    backend !== hosted && /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(backend)
  const live = deployment === 'production' && mode === 'production' &&
    config.approved && origin === production && backend === hosted
  const signIn = config.enabled === 'true' && (local || preview || live)
  return { signIn, link: signIn && local && config.manual === 'true' }
}
