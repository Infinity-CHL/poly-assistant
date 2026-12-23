import releaseCandidate from '../../releases/candidate.json' with { type: 'json' }
import { createHash, randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { TaskAction } from '../../src/shared/lib/task-action.ts'
import {
  accountForEmail,
  accountForToken,
  initialTables,
  lesson,
  mockRelease,
  otp,
  sessionFor,
  task,
  type Account,
  type Row,
} from './data.ts'

type Scenario = ReturnType<typeof newScenario>
function newScenario() {
  return {
    tables: initialTables(),
    photos: new Map<string, Buffer>(),
    pendingEmail: null as string | null,
    guestStart: null as number | null,
    oauthResult: null as string | null,
    oauthAccount: 'first' as Account,
    oauthChallenge: '',
    oauthLinked: new Set<Account>(),
    oauthExchanges: 0,
    profiles: 0,
    taskWrites: 0,
    assistantCalls: 0,
    historyReads: 0,
    decisions: 0,
    sw: 0,
    secondBuild: false,
    captchaPasswordChecks: [] as boolean[],
    holdWorker: false,
    buildChecks: 0,
    pioneer: null as { serial: number; awarded_at: string; displayed: boolean } | null,
    pendingChat: null as (() => void) | null,
    failedTask: false,
    failedPhoto: false,
    failedSchedule: false,
    ai: 'ok',
    release: false,
    action: null as TaskAction | null,
    proposals: new Map<
      string,
      { owner: string; chat: string; answer: string; phase: TaskAction }
    >(),
  }
}
const scenarios = new Map<string, Scenario>()

function scenario(request: IncomingMessage) {
  const explicit = request.headers['x-poly-qa']
  const id =
    typeof explicit === 'string'
      ? explicit
      : /(?:^|;\s*)poly_qa=([a-f0-9-]{36})(?:;|$)/.exec(
          request.headers.cookie ?? '',
        )?.[1]
  return id ? scenarios.get(id) : undefined
}

export function useSecondBuild(request: IncomingMessage) {
  return scenario(request)?.secondBuild === true
}

export function workerRevision(request: IncomingMessage) {
  return scenario(request)?.sw ?? 0
}

async function bytes(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk)
    size += buffer.length
    if (size > 2_000_000) throw new RangeError('QA body too large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks)
}

async function payload(request: IncomingMessage): Promise<Row> {
  const body = await bytes(request)
  return body.length ? JSON.parse(body.toString('utf8')) : {}
}

function send(
  response: ServerResponse,
  result: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  response
    .writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...headers,
    })
    .end(result === undefined ? undefined : JSON.stringify(result))
}

const unauthorized = (response: ServerResponse) =>
  send(
    response,
    { code: 'unauthorized', message: 'Fixture session missing' },
    401,
  )

function selectRows(rows: Row[], query: URLSearchParams) {
  let selected = rows.filter((row) =>
    [...query].every(([key, filter]) => {
      const [operator] = filter.split('.', 1)
      const value = filter.slice((operator?.length ?? -1) + 1)
      if (operator === 'eq') return String(row[key]) === value
      if (operator === 'is' && value === 'null') return row[key] == null
      if (operator === 'gte') return String(row[key]) >= value
      if (operator === 'lte') return String(row[key]) <= value
      if (operator === 'gt') return String(row[key]) > value
      if (operator === 'lt') return String(row[key]) < value
      return true
    }),
  )
  const sort = query.get('order')?.split(',')[0]?.split('.')
  if (sort?.[0]) {
    const key = sort[0]
    selected = [...selected].sort(
      (a, b) =>
        String(a[key]).localeCompare(String(b[key])) *
        (sort[1] === 'desc' ? -1 : 1),
    )
  }
  const offset = Number(query.get('offset') ?? '0')
  return selected.slice(
    offset,
    offset + Number(query.get('limit') ?? selected.length),
  )
}

function googleSession(account: Account) {
  const session = sessionFor(account)
  const sub = { first: '12345', second: '12346', new: '12347' }[account]
  return { ...session, provider_token: 'fixture-provider-credential', user: {
    ...session.user, user_metadata: { full_name: 'Демо Студент' },
    identities: [{ provider: 'google', user_id: session.user.id, identity_id: 'google-fixture-' + sub,
      id: sub, identity_data: { email: session.user.email, sub, email_verified: true } }],
  } }
}

