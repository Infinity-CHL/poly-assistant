import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

function files(path) {
  return readdirSync(path).flatMap(name => {
    const file = join(path, name)
    return statSync(file).isDirectory() ? files(file) : [file]
  })
}
const rows = files('dist/assets').filter(path => /\.(js|css)$/.test(path)).map(path => {
  const data = readFileSync(path)
  return { path, bytes: data.length, gzip: gzipSync(data).length }
}).sort((a, b) => b.bytes - a.bytes)
const html = readFileSync('dist/index.html', 'utf8')
const referenced = new Set([...html.matchAll(/(?:src|href)=["'](?:\.\/|\/)?(assets\/[^"'?#]+)["']/g)].map((match) => match[1]))
const entryAssets = rows.filter(({ path }) => referenced.has(path.replaceAll('\\', '/').replace(/^dist\//, '')))
const size = (assets) => ({
  bytes: assets.reduce((total, row) => total + row.bytes, 0),
  gzipBytes: assets.reduce((total, row) => total + row.gzip, 0),
})
const total = size(rows)
console.log(JSON.stringify({
  assets: rows,
  totalBytes: total.bytes,
  totalGzipBytes: total.gzipBytes,
  htmlEntryAndPreload: { assets: entryAssets, ...size(entryAssets) },
  largestJavaScript: rows.find(({ path }) => path.endsWith('.js')) ?? null,
}, null, 2))
