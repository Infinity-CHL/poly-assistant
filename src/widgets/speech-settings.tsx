import { useId } from 'react'
import {
  SpeechControls,
  useAnswerSpeech,
  useRussianVoices,
} from '@/features/answer-speech'
import { speechRates } from '@/shared/theme/preferences'
import { useTheme } from '@/shared/theme/theme-context'
import { SegmentedChoice } from '@/shared/ui/segmented-choice'
import { Select } from '@/shared/ui/fields'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'

const sample = 'Привет! Я Поли. Так звучит мой ответ с выбранной скоростью.'

export function SpeechSettings() {
  const { preferences, setPreferences } = useTheme()
  const id = useId()
  const speech = useAnswerSpeech(
    preferences.speechRate,
    'settings',
    preferences.speechVoice,
  )
  const voices = useRussianVoices()
  const savedVoice = voices.find(
    (voice) => voice.voiceURI === preferences.speechVoice,
  )
  const missingVoice = preferences.speechVoice !== null && !savedVoice
  const activeVoice = savedVoice ?? voices[0]

  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">Параметры озвучивания</legend>
      {speech.supported ? (
        <div className="min-w-0 space-y-3">
          <div className="grid min-w-0 gap-3">
            <div className="grid min-w-0 content-start gap-1">
              <label className="text-xs font-semibold" htmlFor={id + '-voice'}>
                Голос
              </label>
              <Select
                id={id + '-voice'}
                aria-describedby={id + '-voice-note'}
                value={preferences.speechVoice ?? ''}
                onChange={(event) => {
                  speech.stop()
                  setPreferences({
                    speechVoice: event.currentTarget.value || null,
                  })
                }}
              >
                <option value="">Автоматически</option>
                {missingVoice && preferences.speechVoice && (
                  <option value={preferences.speechVoice}>
                    Ранее выбранный голос недоступен
                  </option>
                )}
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                  </option>
                ))}
              </Select>
            </div>
            <SegmentedChoice
              label="Скорость речи"
              value={preferences.speechRate}
              options={speechRates.map((value) => ({
                value,
                label: String(value).replace('.', ',') + '×',
              }))}
              onChange={(speechRate) => {
                speech.stop()
                setPreferences({ speechRate })
              }}
            />
          </div>
          <p
            id={id + '-voice-note'}
            role="status"
            className="text-xs text-muted-foreground wrap-anywhere"
          >
            {activeVoice
              ? missingVoice
                ? 'Выбранный голос недоступен. Будет использован ' +
                  activeVoice.name +
                  '.'
                : 'Голос устройства · ' + activeVoice.name
              : 'Русские голоса недоступны. Добавь русский голос в настройках устройства.'}
          </p>
          {activeVoice && (
            <div className="rounded-lg border border-border bg-muted px-1">
              <SpeechControls
                speech={speech}
                id="sample"
                text={sample}
                label="Прослушать пример"
              />
            </div>
          )}
          <PreferenceToggle
            title="Автоматически озвучивать ответы"
            description="Читает ответы после завершения генерации. Браузер может потребовать первое нажатие."
            checked={preferences.autoSpeak}
            onChange={(autoSpeak) => setPreferences({ autoSpeak })}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Этот браузер не поддерживает озвучивание.
        </p>
      )}
    </fieldset>
  )
}
