import type { ReactNode } from 'react'

export function PageHeading({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <>
      <h1 className="text-2xl font-semibold break-words">{title}</h1>
      <div className="mt-3 text-muted-foreground wrap-anywhere">{children}</div>
    </>
  )
}
