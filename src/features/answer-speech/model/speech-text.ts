export function speechChunks(markdown: string) {
  const text = markdown
    .replace(/(^|\n)\s*\x60{3,}[\s\S]*?(?:\n\s*\x60{3,}(?=\r?\n|$)|$)/g, '$1')
    .replace(/!?\[([^\]\n]+)\]\([^\n)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s<>]+/g, '')
    .replace(/^\s{0,3}(?:[#>*+-]+\s+|\d+\.\s+)/gm, '')
    .replace(/[*_\x60~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return (text.match(/.{1,180}(?:\s|$)|.{1,180}/gu) ?? [])
    .map((chunk) => chunk.trim())
    .filter(Boolean)
}
