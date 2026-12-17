import { readFileSync } from 'node:fs'

export const firstId = '11111111-1111-4111-8111-111111111111'
export const secondId = '22222222-2222-4222-8222-222222222222'
export const groupId = '33333333-3333-4333-8333-333333333333'
export const secondGroupId = '33333333-3333-4333-8333-333333333334'
export const subgroupId = '44444444-4444-4444-8444-444444444444'
export const firstGroupSubgroups = [
  '44444444-4444-4444-8444-444444444441',
  '44444444-4444-4444-8444-444444444442',
] as const
export const existingChat = '55555555-5555-4555-8555-555555555555'
export const friendChat = '55555555-5555-4555-8555-555555555556'
export const password = 'QA-password-2026'
export const otp = '123456'
export const timestamp = '2026-11-30T06:00:00.000Z'

const accounts = {
  first: {
    id: firstId,
    email: 'student-a@example.test',
    name: 'Студент Альфа',
  },
  second: {
    id: secondId,
    email: 'student-b@example.test',
    name: 'Студент Бета',
  },
  new: {
    id: '22222222-2222-4222-8222-222222222223',
    email: 'onboarding@example.test',
    name: 'Новый студент',
  },
}
export type Account = keyof typeof accounts
export const emailFor = (account: Account) => accounts[account].email

export function sessionFor(account: Account, expired = false) {
  const { id, email, name } = accounts[account]
  const now = Math.floor(Date.now() / 1000)
  const expires_at = now + (expired ? -120 : 7200)
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  return {
    access_token:
      encode({ alg: 'HS256', typ: 'JWT' }) +
      '.' +
      encode({ sub: id, exp: expires_at, role: 'authenticated' }) +
      '.fixture',
    refresh_token: (expired ? 'expired-' : 'qa-') + account,
    token_type: 'bearer',
    expires_in: expires_at - now,
    expires_at,
    user: {
      id,
      email,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { display_name: name },
      created_at: timestamp,
      email_confirmed_at: timestamp,
      is_anonymous: false,
      identities: [{ provider: 'email', user_id: id, identity_id: id, identity_data: { email_verified: true } }],
    },
  }
}

export function accountForEmail(email: unknown): Account | undefined {
  return (Object.keys(accounts) as Account[]).find(
    (key) => accounts[key].email === email,
  )
}

export const accountForToken = (token: string | undefined) => {
  for (const key of Object.keys(accounts) as Account[]) {
    const [, claims] = sessionFor(key).access_token.split('.')
    if (!token || !claims) continue
    const parts = token.split('.')
    if (parts.length !== 3 || parts[2] !== 'fixture' || !parts[1]) continue
    try {
      const body = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      )
      if (body.sub === accounts[key].id && body.exp > Date.now() / 1000)
        return key
    } catch {
      return undefined
    }
  }
}

export type Row = Record<string, unknown>
export const task = (id: string, owner_id: string, title: string) => ({
  id,
  owner_id,
  title,
  description: null,
  due_at: null,
  priority: 'normal',
  status: 'pending',
  created_at: timestamp,
  updated_at: timestamp,
})

export const initialTables = (): Record<string, Row[]> => ({
  profiles: (Object.keys(accounts) as Account[]).map((key) => ({
    id: accounts[key].id,
    display_name: key === 'new' ? null : accounts[key].name,
    avatar_path: null,
    group_id: key === 'new' ? null : key === 'first' ? groupId : secondGroupId,
    subgroup_id: null,
    created_at: timestamp,
    updated_at: timestamp,
  })),
  academic_groups: [
    { id: groupId, code: '261-322' },
    { id: secondGroupId, code: '243-322' },
  ],
  academic_subgroups: [
    { id: subgroupId, group_id: secondGroupId, code: '1' },
    ...firstGroupSubgroups.map((id, index) => ({ id, group_id: groupId, code: String(index + 1) })),
  ],
  tasks: [
    task(
      '66666666-6666-4666-8666-666666666666',
      firstId,
      'Личная задача Альфы',
    ),
    task(
      '66666666-6666-4666-8666-666666666667',
      secondId,
      'Личная задача Беты',
    ),
  ],
  notifications: [
    {
      id: '77777777-7777-4777-8777-777777777777',
      owner_id: firstId,
      title: 'Проверка уведомлений',
      body: 'Синтетическое уведомление',
      read_at: null,
      created_at: timestamp,
    },
  ],
  chats: [
    {
      id: existingChat,
      owner_id: firstId,
      title: 'Диалог Альфы',
      updated_at: timestamp,
    },
    {
      id: friendChat,
      owner_id: secondId,
      title: 'Диалог Беты',
      updated_at: timestamp,
    },
  ],
  chat_messages: [existingChat, friendChat].map((chat_id, i) => ({
    id: '88888888-8888-4888-8888-88888888888' + i,
    chat_id,
    role: 'assistant',
    content: i ? 'История второго аккаунта' : 'История первого аккаунта',
    status: 'completed',
    reply_to: null,
    created_at: timestamp,
    assistant_metadata: null,
  })),
  schedule_calendar: [
    lesson(
      'Системное моделирование',
      '2026-11-30T06:00:00Z',
      '2026-11-30T07:30:00Z',
      1,
    ),
    lesson(
      'Прикладная статистика',
      '2026-11-30T10:00:00Z',
      '2026-11-30T11:30:00Z',
      2,
    ),
    lesson(
      'Физика экзамен',
      '2026-12-10T09:00:00Z',
      '2026-12-10T10:30:00Z',
      3,
      true,
    ),
  ],
  schedule_sync_scopes: [
    {
      group_id: groupId,
      mode: 'regular',
      period_start: '2026-11-30',
      period_end: '2026-12-07',
      last_synced_at: timestamp,
      last_changed_at: timestamp,
    },
    {
      group_id: groupId,
      mode: 'session',
      period_start: '2026-12-10',
      period_end: '2026-12-21',
      last_synced_at: timestamp,
      last_changed_at: timestamp,
    },
  ],
  buildings: [],
  rooms: [],
  knowledge_documents: [],
  achievement_awards: [],
  app_releases: [],
  app_release_reads: [],
})

export function lesson(
  subject_name: string,
  starts_at: string,
  ends_at: string,
  n: number,
  in_session = false,
) {
  return {
    id: '99999999-9999-4999-8999-99999999999' + n,
    group_id: groupId,
    subject_name,
    starts_at,
    ends_at,
    status: 'scheduled',
    audience: 'group',
    lesson_type: in_session ? 'Экзамен' : 'Лекция',
    location_label: 'А101',
    teacher_name: 'Тестовый преподаватель',
    source_url: 'https://rasp.dmami.ru/',
    synced_at: timestamp,
    room_id: null,
    subgroup_ids: [],
    in_session,
    teachers: [],
    locations: [{ kind: 'room', label: 'А101', roomId: null }],
  }
}

const { version }: { version: string } = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
)
export const currentVersion = version
const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number)
export const nextVersion = [major, minor, patch + 1].join('.')
export const mockRelease = {
  version: nextVersion,
  sha: 'a'.repeat(40),
  title: 'Тестовое обновление',
  summary: 'Синтетические заметки',
  notes: { features: ['Проверка обновления'], improvements: [], fixes: [] },
  beta: true,
  published_at: timestamp,
}
