import { useState } from 'react'
import { accessibilityDefaults, textScales } from '@/shared/theme/preferences'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import { SegmentedChoice } from '@/shared/ui/segmented-choice'
import { Card } from '@/shared/ui/surfaces'

const scales = textScales.map((value) => ({ value, label: value + '%' }))

export function AccessibilitySettings() {
  const { preferences, prefersReduced, setPreferences } = useTheme()
  const [reset, setReset] = useState(false)
  return (
    <Card className="space-y-5">
      <SegmentedChoice
        label="Размер текста"
        options={scales}
        value={preferences.textScale}
        onChange={(textScale) => setPreferences({ textScale })}
      />
      <div className="min-w-0 space-y-1 rounded-lg border border-border bg-assistant-surface p-3 wrap-anywhere">
        <p className="text-xs font-medium text-accent-foreground">
          Предпросмотр текста
        </p>
        <p className="text-h3 font-semibold">Мой учебный день</p>
        <p data-text-preview="" className="text-base text-foreground">
          Проверь расписание, найди аудиторию и добавь важные дела в учебный
          план.
        </p>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-semibold">
          Отображение и движение
        </legend>
        <div className="divide-y divide-border">
          <PreferenceToggle
            icon="sun"
            title="Повышенная контрастность"
            description="Усиливает различие текста, фона и границ."
            checked={preferences.highContrast}
            onChange={(highContrast) => setPreferences({ highContrast })}
          />
          <PreferenceToggle
            icon="check"
            title="Усиленный клавиатурный фокус"
            description="Делает рамку заметнее при навигации с клавиатуры."
            checked={preferences.strongFocus}
            onChange={(strongFocus) => setPreferences({ strongFocus })}
          />
          <PreferenceToggle
            icon="history"
            title="Уменьшить анимации"
            description={
              prefersReduced
                ? 'Система уже ограничивает движение.'
                : 'Отключает декоративное движение интерфейса и Поли.'
            }
            checked={!preferences.motion}
            onChange={(reduce) => setPreferences({ motion: !reduce })}
          />
        </div>
      </fieldset>
      <Button
        variant="outline"
        className="max-w-full whitespace-normal text-left"
        onClick={() => {
          setPreferences(accessibilityDefaults)
          setReset(true)
        }}
      >
        <Icon name="history" /> Сбросить настройки доступности
      </Button>
      <p
        role="status"
        className={reset ? 'text-xs text-muted-foreground' : 'sr-only'}
      >
        {reset ? 'Настройки доступности сброшены.' : ''}
      </p>
    </Card>
  )
}
