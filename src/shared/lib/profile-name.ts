import {
  profileNameLetters,
  profileNameMarks,
} from './profile-name-characters.ts'

export const profileNameLimit = 120
export const profileNameMessage =
  'Введите имя до 120 символов. Можно использовать буквы, пробелы, дефисы и апострофы. Служебные имена недоступны.'

function characterSet(ranges: string) {
  const pattern = ranges.split(' ').map((range) =>
    range
      .split('-')
      .map((point) => '\\u{' + point + '}')
      .join('-'),
  )
  return new RegExp('^[' + pattern.join('') + ']$', 'u')
}

const letters = characterSet(profileNameLetters)
const marks = characterSet(profileNameMarks)
const spaces = /[ \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/gu
const separator = /^[ '’-]$/u
const roleWords = new Set([
  'admin',
  'administrator',
  'moderator',
  'root',
  'system',
  'superuser',
  'админ',
  'администратор',
  'модератор',
  'система',
])
const officialNames = new Set([
  'поли',
  'poly',
  'poli',
  'polyai',
  'polyassistant',
  'полиassistant',
  'polyассистент',
  'полиассистент',
  'официальныйассистент',
  'службаподдержки',
  'поддержкаполи',
  'командаполи',
])
const lookalikes = 'асероухікмтвн'
const latinEquivalents = 'acepoyxikmtbh'

export function normalizeProfileName(value: string) {
  // Bound work before normalization, then count Unicode code points in the result.
  if (value.length > 1920 || [...value].length > 960) return null
  const name = value
    .normalize('NFC')
    .replace(spaces, ' ')
    .replace(/^ | $/g, '')
    .replace(/[‐‑]/gu, '-')
    .replace(/[‘ʼ]/gu, '’')
  if (!name || [...name].length > profileNameLimit) return null

  let insideWord = false
  for (const point of name) {
    if (separator.test(point)) {
      if (!insideWord) return null
      insideWord = false
    } else if (letters.test(point)) {
      insideWord = true
    } else if (!insideWord || !marks.test(point)) {
      return null
    }
  }
  if (!insideWord) return null

  const identity = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’-]/g, '')
  const firstWord = identity.split(' ', 1)[0]!
  const compact = identity.replaceAll(' ', '')
  const fold = (text: string) =>
    text.replace(
      /[асероухікмтвн]/gu,
      (point) => latinEquivalents[lookalikes.indexOf(point)]!,
    )
  if (
    roleWords.has(firstWord) ||
    roleWords.has(fold(firstWord)) ||
    roleWords.has(compact) ||
    roleWords.has(fold(compact)) ||
    officialNames.has(compact) ||
    officialNames.has(fold(compact))
  )
    return null
  return name
}
