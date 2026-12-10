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
console.log(JSON.stringify({ assets: rows, totalBytes: rows.reduce((total, row) => total + row.bytes, 0), totalGzipBytes: rows.reduce((total, row) => total + row.gzip, 0) }, null, 2))
