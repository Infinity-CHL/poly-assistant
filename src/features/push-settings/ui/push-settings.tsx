import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { requireSupabaseClient } from '@/shared/api/supabase'
import { Button } from '@/shared/ui/button'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import {
  activePushSubscription,
  pushTopics,
  readPushKey,
  readPushTopics,
  supportsBrowserPush,
  type PushTopic,
} from '@/shared/lib/browser-push'

const pushKey = readPushKey(import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY)
const labels: Record<PushTopic, string> = {
  tasks: 'Дедлайны задач',
  schedule: 'Подтверждённые изменения расписания',
  announcements: 'Важные объявления',
  updates: 'Обновления приложения',
}

export function PushSettings({ owner }: { owner: string }) {
  const cache = useQueryClient()
  const supported = supportsBrowserPush()
  const queryKey = ['push-topics', owner]
  const current = useQuery({
    queryKey,
    enabled: Boolean(owner && pushKey && supported),
    retry: false,
    gcTime: 0,
    async queryFn({ signal }) {
      const currentDevice = await activePushSubscription()
      if (!currentDevice) return []
      const { data, error } = await requireSupabaseClient()
        .rpc('get_push_topics', { p_endpoint: currentDevice.endpoint })
        .abortSignal(signal)
      if (error) throw error
      return readPushTopics(data)
    },
  })
  const change = useMutation({
    async mutationFn(topics: PushTopic[]) {
      const client = requireSupabaseClient()
      if (!topics.length) {
        const device = await activePushSubscription()
        if (!device) return topics
        await device.unsubscribe()
        const { error } = await client.rpc('remove_push_device', {
          p_owner: owner,
          p_endpoint: device.endpoint,
        })
        if (error) throw error
        return topics
      }
      if (!pushKey) throw new Error('Push key unavailable')
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission()
      if (permission !== 'granted')
        throw new Error('Push permission unavailable')
      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration?.active) throw new Error('Push worker unavailable')
      const previous = await registration.pushManager.getSubscription()
      const device =
        previous ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: pushKey,
        }))
      try {
        const { keys } = device.toJSON()
        if (!keys?.p256dh || !keys.auth)
          throw new Error('Push keys unavailable')
        const { error } = await client.rpc('save_push_device', {
          p_owner: owner,
          p_endpoint: device.endpoint,
          p_topics: topics,
          p_p256dh: keys.p256dh,
          p_auth_secret: keys.auth,
        })
        if (error) throw error
        return topics
      } catch (error) {
        if (!previous) await device.unsubscribe().catch(() => undefined)
        throw error
      }
    },
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey })
    },
  })
  const selected = current.data ?? []

  return (
    <section
      className="space-y-2 border-t border-border pt-3"
      aria-labelledby="push-settings-heading"
    >
      <h2 id="push-settings-heading" className="font-semibold">
        Уведомления на этом устройстве
      </h2>
      {!supported || !pushKey ? (
        <p className="text-sm text-muted-foreground">
          На этом устройстве доступны уведомления внутри Поли.
        </p>
      ) : (
        <>
          <PreferenceToggle
            title="Разрешить Web Push"
            description="Для этого устройства браузер запросит разрешение."
            checked={selected.length > 0}
            onChange={(enabled) => {
              if (!change.isPending && !current.isPending)
                change.mutate(enabled ? [...pushTopics] : [])
            }}
          />
          {selected.length > 0 &&
            pushTopics.map((topic) => (
              <PreferenceToggle
                key={topic}
                title={labels[topic]}
                checked={selected.includes(topic)}
                onChange={(enabled) => {
                  if (!change.isPending)
                    change.mutate(
                      enabled
                        ? [...selected, topic]
                        : selected.filter((item) => item !== topic),
                    )
                }}
              />
            ))}
          {change.isPending && <p role="status">Сохраняем настройки…</p>}
          {current.isError && (
            <Button variant="outline" onClick={() => void current.refetch()}>
              Повторить загрузку настроек
            </Button>
          )}
          {change.isError && (
            <p role="alert" className="text-sm text-destructive">
              Не удалось изменить подписку. Проверь разрешения браузера и
              подключение.
            </p>
          )}
        </>
      )}
    </section>
  )
}
