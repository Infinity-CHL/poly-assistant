import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { origin } from './config.ts'
import { workerRevision, handleMock } from './mock-service.ts'

const directory = await mkdtemp(join(tmpdir(), 'poly-e2e-'))
const allowedEnv =
  /^(path|systemroot|windir|comspec|pathext|home|userprofile|temp|tmp|tmpdir|localappdata|appdata|number_of_processors)$/i
try {
  const built = spawnSync(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'build',
      '--config',
      'tests/e2e/vite.config.ts',
      '--mode',
      'e2e',
      '--outDir',
      directory,
      '--emptyOutDir',
    ],
    {
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([key]) => allowedEnv.test(key)),
        ),
        ASSISTANT_PORT: '8787',
        VITE_SUPABASE_URL: origin,
        VITE_ASSISTANT_API_URL: '',
        VITE_STAFF_CONSOLE_ENABLED: 'true',
        VITE_PIONEER_ENABLED:
          process.env.QA_PIONEER === 'true' ? 'true' : 'false',
        VITE_GROUP_DRAFTS_ENABLED:
          process.env.QA_PRODUCT_FIXTURES === 'true' ? 'true' : 'false',
        VITE_PRODUCT_MEASUREMENT_ENABLED:
          process.env.QA_PRODUCT_FIXTURES === 'true' ? 'true' : 'false',
        VITE_PRODUCT_FEEDBACK_ENABLED:
          process.env.QA_PRODUCT_FIXTURES === 'true' ? 'true' : 'false',
        VITE_WEB_PUSH_ENABLED: 'true',
        VITE_WEB_PUSH_PUBLIC_KEY: Buffer.concat([
          Buffer.from([4]),
          Buffer.alloc(64),
        ]).toString('base64url'),
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_poly_fixture_only',
      },
      stdio: 'inherit',
    },
  )
  if (built.status !== 0) throw new Error('E2E build failed')

  const mime: Record<string, string> = {
    html: 'text/html; charset=utf-8',
    js: 'text/javascript',
    css: 'text/css',
    svg: 'image/svg+xml',
    png: 'image/png',
    woff2: 'font/woff2',
    webmanifest: 'application/manifest+json',
  }
  const { routes } = JSON.parse(await readFile('vercel.json', 'utf8'))
  const securityHeaders = routes[0].headers
  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', origin)
      if (await handleMock(request, response, url)) return
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405).end()
        return
      }
      const path = resolve(directory, '.' + decodeURIComponent(url.pathname))
      if (path !== directory && !path.startsWith(directory + sep)) {
        response.writeHead(404).end()
        return
      }
      const extension = url.pathname
        .split('/')
        .at(-1)
        ?.split('.')
        .slice(1)
        .at(-1)
      const file = extension ? path : join(directory, 'index.html')
      const data = await readFile(file).catch(() => undefined)
      if (!data) {
        response.writeHead(404).end()
        return
      }
      response
        .writeHead(200, {
          ...securityHeaders,
          'Content-Type':
            mime[extension ?? 'html'] ?? 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        .end(
          request.method === 'HEAD'
            ? undefined
            : url.pathname === '/sw.js'
              ? Buffer.concat([
                  data,
                  Buffer.from('\n// QA revision ' + workerRevision(request)),
                ])
              : data,
        )
    })().catch(() => {
      if (!response.headersSent)
        response.writeHead(500).end('Invalid QA fixture request')
      else response.destroy()
    })
  })
  const { port, hostname } = new URL(origin)
  server.listen(Number(port), hostname)
  await new Promise<void>((done) => {
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.once(signal, () => {
        server.closeAllConnections()
        server.close(() => done())
      })
    }
  })
} finally {
  await rm(directory, { recursive: true, force: true, maxRetries: 3 })
}
