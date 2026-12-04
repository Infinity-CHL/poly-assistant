import { Pool } from 'pg'

export function createSchedulePool(connectionString: string | undefined) {
  const url = URL.parse(connectionString ?? '')
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      (url.searchParams.get('sslmode') !== 'verify-full' ||
        process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'))
  ) {
    throw new Error('Некорректная строка подключения расписания.')
  }
  const pool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 20_000,
  })
  pool.on('error', () =>
    console.error('Потеряно соединение импорта расписания.'),
  )
  return pool
}
