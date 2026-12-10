import { useTranslation } from 'react-i18next'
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
  const { t: releaseT } = useTranslation('releaseUi')
  const { preferences, prefersReduced, setPreferences } = useTheme()
  const [reset, setReset] = useState(false)
  return (
    <Card className="space-y-5">
      <SegmentedChoice
        label={releaseT("fontSize")}
        options={scales}
        value={preferences.textScale}
        onChange={(textScale) => setPreferences({ textScale })}
      />
      <div className="min-w-0 space-y-1 rounded-lg border border-border bg-assistant-surface p-3 wrap-anywhere">
        <p className="text-xs font-medium text-accent-foreground">{releaseT("fontPreview")}</p>
        <p className="text-h3 font-semibold">{releaseT("studyDay")}</p>
        <p data-text-preview="" className="text-base text-foreground">{releaseT("previewBody")}</p>
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-semibold">{releaseT("displayMotion")}</legend>
        <div className="divide-y divide-border">
          <PreferenceToggle
            icon="sun"
            title={releaseT("highContrast")}
            description={releaseT("highContrastDescription")}
            checked={preferences.highContrast}
            onChange={(highContrast) => setPreferences({ highContrast })}
          />
          <PreferenceToggle
            icon="check"
            title={releaseT("strongFocus")}
            description={releaseT("strongFocusDescription")}
            checked={preferences.strongFocus}
            onChange={(strongFocus) => setPreferences({ strongFocus })}
          />
          <PreferenceToggle
            icon="history"
            title={releaseT("reduceMotion")}
            description={
              prefersReduced
                ? releaseT("systemMotion")
                : releaseT("decorativeMotion")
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
        <Icon name="history" />{releaseT("resetAccessibility")}</Button>
      <p
        role="status"
        className={reset ? 'text-xs text-muted-foreground' : 'sr-only'}
      >
        {reset ? releaseT("accessibilityReset") : ''}
      </p>
    </Card>
  )
}
