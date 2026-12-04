import { useId, useState } from 'react'
import { SpeechControls, useAnswerSpeech } from '@/features/answer-speech'
import { settingsSections } from '@/shared/config/routes'
import {
  accessibilityDefaults,
  speechRates,
  textScales,
} from '@/shared/theme/preferences'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '@/shared/ui/button'
import { Select } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import { Badge, Card } from '@/shared/ui/surfaces'

const sample = 'Привет! Я Поли. Так звучит мой ответ с выбранной скоростью.'

export function AccessibilitySettings() {
  const { preferences, prefersReduced, setPreferences } = useTheme()
  const id = useId()
  const [reset, setReset] = useState(false)
  const speech = useAnswerSpeech(preferences.speechRate, 'settings')

  return (
    <Card>
      <details
        id={settingsSections.accessibility}
        className="motion-disclosure scroll-mt-2"
      >
        <summary className="min-h-11 cursor-pointer wrap-anywhere py-2 text-h3 font-semibold">
          Специальные возможности
        </summary>
        <div className="min-w-0 space-y-3">
          <div className="grid gap-1 text-sm font-semibold">
            <label htmlFor={id + '-scale'}>Размер текста</label>
            <Select
              id={id + '-scale'}
              value={preferences.textScale}
              onChange={(event) => {
                const textScale = textScales.find(
                  (value) => String(value) === event.currentTarget.value,
                )
                if (textScale) setPreferences({ textScale })
              }}
            >
              {textScales.map((value) => (
                <option key={value} value={value}>
                  {value}%
                </option>
              ))}
            </Select>
          </div>
          <div className="divide-y divide-border">
            <PreferenceToggle
              title="Повышенная контрастность"
              description="Усиливает различие текста, фона и границ."
              checked={preferences.highContrast}
              onChange={(highContrast) => setPreferences({ highContrast })}
            />
            <PreferenceToggle
              title="Усиленный клавиатурный фокус"
              description="Делает рамку заметнее при навигации с клавиатуры."
              checked={preferences.strongFocus}
              onChange={(strongFocus) => setPreferences({ strongFocus })}
            />
            <PreferenceToggle
              title="Уменьшить анимации"
              description={
                prefersReduced
                  ? 'Система уже ограничивает движение.'
                  : 'Отключает декоративное движение интерфейса и Поли.'
              }
              checked={!preferences.motion}
              onChange={(reduce) => setPreferences({ motion: !reduce })}
            />
            {speech.supported && (
              <PreferenceToggle
                title="Автоматически озвучивать ответы"
                description="Читает новые ответы после завершения генерации. Браузер может потребовать первое нажатие."
                checked={preferences.autoSpeak}
                onChange={(autoSpeak) => setPreferences({ autoSpeak })}
              />
            )}
          </div>
          {speech.supported ? (
            <div className="grid gap-1 text-sm font-semibold">
              <label htmlFor={id + '-rate'}>Скорость речи</label>
              <Select
                id={id + '-rate'}
                value={preferences.speechRate}
                onChange={(event) => {
                  const speechRate = speechRates.find(
                    (value) => String(value) === event.currentTarget.value,
                  )
                  if (speechRate) setPreferences({ speechRate })
                }}
              >
                {speechRates.map((value) => (
                  <option key={value} value={value}>
                    {String(value).replace('.', ',')}×
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Этот браузер не поддерживает озвучивание.
            </p>
          )}
          <div className="min-w-0 space-y-1 rounded-lg border border-control-border bg-accent p-3 wrap-anywhere">
            <Badge tone="brand">Предпросмотр</Badge>
            <p>{sample}</p>
            <SpeechControls
              speech={speech}
              id="sample"
              text={sample}
              label="Прослушать пример"
            />
          </div>
          <Button
            variant="outline"
            className="max-w-full whitespace-normal text-left"
            onClick={() => {
              speech.stop()
              setPreferences(accessibilityDefaults)
              setReset(true)
            }}
          >
            <Icon name="history" /> Сбросить настройки доступности
          </Button>
          <p
            role="status"
            className={reset ? 'text-sm text-muted-foreground' : 'sr-only'}
          >
            {reset ? 'Настройки доступности сброшены.' : ''}
          </p>
        </div>
      </details>
    </Card>
  )
}
