const enhanced =
  /(?:premium|enhanced|natural|neural|премиум|улучшенн|естествен)/iu

export function localRussianVoices(voices: readonly SpeechSynthesisVoice[], language: 'ru' | 'en' = 'ru') {
  const preferred = voices
    .filter(
      (voice) =>
        voice.localService && voice.lang.toLowerCase().split(/[-_]/u)[0] === language && voice.voiceURI,
    )
    .sort(
      (a, b) =>
        Number(enhanced.test(b.name)) - Number(enhanced.test(a.name)) ||
        Number(b.default) - Number(a.default) ||
        a.name.localeCompare(b.name, language) ||
        a.voiceURI.localeCompare(b.voiceURI),
    )

  const distinct = new Map<string, SpeechSynthesisVoice>()
  for (const voice of preferred) {
    if (!distinct.has(voice.voiceURI)) distinct.set(voice.voiceURI, voice)
  }
  return [...distinct.values()]
}

export function selectRussianVoice(
  voices: readonly SpeechSynthesisVoice[],
  preferred: string | null,
) {
  return voices.find((voice) => voice.voiceURI === preferred) ?? voices[0]
}
