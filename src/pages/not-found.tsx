import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { PageHeader } from '@/shared/ui/page-heading'
import { PolyPersona } from '@/shared/ui/poly-persona'

export default function NotFoundPage() {
  const { t: releaseT } = useTranslation('releaseUi')
  return (
    <>
      <PolyPersona size={90} state="error" className="mb-3" />
      <PageHeader
        title={releaseT("missingPage")}
        description={releaseT("checkAddress")}
      />
      <Link
        className="inline-flex min-h-11 items-center rounded-md font-semibold text-accent-foreground underline"
        to={routes.home}
      >{releaseT("goHome")}</Link>
    </>
  )
}
