import { Pool } from 'pg'

if (process.env.GUEST_CLEANUP_ENABLED !== 'true') {
  console.log('Очистка гостевых аккаунтов отключена.')
} else {
  try {
    const url = URL.parse(process.env.GUEST_CLEANUP_DATABASE_URL ?? '')
    if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) ||
      (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
        (url.searchParams.get('sslmode') !== 'verify-full' ||
          process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'))) {
      throw new Error('Invalid cleanup connection')
    }
    const pool = new Pool({
      connectionString: url.href,
      max: 1,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 20_000,
    })
    try {
      const batch = 100
      let total = 0
      for (let run = 0; run < 20; run++) {
        const { rows } = await pool.query<{ removed: number }>(
          'select app_private.cleanup_expired_guests($1) as removed', [batch],
        )
        const removed = rows[0]?.removed
        if (removed === undefined || !Number.isInteger(removed) || removed < 0 || removed > batch)
          throw new Error('Invalid cleanup result')
        total += removed
        if (removed < batch) break
      }
      console.log('Удалено истёкших гостевых аккаунтов: ' + total)
    } finally {
      await pool.end()
    }
  } catch {
    console.error('Очистка гостевых аккаунтов не завершилась. Проверь доступ к БД и журнал задания.')
    process.exitCode = 1
  }
}
