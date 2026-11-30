export function assistantApiOrigin(value?: string) {
  const input = value?.trim()
  if (!input) return undefined
  const url = URL.parse(input)
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.href !== url.origin + '/' ||
    url.hostname.includes('*')
  ) {
    throw new Error('VITE_ASSISTANT_API_URL должен быть точным HTTPS origin.')
  }
  return url.origin
}