async function auth(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  mock: Scenario,
  account?: Account,
) {
  const input =
    request.method === 'POST' || request.method === 'PUT'
      ? await payload(request)
      : {}
  const email = accountForEmail(input.email)
  switch (url.pathname) {
    case '/auth/v1/signup':
      if (email !== 'new') {
        send(response, { code: 'invalid_credentials' }, 400)
        return
      }
      mock.pendingEmail = sessionFor('new').user.email
      send(response, sessionFor('new').user)
      return
    case '/auth/v1/recover':
    case '/auth/v1/resend':
      mock.pendingEmail = typeof input.email === 'string' ? input.email : null
      send(response, {})
      return
    case '/auth/v1/verify':
      if (input.token !== otp || input.email !== mock.pendingEmail || !email) {
        send(
          response,
          { code: 'otp_expired', message: 'Fixture code invalid' },
          400,
        )
      } else {
        const session = sessionFor(email)
        send(response, {
          ...session,
          redirect_type: input.type === 'recovery' ? 'recovery' : 'signup',
        })
      }
      return
    case '/auth/v1/token': {
      const grant = url.searchParams.get('grant_type')
      if (grant === 'pkce' && process.env.QA_SOCIAL_AUTH === 'true') {
        mock.oauthExchanges++
        const challenge = typeof input.code_verifier === 'string'
          ? createHash('sha256').update(input.code_verifier).digest('base64url') : ''
        if (!mock.oauthChallenge || challenge !== mock.oauthChallenge ||
          'code=' + input.auth_code !== mock.oauthResult) {
          send(response, { code: 'bad_code_verifier' }, 400)
          return
        }
        mock.oauthChallenge = ''
        mock.oauthLinked.add(mock.oauthAccount)
        send(response, googleSession(mock.oauthAccount))
      } else if (grant === 'refresh_token') {
        const candidate =
          typeof input.refresh_token === 'string'
            ? input.refresh_token.slice(3)
            : ''
        if (
          input.refresh_token === 'qa-' + candidate &&
          ['first', 'second', 'new'].includes(candidate)
        )
          send(response, sessionFor(candidate as Account))
        else
          send(
            response,
            {
              code: 'refresh_token_not_found',
              message: 'Fixture session expired',
            },
            400,
          )
      } else if (grant === 'password' && email && input.password) {
        if (process.env.QA_CAPTCHA_UPGRADE === 'true') {
          const meta = input.gotrue_meta_security as { captcha_token?: unknown } | undefined
          const verified = meta?.captcha_token === 'fresh-repaired-token'
          mock.captchaPasswordChecks.push(verified)
          if (!verified) {
            send(response, { code: 'captcha_failed', message: 'no captcha_token found' }, 400, {
              'x-supabase-api-version': '2024-01-01',
            })
            return
          }
        }
        send(response, sessionFor(email))
      } else
        send(
          response,
          {
            code: 'invalid_credentials',
            message: 'Fixture credentials invalid',
          },
          400,
        )
      return
    }
    case '/auth/v1/user':
      if (account) send(response, mock.oauthLinked.has(account) ? googleSession(account).user : sessionFor(account).user)
      else unauthorized(response)
      return
    case '/auth/v1/logout':
      send(response, undefined, 204)
      return
    default:
      send(response, {}, 404)
  }
}

