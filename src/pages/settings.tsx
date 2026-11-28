import { PageHeader } from '@/shared/ui/page-heading'
import { Card } from '@/shared/ui/surfaces'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Настройки"
        description="Выбери оформление для этого браузера."
      />
      <Card className="max-w-md">
        <ThemeSwitcher />
      </Card>
      <a
        href="/licenses/third-party.txt"
        className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-accent-foreground underline underline-offset-4"
      >
        Лицензии оформления
      </a>
    </>
  )
}
