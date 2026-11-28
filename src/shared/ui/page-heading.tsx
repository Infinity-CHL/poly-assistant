import type { ReactNode } from 'react'

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-h1 font-semibold tracking-tight wrap-anywhere">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-prose text-muted-foreground wrap-anywhere">
            {description}
          </p>
        )}
      </div>
      {action}
    </header>
  )
}

export function SectionHeader({
  title,
  action,
}: {
  title: string
  action?: ReactNode
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
      <h2 className="text-h2 font-semibold tracking-tight">{title}</h2>
      {action}
    </div>
  )
}

export function PageHeading({
  title,
  children,
  description,
}: {
  title: string
  children: ReactNode
  description?: string
}) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="min-w-0 space-y-4 wrap-anywhere">{children}</div>
    </>
  )
}
