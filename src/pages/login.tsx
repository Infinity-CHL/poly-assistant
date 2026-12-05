import { Link } from 'react-router'
import { routes } from '@/shared/config/routes'
import { CredentialsForm } from '@/features/auth'

export default function AccountPage() {
  return (
    <>
      <CredentialsForm mode="login" />
      <Link
        to={routes.welcome}
        className="mx-auto mt-3 flex min-h-11 w-fit items-center rounded-md px-2 text-sm font-semibold text-accent-foreground"
      >
        О приложении Поли
      </Link>
    </>
  )
}
