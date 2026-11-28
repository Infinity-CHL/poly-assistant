import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { PageHeader } from '@/shared/ui/page-heading'
import { PolyPersona } from '@/shared/ui/poly-persona'

export default function NotFoundPage() {
  return (
    <>
      <PolyPersona size={90} state="offline" className="mb-3" />
      <PageHeader
        title="Страница не найдена"
        description="Проверь адрес или вернись на главную."
      />
      <Link
        className="inline-flex min-h-11 items-center rounded-md font-semibold text-accent-foreground underline"
        to={routes.home}
      >
        На главную
      </Link>
    </>
  )
}
