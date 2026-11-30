export type ReleaseOperations = {
  inspect: () => Promise<void>
  stageFrontend: () => Promise<string>
  migrate: () => Promise<string[]>
  deployBackend: () => Promise<string>
  compatibility: (deployment: string) => Promise<void>
  promote: (deployment: string) => Promise<void>
  smoke: () => Promise<void>
  githubRelease: () => Promise<string>
  publishNotice: () => Promise<void>
}

export async function runRelease(
  ops: ReleaseOperations,
  log: (stage: string, state: string) => void,
) {
  async function step<T>(
    name: string,
    run: () => Promise<T>,
    summary: (result: T) => string = () => 'OK',
  ) {
    log(name, 'В процессе')
    try {
      const result = await run()
      log(name, summary(result))
      return result
    } catch (error) {
      log(name, 'Ошибка')
      throw new Error(
        name +
          ': ' +
          (error instanceof Error ? error.message : 'неизвестная ошибка'),
        { cause: error },
      )
    }
  }

  await step('Проверка SHA и версии', ops.inspect)
  const frontend = await step(
    'Vercel staging',
    ops.stageFrontend,
    (value) => value,
  )
  await step(
    'Supabase',
    ops.migrate,
    (files) => files.join(', ') || 'Схема актуальна',
  )
  await step('Render', ops.deployBackend, (value) => value)
  await step('Совместимость frontend и backend', () =>
    ops.compatibility(frontend),
  )
  await step(
    'Продвижение Vercel',
    () => ops.promote(frontend),
    () => 'https://hey-poli.vercel.app',
  )
  await step('Production smoke', ops.smoke)
  await step('GitHub Release и тег', ops.githubRelease, (value) => value)
  await step('Уведомление пользователям', ops.publishNotice)
}
