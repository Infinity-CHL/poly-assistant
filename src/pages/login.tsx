import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { PageHeading } from '@/shared/ui/page-heading'

export default function LoginPage() {
  return (
    <PageHeading title="Вход">
      <p>Вход в аккаунт появится после подключения авторизации.</p>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
        <li>
          <Link
            className="inline-flex min-h-11 items-center underline"
            to={routes.register}
          >
            Регистрация
          </Link>
        </li>
      </ul>
    </PageHeading>
  )
}
