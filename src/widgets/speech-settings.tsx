import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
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
  const { t: releaseT } = useTranslation('releaseUi')
  const { language, locale } = useLanguage()
  const en = language === 'en'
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
      <legend className="sr-only">{releaseT("speechSettings")}</legend>
      {speech.supported ? (
        <div className="min-w-0 space-y-3">
          <div className="grid min-w-0 gap-3">
            <div className="grid min-w-0 content-start gap-1">
              <label className="text-xs font-semibold" htmlFor={id + '-voice'}>{releaseT("voice")}</label>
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
                <option value="">{releaseT("automatic")}</option>
                {missingVoice && preferences.speechVoice && (
                  <option value={preferences.speechVoice}>{releaseT("voiceMissing")}</option>
                )}
                {voices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name}
                  </option>
                ))}
              </Select>
            </div>
            <SegmentedChoice
              label={releaseT("speechRate")}
              value={preferences.speechRate}
              options={speechRates.map((value) => ({
                value,
                label: new Intl.NumberFormat(locale).format(value) + '×',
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
                ? (en ? 'The saved voice is unavailable. Using ' : 'Выбранный голос недоступен. Будет использован ') +
                  activeVoice.name +
                  '.'
                : (en ? 'Device voice · ' : 'Голос устройства · ') + activeVoice.name
              : en ? 'No local English voices are available. Add one in your device settings.' : 'Русские голоса недоступны. Добавь русский голос в настройках устройства.'}
          </p>
          {activeVoice && (
            <div className="rounded-lg border border-border bg-muted px-1">
              <SpeechControls
                speech={speech}
                id="sample"
                text={en ? 'Hi! I’m Poly. This is how my answers sound at the selected speed.' : sample}
                label={releaseT("voiceSample")}
              />
            </div>
          )}
          <PreferenceToggle
            title={releaseT("autoSpeech")}
            description={releaseT("autoSpeechDescription")}
            checked={preferences.autoSpeak}
            onChange={(autoSpeak) => setPreferences({ autoSpeak })}
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{releaseT("speechUnavailable")}</p>
      )}
    </fieldset>
  )
}
