type DataApiError = { message: string; code: string }

export function dataApiError(error: DataApiError, status: number) {
  return Object.assign(new Error(error.message), { code: error.code, status })
}

export function isAccessError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  return ('status' in error && (error.status === 401 || error.status === 403)) ||
    ('code' in error && ['42501', 'PGRST301', 'PGRST302', 'PGRST303'].includes(String(error.code)))
}

export function readableQueryData<T>({ data, error }: { data: T | undefined; error: unknown }) {
  return isAccessError(error) ? undefined : data
}

export function isTemporaryQueryError(error: unknown) {
  if (!error || typeof error !== 'object' || isAccessError(error)) return false
  if ('status' in error && error.status !== 0) {
    return [408, 500, 502, 503, 504, 520, 522, 524].includes(Number(error.status))
  }
  if (!('message' in error) || typeof error.message !== 'string') return false
  const message = error.message
  if (/abort|cancel/i.test(message)) return false
  return /failed to fetch|fetch failed|network\s?error|load failed|http2_ping_failed|connection reset|terminated|timeout/i.test(message)
}

export function shouldRetryQuery(failureCount: number, error: unknown) {
  return failureCount < 2 && isTemporaryQueryError(error)
}

export function queryErrorMessage(error: unknown, fallback: string, hasCachedData = false, language: 'ru' | 'en' = 'ru') {
  if (language === 'en') {
    if (isAccessError(error)) return 'Access denied. Check that you are signed in.'
    if (!isTemporaryQueryError(error)) return fallback
    return hasCachedData
      ? 'Connection lost. Showing the last loaded data.'
      : 'Connection lost. Check your connection and try again.'
  }
  if (isAccessError(error)) return 'Нет доступа к данным. Проверь, выполнен ли вход.'
  if (!isTemporaryQueryError(error)) return fallback
  return hasCachedData
    ? 'Связь с сервером прервалась. Показаны последние загруженные данные.'
    : 'Связь с сервером прервалась. Проверь подключение и повтори попытку.'
}