async function rest(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  mock: Scenario,
  owner?: string,
) {
  const table = url.pathname.split('/')[3] ?? ''
  if (table === 'achievement_awards' && mock.pioneer && owner === sessionFor('first').user.id) {
    const award = { edition_id: 'poly-pioneer-2026', serial: mock.pioneer.serial, awarded_at: mock.pioneer.awarded_at }
    if (url.searchParams.has('celebrated_at')) send(response, [])
    else if (url.searchParams.get('displayed') === 'eq.true') send(response, mock.pioneer.displayed ? [award] : [])
    else send(response, [award])
    return
  }
  if (table === 'rpc') {
    const rpc = url.pathname.split('/')[4]
    if (rpc === 'initialize_guest_demo' && mock.guestStart !== null && owner === sessionFor('first').user.id) {
      send(response, {
        guestId: owner, expiresAt: new Date(mock.guestStart + 86_400_000).toISOString(),
        group: 'DEMO-01', date: new Date(mock.guestStart).toISOString().slice(0, 10), lessons: [], tasks: [],
      })
      return
    }
    if (rpc === 'select_profile_badge' && mock.pioneer && owner === sessionFor('first').user.id) {
      const input = await payload(request)
      mock.pioneer.displayed = input.p_edition === 'poly-pioneer-2026'
      send(response, true)
      return
    }
    if (
      owner &&
      (rpc === 'get_admin_curator_assignments' || rpc === 'get_curator_groups')
    ) {
      send(response, { code: '42501' }, 403)
      return
    }
    send(response, owner ? 0 : { code: 'unauthorized' }, owner ? 200 : 401)
    return
  }
  const stored = mock.tables[table]
  if (!stored) {
    send(response, [], 404)
    return
  }
  const privateTables = [
    'profiles',
    'tasks',
    'notifications',
    'chats',
    'chat_messages',
    'app_release_reads',
    'achievement_awards',
  ]
  if (privateTables.includes(table) && !owner) {
    unauthorized(response)
    return
  }
  if (table === 'chat_messages' || table === 'chats') mock.historyReads++
  if (table === 'schedule_calendar' && mock.failedSchedule) {
    send(response, { code: 'upstream_unavailable' }, 503)
    return
  }
  const scoped = stored.filter((row) => {
    if (table === 'profiles') return row.id === owner
    if (table === 'notifications' && row.dismissed_at) return false
    if (table === 'chat_messages')
      return mock.tables.chats?.some(
        (chat) => chat.owner_id === owner && chat.id === row.chat_id,
      )
    return !privateTables.includes(table) || row.owner_id === owner
  })
  const rows = selectRows(scoped, url.searchParams)
  if (request.method === 'GET' || request.method === 'HEAD') {
    const single = request.headers.accept?.includes('vnd.pgrst.object')
    send(
      response,
      request.method === 'HEAD' ? undefined : single ? (rows[0] ?? null) : rows,
      200,
      {
        'Content-Range': rows.length
          ? '0-' + (rows.length - 1) + '/' + rows.length
          : '*/0',
      },
    )
    return
  }
  if (table === 'tasks' && request.method === 'POST') {
    mock.taskWrites++
    if (mock.failedTask) {
      mock.failedTask = false
      send(response, { code: 'fixture_network' }, 503)
      return
    }
    stored.push({
      ...task(randomUUID(), owner!, ''),
      ...(await payload(request)),
      owner_id: owner,
    })
    send(response, undefined, 201)
    return
  }
  if (table === 'app_release_reads' && request.method === 'POST') {
    const input = await payload(request)
    for (const row of Array.isArray(input) ? input : [input]) stored.push({ ...row, owner_id: owner })
    send(response, undefined, 201)
    return
  }
  if (
    request.method === 'PATCH' &&
    ['profiles', 'tasks', 'chats', 'notifications'].includes(table)
  ) {
    if (table === 'profiles') mock.profiles++
    const change = await payload(request)
    for (const row of rows) Object.assign(row, change)
    send(
      response,
      request.headers.accept?.includes('vnd.pgrst.object')
        ? (rows[0] ?? null)
        : rows,
    )
    return
  }
  if (request.method === 'DELETE' && ['tasks', 'chats'].includes(table)) {
    mock.tables[table] = stored.filter((row) => !rows.includes(row))
    send(
      response,
      request.headers.accept?.includes('vnd.pgrst.object')
        ? (rows[0] ?? null)
        : rows,
    )
    return
  }
  send(response, { code: 'not_allowed' }, 405)
}

async function storage(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  mock: Scenario,
  owner?: string,
) {
  if (!owner) {
    unauthorized(response)
    return
  }
  const match = /\/profile-avatars(?:\/(.+))?$/.exec(url.pathname)
  if (!match) {
    send(response, {}, 404)
    return
  }
  const key = match[1]
  if (request.method === 'DELETE') {
    const { prefixes } = await payload(request)
    if (Array.isArray(prefixes))
      for (const path of prefixes)
        if (typeof path === 'string' && path.startsWith(owner + '/'))
          mock.photos.delete(path)
    send(response, [])
  } else if (!key?.startsWith(owner + '/')) {
    send(response, { message: 'Fixture access denied' }, 403)
  } else if (request.method === 'POST') {
    const body = await bytes(request)
    if (mock.failedPhoto) {
      mock.failedPhoto = false
      send(response, { message: 'Fixture upload failed' }, 500)
      return
    }
    // Supabase sends the Blob as multipart/form-data in the browser.
    const start = body.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
    const end = body.lastIndexOf(Buffer.from([0xff, 0xd9]))
    if (start < 0 || end < start) {
      send(response, { message: 'Expected fixture JPEG' }, 400)
      return
    }
    mock.photos.set(key, body.subarray(start, end + 2))
    send(response, { Key: 'profile-avatars/' + key, Id: key })
  } else {
    const photo = mock.photos.get(key)
    if (!photo) {
      send(response, {}, 404)
      return
    }
    response
      .writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'no-store',
      })
      .end(photo)
  }
}

