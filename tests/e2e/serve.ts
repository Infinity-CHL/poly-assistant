import { spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { generateSW } from 'workbox-build'
import { origin } from './config.ts'
import { nextVersion } from './data.ts'
import { useSecondBuild, workerRevision, handleMock } from './mock-service.ts'
import { widget } from './turnstile-fixture.ts'

const directory = await mkdtemp(join(tmpdir(), 'poly-e2e-'))
const allowedEnv =
  /^(path|systemroot|windir|comspec|pathext|home|userprofile|temp|tmp|tmpdir|localappdata|appdata|number_of_processors)$/i
const captchaUpgrade = process.env.QA_CAPTCHA_UPGRADE === 'true'
const secondBuild = captchaUpgrade || process.env.QA_TWO_BUILDS === 'true' ? join(directory, 'release-b') : undefined
function build(output: string, version?: string, captcha = process.env.QA_TURNSTILE === 'true') {
  const built = spawnSync(
    process.execPath,
    [
      'node_modules/vite/bin/vite.js',
      'build',
      '--config',
      'tests/e2e/vite.config.ts',
      '--mode',
      process.env.QA_SOCIAL_AUTH === 'true' ? 'oauth-preview' : 'e2e',
      '--outDir',
      output,
      '--emptyOutDir',
    ],
    {
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([key]) => allowedEnv.test(key)),
        ),
        QA_BUILD_VERSION: version,
        QA_CAPTCHA_UPGRADE: captchaUpgrade ? 'true' : '',
        ASSISTANT_PORT: '8787',
        VITE_SUPABASE_URL: origin,
        VITE_GOOGLE_OAUTH_ENABLED: process.env.QA_SOCIAL_AUTH,
        VITE_GOOGLE_MANUAL_LINKING_ENABLED: process.env.QA_SOCIAL_LINKING === 'false' ? 'false' : 'true',
        VITE_TURNSTILE_SITE_KEY: captcha
          ? '1x00000000000000000000AA'
          : '',
        VITE_GUEST_DEMO_ENABLED: captcha && !captchaUpgrade ? 'true' : 'false',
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
}
try {
  build(directory, undefined, !captchaUpgrade && process.env.QA_TURNSTILE === 'true')
  if (captchaUpgrade) {
    // The deployed legacy worker precaches the old app and handles /login
    // with an unconditional cached shell, and knows no upgrade protocol.
    await generateSW({
      globDirectory: directory,
      swDest: join(directory, 'sw.js'),
      globPatterns: ['index.html', 'assets/**/*.{js,css,woff2,svg}', 'icons/*.{png,svg}'],
      navigateFallback: 'index.html',
      navigateFallbackDenylist: [
        /^\/(?:api|auth|rest|storage|functions|assets|icons)(?:\/|$)/,
        /\/[^/]+\.[^/]+$/,
      ],
    })
  }
  if (secondBuild) build(secondBuild, captchaUpgrade ? undefined : nextVersion, captchaUpgrade || process.env.QA_TURNSTILE === 'true')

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
      if (captchaUpgrade && url.pathname === '/__qa/turnstile.js' && request.method === 'GET') {
        response.writeHead(200, {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        }).end(widget)
        return
      }
      if (await handleMock(request, response, url)) return
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405).end()
        return
      }
      const activeDirectory = secondBuild && useSecondBuild(request) ? secondBuild : directory
      const path = resolve(activeDirectory, '.' + decodeURIComponent(url.pathname))
      if (path !== activeDirectory && !path.startsWith(activeDirectory + sep)) {
        response.writeHead(404).end()
        return
      }
      const extension = url.pathname
        .split('/')
        .at(-1)
        ?.split('.')
        .slice(1)
        .at(-1)
      const file = extension ? path : join(activeDirectory, 'index.html')
      const data = await readFile(file).catch(() =>
        activeDirectory !== directory && url.pathname.startsWith('/assets/')
          ? readFile(join(directory, 'assets', path.split(sep).at(-1) ?? '')).catch(() => undefined)
          : undefined,
      )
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
