const russian = /^ru(?:[-_]|$)/i
const enhanced =
  /(?:premium|enhanced|natural|neural|премиум|улучшенн|естествен)/iu

export function localRussianVoices(voices: readonly SpeechSynthesisVoice[]) {
  const preferred = voices
    .filter(
      (voice) =>
        voice.localService && russian.test(voice.lang) && voice.voiceURI,
    )
    .sort(
      (a, b) =>
        Number(enhanced.test(b.name)) - Number(enhanced.test(a.name)) ||
        Number(b.default) - Number(a.default) ||
        a.name.localeCompare(b.name, 'ru') ||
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
