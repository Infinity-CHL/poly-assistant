import { uuidPattern } from '../../src/shared/lib/task-action.ts'

export type AssistantRole = 'student' | 'team' | 'owner' | 'guest'
export interface AssistantAccess {
  mode: 'owner' | 'allowlist' | 'authenticated'
  allowed: ReadonlySet<string>
  team: ReadonlySet<string>
}

export function readAssistantAccess(
  environment: NodeJS.ProcessEnv,
): AssistantAccess {
  const mode = environment.ASSISTANT_ACCESS_MODE?.trim() || 'owner'
  if (mode !== 'owner' && mode !== 'allowlist' && mode !== 'authenticated')
    throw new Error('Некорректный ASSISTANT_ACCESS_MODE.')
  function ids(name: string) {
    const entries = (environment[name] ?? '')
      .split(',')
      .map((id) => id.trim().toLowerCase())
      .filter(Boolean)
    if (entries.some((id) => !uuidPattern.test(id)))
      throw new Error('Некорректный список ' + name)
    return new Set(entries)
  }
  return {
    mode,
    allowed: ids('ASSISTANT_ALLOWED_USER_IDS'),
    team: ids('ASSISTANT_TEAM_USER_IDS'),
  }
}

export function productionAccessIssue(
  access: AssistantAccess,
  ownerId: string,
  environment: NodeJS.ProcessEnv,
) {
  if (
    access.mode === 'authenticated' &&
    environment.ASSISTANT_FREEMIUM_PUBLIC_ACCESS_APPROVED !== 'true' &&
    environment.ASSISTANT_SHARED_ACCESS_ENABLED !== 'true'
  )
    return 'Общий режим ассистента требует явного включения оператором.'
  if (access.mode === 'allowlist') {
    const participantCount =
      access.allowed.size - Number(access.allowed.has(ownerId))
    if (environment.ASSISTANT_FREEMIUM_PILOT_APPROVED !== 'true')
      return 'Для пилота ассистента нужно подтвердить условия использования провайдера.'
    if (participantCount < 1 || participantCount > 50)
      return 'В списке пилота должно быть от 1 до 50 участников, помимо владельца.'
  }
  return null
}

export function assistantRole(
  userId: string,
  ownerId: string,
  access?: AssistantAccess,
): AssistantRole | undefined {
  if (userId === ownerId) return 'owner'
  if (
    !access ||
    access.mode === 'owner' ||
    (access.mode === 'allowlist' && !access.allowed.has(userId))
  )
    return undefined
  return access.team.has(userId) ? 'team' : 'student'
}
