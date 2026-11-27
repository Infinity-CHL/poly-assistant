import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/shared/ui/button'

export function PwaUpdate() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  const [isUpdating, setIsUpdating] = useState(false)
  const [hasError, setHasError] = useState(false)

  if (!needRefresh) return null

  async function update() {
    setHasError(false)
    setIsUpdating(true)
    try {
      await updateServiceWorker(true)
    } catch {
      setHasError(true)
      setIsUpdating(false)
    }
  }

  return (
    <aside
      className="pwa-update rounded-lg border border-border bg-background p-3 shadow-lg"
      aria-label="Обновление приложения"
    >
      <p className="text-sm font-medium" role="status">
        {hasError
          ? 'Не удалось обновить приложение. Попробуйте снова.'
          : 'Доступна новая версия приложения.'}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={isUpdating} onClick={() => void update()}>
          {isUpdating ? 'Обновление…' : 'Обновить'}
        </Button>
        <Button
          disabled={isUpdating}
          variant="outline"
          onClick={() => setNeedRefresh(false)}
        >
          Позже
        </Button>
      </div>
    </aside>
  )
}
