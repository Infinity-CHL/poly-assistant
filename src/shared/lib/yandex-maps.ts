export function yandexMapsLink(address: string, route = false) {
  const url = new URL('https://yandex.ru/maps/')
  if (route) {
    url.searchParams.set('mode', 'routes')
    url.searchParams.set('rtext', '~' + address)
  } else {
    url.searchParams.set('text', address)
  }
  return url.href
}
