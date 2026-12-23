import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { routes } from '@/shared/config/routes'
import { ButtonLink } from '@/shared/ui/button'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { useAuth } from '../model/auth-context'
import { googleLinkingEnabled, googleOAuthEnabled } from '../model/social-config'
import { SocialAction } from './social-action'

export function SignInMethods() {
  const { t } = useTranslation('auth')
  const { social, user } = useAuth()
  const owner = user?.id
  const allowed = Boolean(social && owner && user?.is_anonymous !== true)
  const methods = useQuery({
    queryKey: ['auth-identities', owner],
    enabled: allowed,
    queryFn: () => {
      if (!social || !owner) throw new Error('Sign-in methods unavailable')
      return social.readSignInMethods(owner)
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })

  if (!allowed || !owner) return null
  return (
    <Card className="space-y-3">
      {methods.isPending ? <LoadingState label={t('checkingAccess')} /> :
        methods.isError ? <ErrorState message={t('socialMethodsError')} retry={() => void methods.refetch()} /> :
        <>
          <dl className="grid gap-3">
            <div>
              <dt className="font-medium">{t('emailAndPassword')}</dt>
              <dd className="text-sm text-muted-foreground">{t(methods.data.emailConfirmed ? 'emailConfirmedPasswordUnknown' : 'emailUnconfirmed')}</dd>
            </div>
            <div>
              <dt className="font-medium">Google</dt>
              <dd className="text-sm text-muted-foreground">{t(methods.data.google ? 'socialConnected' :
                googleOAuthEnabled ? 'socialNotConnected' : 'socialUnavailable')}</dd>
            </div>
          </dl>
          {methods.data.google ? (
            <p className="text-sm text-muted-foreground">
              {t(googleOAuthEnabled ? 'socialUnlinkUnavailable' : 'socialSignInUnavailable')}
            </p>
          ) : googleOAuthEnabled && !googleLinkingEnabled ? (
            <p className="text-sm text-muted-foreground">{t('socialLinkUnavailable')}</p>
          ) : methods.data.emailConfirmed && googleLinkingEnabled && (
            <SocialAction provider="google" intent={{ kind: 'link', owner }} />
          )}
          <ButtonLink variant="outline" to={routes.settings + '#account'}>{t('accountAccess')}</ButtonLink>
        </>}
    </Card>
  )
}
