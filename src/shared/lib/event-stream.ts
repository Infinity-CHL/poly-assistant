export async function* readEventData(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const frameLimit = 262_144
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        decoder.decode()
        if (buffer.trim()) throw new Error('Incomplete event stream')
        return
      }
      buffer += decoder.decode(value, { stream: true })
      let boundary = /\r?\n\r?\n/.exec(buffer)
      while (boundary) {
        if (boundary.index > frameLimit) throw new Error('Invalid event stream')
        const frame = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)
        const lines = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
        if (lines.length) yield lines.join('\n')
        boundary = /\r?\n\r?\n/.exec(buffer)
      }
      if (buffer.length > frameLimit) throw new Error('Invalid event stream')
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
