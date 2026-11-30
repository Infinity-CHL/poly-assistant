const minuteMs = 60_000

export function scheduleSyncInterval(value = '6') {
  const hours = Number(value)
  if (!Number.isInteger(hours) || hours < 1 || hours > 168)
    throw new Error(
      'SCHEDULE_AUTO_SYNC_INTERVAL_HOURS: допустимо от 1 до 168 часов.',
    )
  return hours * 60 * minuteMs
}

export function startScheduleAutoSync(
  syncDue: (
    intervalMs: number,
    signal: AbortSignal,
    onError: () => void,
  ) => Promise<void>,
  intervalMs: number,
  onError: () => void,
) {
  const controller = new AbortController()
  let active: Promise<void> | undefined
  function tick() {
    if (!active && !controller.signal.aborted) {
      active = syncDue(intervalMs, controller.signal, onError)
        .catch(onError)
        .finally(() => {
          active = undefined
        })
    }
  }
  tick()
  const timer = setInterval(tick, minuteMs)
  timer.unref()
  return async () => {
    clearInterval(timer)
    controller.abort()
    await active
  }
}