const metadata = (phase: TaskAction) => ({
  context: { topic: 'tasks' },
  blocks: [],
  sources: [],
  taskAction: phase,
})

async function assistant(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  mock: Scenario,
  owner?: string,
) {
  if (!owner) {
    unauthorized(response)
    return
  }
  const body = await payload(request)
  if (url.pathname === '/api/assistant/quota') {
    send(response, { remaining: 7 })
    return
  }
  if (url.pathname === '/api/assistant/chat/stop') {
    mock.pendingChat?.()
    send(response, undefined, 204)
    return
  }
  if (url.pathname === '/api/assistant/actions/decide') {
    const proposal = mock.proposals.get(String(body.actionId))
    if (
      !proposal ||
      proposal.owner !== owner ||
      proposal.chat !== body.chatId ||
      proposal.answer !== body.answerId
    ) {
      send(response, { code: 'chat_not_found' }, 404)
      return
    }
    if (proposal.phase.state === 'awaiting_confirmation') {
      const phase = proposal.phase
      if (body.decision === 'cancel') phase.state = 'cancelled'
      else if (
        body.decision ===
        (phase.kind === 'delete_task' ? 'confirm_delete' : 'confirm')
      ) {
        mock.decisions++
        if (
          phase.editable &&
          phase.after &&
          typeof body.revised === 'object' &&
          body.revised
        ) {
          phase.after = { ...phase.after, ...body.revised }
        }
        if (phase.kind === 'create_task')
          mock.tables.tasks?.push(task(randomUUID(), owner, phase.after!.title))
        else if (phase.kind === 'delete_task')
          mock.tables.tasks =
            mock.tables.tasks?.filter(
              (row) =>
                row.title !== phase.before?.title || row.owner_id !== owner,
            ) ?? []
        else {
          const row = mock.tables.tasks?.find(
            (row) =>
              row.title === phase.before?.title && row.owner_id === owner,
          )
          if (row && phase.after)
            Object.assign(row, {
              title: phase.after.title,
              status: phase.after.status,
            })
        }
        phase.state = 'completed'
      }
    }
    send(response, { metadata: metadata(proposal.phase) })
    return
  }
  if (url.pathname !== '/api/assistant/chat') {
    send(response, {}, 404)
    return
  }
  mock.assistantCalls++
  if (mock.ai === 'down') {
    mock.ai = 'ok'
    send(response, { code: 'provider_unavailable' }, 503)
    return
  }
  if (mock.ai === 'network') {
    mock.ai = 'ok'
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
    })
    response.end()
    return
  }
  const chat = String(body.chatId)
  const text = String(body.text ?? '')
  if (body.newChat)
    mock.tables.chats?.push({
      id: chat,
      owner_id: owner,
      title: text,
      updated_at: new Date().toISOString(),
    })
  if (
    !mock.tables.chats?.some((row) => row.id === chat && row.owner_id === owner)
  ) {
    send(response, { code: 'chat_not_found' }, 404)
    return
  }
  const answer = randomUUID()
  const emit = (event: unknown) =>
    response.write('data: ' + JSON.stringify(event) + '\n\n')
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  emit({ type: 'start', chatId: chat, answerId: answer })
  if (mock.ai === 'generation-error') {
    mock.ai = 'ok'
    emit({ type: 'end', status: 'error', code: 'provider_unavailable' })
    response.end()
    return
  }
  emit({ type: 'delta', text: 'Первая часть. ' })
  const phase = mock.action
  if (phase) mock.proposals.set(phase.id, { owner, chat, answer, phase })
  const finish = (status: 'completed' | 'interrupted') => {
    if (response.destroyed || response.writableEnded) return
    const end = status === 'completed' ? text === 'QA формулы'
      ? 'Формула $x^2$.\n\n$$\n\\begin{aligned}\\frac{1}{2}&=\\sqrt{x}\\\\a+b&=c\\end{aligned}\n$$\n\nНекорректная $\\unknown{x}$.\n\n$$\\href{https://example.invalid}{ссылка}$$\n\n```text\n$x^3$\n```'
      : 'Учебный mock-ответ.' : ''
    if (end) emit({ type: 'delta', text: end })
    const extra = phase ? metadata(phase) : text === 'QA расписание на 30 ноября' ? {
      blocks: [{ type: 'schedule', title: 'Расписание · 261-322', href: '/schedule?date=2026-11-30' }],
      sources: [],
      context: { topic: 'schedule', date: '2026-11-30', periodEnd: '2026-12-01' },
    } : undefined
    const now = new Date().toISOString()
    mock.tables.chat_messages?.push(
      {
        id: body.userMessageId,
        chat_id: chat,
        role: 'user',
        content: text,
        status: 'completed',
        reply_to: null,
        created_at: now,
      },
      {
        id: answer,
        chat_id: chat,
        role: 'assistant',
        content: 'Первая часть. ' + end,
        status,
        reply_to: body.userMessageId,
        created_at: new Date(Date.parse(now) + 10).toISOString(),
        assistant_metadata: extra,
      },
    )
    emit({ type: 'end', status, ...(extra ? { metadata: extra } : {}) })
    response.end()
  }
  const hold = mock.ai === 'hold'
  const timer = hold ? undefined : setTimeout(() => finish('completed'), 220)
  if (hold) mock.pendingChat = () => finish('interrupted')
  response.on('close', () => {
    clearTimeout(timer)
    if (hold) mock.pendingChat = null
  })
}

