import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { PageHeading } from '@/shared/ui/page-heading'

export default function HomePage() {
  return (
    <PageHeading title="Главная">
      <p>
        Расписание, учебные задачи и университетские сервисы в одном приложении.
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
        <li>
          <Link
            className="inline-flex min-h-11 items-center underline"
            to={routes.login}
          >
            Войти
          </Link>
        </li>
        <li>
          <Link
            className="inline-flex min-h-11 items-center underline"
            to={routes.register}
          >
            Зарегистрироваться
          </Link>
        </li>
        <li>
          <Link
            className="inline-flex min-h-11 items-center underline"
            to={routes.onboarding}
          >
            Знакомство с приложением
          </Link>
        </li>
      </ul>
    </PageHeading>
  )
}
