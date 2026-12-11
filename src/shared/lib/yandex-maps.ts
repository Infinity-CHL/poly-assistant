import { universityCampuses } from './campus-directory.ts'

const addressKey = (value: string) => value.normalize('NFKC').toLowerCase().replaceAll('ё', 'е')
  .match(/[\p{L}\p{N}]+/gu)?.filter((token) => !['москва', 'ул', 'улица', 'д', 'дом'].includes(token)).join(' ')

export function yandexMapsLink(address: string, route?: false): string
export function yandexMapsLink(address: string, route: boolean): string | undefined
export function yandexMapsLink(address: string, route = false) {
  const url = new URL('https://yandex.ru/maps/')
  if (route) {
    const key = addressKey(address)
    const campus = universityCampuses.find((item) => item.point === address || (key && addressKey(item.address) === key))
    if (!campus) return undefined
    url.searchParams.set('mode', 'routes')
    url.searchParams.set('rtext', '~' + campus.point)
    url.searchParams.set('rtt', 'mt')
  } else {
    url.searchParams.set('text', address)
  }
  return url.href
}
