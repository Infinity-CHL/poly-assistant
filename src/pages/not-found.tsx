import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { PageHeading } from '@/shared/ui/page-heading'

export default function NotFoundPage() {
  return (
    <PageHeading title="Страница не найдена">
      <p>Проверьте адрес или вернитесь на главную.</p>
      <Link
        className="mt-4 inline-flex min-h-11 items-center underline"
        to={routes.home}
      >
        На главную
      </Link>
    </PageHeading>
  )
}