export async function handleMock(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
) {
  const path = url.pathname
  if (path === '/__qa/health') {
    send(response, { ok: true })
    return true
  }
  if (path === '/__qa/scenario' && request.method === 'POST') {
    const id = randomUUID()
    scenarios.set(id, newScenario())
    send(response, { id }, 201, {
      'Set-Cookie': 'poly_qa=' + id + '; Path=/; HttpOnly; SameSite=Strict',
    })
    return true
  }
  if (
    !/^\/(?:auth\/v1|rest\/v1|storage\/v1|api|__qa)(?:\/|$)/.test(path) &&
    path !== '/release-build.json'
  )
    return false
  const mock = scenario(request)
  if (!mock) {
    unauthorized(response)
    return true
  }
  const account = accountForToken(
    request.headers.authorization?.replace(/^Bearer /, ''),
  )
  const owner = account ? sessionFor(account).user.id : undefined
  if (path === '/__qa/state') {
    if (request.method === 'POST') {
      const patch = await payload(request)
      if (typeof patch.oauthResult === 'string' && /^(?:code=[a-z-]+|error=access_denied)$/.test(patch.oauthResult))
        mock.oauthResult = patch.oauthResult
      if (patch.oauthAccount === 'first' || patch.oauthAccount === 'new') mock.oauthAccount = patch.oauthAccount
      if (typeof patch.guestStart === 'number' && Number.isFinite(patch.guestStart)) mock.guestStart = patch.guestStart
      if (typeof patch.legacyName === 'string') {
        const profile = mock.tables.profiles?.find(
          ({ id }) => id === sessionFor('first').user.id,
        )
        if (profile) profile.display_name = patch.legacyName
      }
      if (patch.pioneer === true) mock.pioneer = { serial: 1, awarded_at: new Date().toISOString(), displayed: false }
      if (process.env.QA_CAPTCHA_UPGRADE === 'true' && patch.captchaUpgrade === true) {
        mock.secondBuild = true
        mock.sw++
      }
      if (patch.release === true) {
        mock.release = true
        mock.tables.app_releases?.push(mockRelease)
        mock.holdWorker = patch.holdWorker === true
        if (!mock.holdWorker) mock.sw++
      }
      if (patch.installedRelease === true) {
        mock.tables.app_releases?.push({
          ...mockRelease, ...releaseCandidate,
        })
      }
      if (typeof patch.failedTask === 'boolean')
        mock.failedTask = patch.failedTask
      if (typeof patch.failedPhoto === 'boolean')
        mock.failedPhoto = patch.failedPhoto
      if (patch.lessonPeriods === true) {
        const lesson = mock.tables.schedule_calendar?.[0]
        if (lesson)
          lesson.source_periods = [
            { from: '2026-11-09', through: '2027-01-03' },
          ]
      }
      if (patch.uncertainLessonAudience === true) {
        const lesson = mock.tables.schedule_calendar?.[0]
        if (lesson) lesson.audience = 'unknown'
      }
      if (typeof patch.failedSchedule === 'boolean')
        mock.failedSchedule = patch.failedSchedule
      if (
        patch.sundaySchedule === true &&
        !mock.tables.schedule_calendar?.some(
          ({ subject_name }) => subject_name === 'Воскресный экзамен',
        )
      ) {
        mock.tables.schedule_calendar?.push(
          lesson(
            'Воскресная консультация',
            '2026-12-06T06:00:00Z',
            '2026-12-06T07:30:00Z',
            4,
          ),
          lesson(
            'Воскресный экзамен',
            '2026-12-06T08:00:00Z',
            '2026-12-06T09:30:00Z',
            5,
            true,
          ),
        )
      }
      if (patch.manyUnread === true) {
        const fixture = mock.tables.notifications?.[0]
        if (fixture) {
          mock.tables.notifications?.push(...Array.from({ length: 104 }, (_, index) => ({
            ...fixture, id: randomUUID(), title: 'Уведомление ' + index,
          })))
        }
      }
      if (typeof patch.ai === 'string') mock.ai = patch.ai
      if (patch.action !== undefined)
        mock.action = patch.action as TaskAction | null
    }
    send(response, {
      tables: mock.tables,
      taskWrites: mock.taskWrites,
      assistantCalls: mock.assistantCalls,
      historyReads: mock.historyReads,
      decisions: mock.decisions,
      pioneerDisplayed: mock.pioneer?.displayed ?? false,
      profiles: mock.profiles,
      photos: [...mock.photos.keys()],
      captchaPasswordChecks: mock.captchaPasswordChecks,
      oauthExchanges: mock.oauthExchanges,
    })
  } else if (process.env.QA_SOCIAL_AUTH === 'true' && mock.oauthResult &&
    (path === '/auth/v1/authorize' || path === '/auth/v1/user/identities/authorize' || path === '/__qa/oauth-redirect')) {
    const target = new URL(url.searchParams.get('redirect_to') || '/', url)
    if (target.origin !== url.origin || target.pathname !== '/auth/social-callback') {
      send(response, {}, 400)
      return true
    }
    if (path !== '/__qa/oauth-redirect') {
      mock.oauthChallenge = url.searchParams.get('code_challenge') ?? ''
      if (!mock.oauthChallenge || url.searchParams.get('code_challenge_method') !== 's256') {
        send(response, {}, 400)
        return true
      }
    }
    if (path === '/auth/v1/user/identities/authorize') {
      if (!account || mock.oauthLinked.has(account)) {
        send(response, { code: 'identity_already_exists' }, 422)
        return true
      }
      mock.oauthAccount = account
      const provider = new URL('/__qa/oauth-redirect', url)
      provider.searchParams.set('redirect_to', target.href)
      send(response, { url: provider.href })
      return true
    }
    const [parameter, value] = mock.oauthResult.split('=')
    if (parameter === 'error') target.hash = mock.oauthResult
    else if (parameter && value) target.searchParams.set(parameter, value)
    response.writeHead(302, { Location: target.href, 'Cache-Control': 'no-store' }).end()
  } else if (path === '/release-build.json') {
    if (mock.release && mock.holdWorker && ++mock.buildChecks === 2) mock.secondBuild = true
    send(
      response,
      mock.release
        ? { version: mockRelease.version, sha: mockRelease.sha }
        : {},
      mock.release ? 200 : 404,
    )
  } else if (path.startsWith('/auth/v1/'))
    await auth(request, response, url, mock, account)
  else if (path.startsWith('/rest/v1/'))
    await rest(request, response, url, mock, owner)
  else if (path.startsWith('/storage/v1/'))
    await storage(request, response, url, mock, owner)
  else if (path.startsWith('/api/assistant/'))
    await assistant(request, response, url, mock, owner)
  else send(response, {}, 404)
  return true
}
