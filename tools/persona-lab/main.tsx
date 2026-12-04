import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@/shared/theme/theme-provider'
import { useTheme } from '@/shared/theme/theme-context'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/surfaces'
import { Select } from '@/shared/ui/fields'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { PersonaV2 } from '@/shared/ui/persona-v2/persona'
import { directions, mouths, personaStates, type Blink, type Direction, type Mouth, type PersonaV2State } from '@/shared/ui/persona-v2/poses'
import { artDirections, artEyes, type ArtDirection, type ArtEye } from '@/shared/ui/persona-v2/art'
import { ArtSheets, MotionSheet } from './art-sheets'
import { NavigationPreview } from './navigation-preview'
import { personaEvents, personaStateForEvent, type PersonaEvent } from '@/shared/ui/persona-v2/events'
import './style.css'

const details = ['micro', 'small', 'medium', 'large', 'hero'] as const
const EngineComparison = lazy(() => import('./engine-comparison'))
const gestures = ['natural', 'quick', 'slow', 'double', 'wink'] as const

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid min-w-0 content-start gap-1 text-sm font-medium">{label}{children}</label>
}

function Lab() {
  const { resolved, setMode, motionEnabled, preferences, setPreferences } = useTheme()
  const [direction, setDirection] = useState<Direction>('original')
  const [art, setArt] = useState<ArtDirection | 'legacy' | 'source'>('source')
  const originalArtwork = art === 'source' ? 'original' : undefined
  const activeArt = art === 'legacy' || art === 'source' ? undefined : art
  const [eye, setEye] = useState<ArtEye | undefined>()
  const [layers, setLayers] = useState({ face: true, star: true, shadow: true })
  const [enginesOpen, setEnginesOpen] = useState(false)
  const [framesOpen, setFramesOpen] = useState(false)
  const [state, setState] = useState<PersonaV2State>('idle')
  const [detail, setDetail] = useState<(typeof details)[number]>('hero')
  const [mouth, setMouth] = useState<Mouth | undefined>()
  const [speed, setSpeed] = useState(1)
  const [strength, setStrength] = useState(1)
  const [deformation, setDeformation] = useState(0)
  const [openness, setOpenness] = useState(1)
  const [reaction, setReaction] = useState<{ state: PersonaV2State; sequence: number }>()
  const eventSequence = useRef(0)
  const currentState = useRef<PersonaV2State>('idle')
  function selectState(next: PersonaV2State) { currentState.current = next; setReaction(undefined); setState(next) }
  const [paused, setPaused] = useState(false)
  const [replay, setReplay] = useState(0)
  const [step, setStep] = useState(0)
  const [gaze, setGaze] = useState<[number,number]>([0,0])
  const [aim, setAim] = useState(false)
  const [kind, setKind] = useState<Blink>('natural')
  const [blink, setBlink] = useState(0)
  const [boundary, setBoundary] = useState(0)
  const [meter, setMeter] = useState('')
  const [notice, setNotice] = useState('')
  const voice = useRef<SpeechSynthesisUtterance | null>(null)
  const measuring = useRef(0)
  function apply(event: PersonaEvent) {
    const next = personaStateForEvent(currentState.current, event)
    if (['greeting', 'success', 'celebration', 'error', 'reconnecting', 'interrupted', 'waking'].includes(next)) {
      currentState.current = 'idle'
      setState('idle')
      setReaction({ state: next, sequence: ++eventSequence.current })
    } else {
      selectState(next)
    }
  }

  useEffect(() => {
    const offline = () => apply('offline')
    const online = () => apply('online')
    window.addEventListener('offline', offline)
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('offline', offline)
      window.removeEventListener('online', online)
      if (voice.current) window.speechSynthesis?.cancel()
      cancelAnimationFrame(measuring.current)
    }
  }, [])

  function previewSpeech() {
    const engine = window.speechSynthesis
    const local = engine?.getVoices().find((item) => item.localService && /^ru(?:-|$)/i.test(item.lang))
    if (!local || !window.SpeechSynthesisUtterance) { setNotice('На устройстве нет локального русского голоса. Для просмотра артикуляции выбери speaking.'); return }
    engine.cancel()
    const sample = new SpeechSynthesisUtterance('Привет! Я Поли. Давай разберёмся с учебным планом.')
    voice.current = sample
    sample.voice = local
    sample.lang = local.lang
    sample.onstart = sample.onresume = () => { if (voice.current === sample) apply('speechStarted') }
    sample.onpause = () => { if (voice.current === sample) apply('speechPaused') }
    sample.onboundary = () => { if (voice.current === sample) setBoundary(value => value + 1) }
    sample.onend = () => { if (voice.current === sample) { voice.current = null; apply('speechEnded') } }
    sample.onerror = () => { if (voice.current === sample) { voice.current = null; setNotice('Синтез речи завершился ошибкой.'); apply('failed') } }
    setNotice('')
    engine.resume()
    engine.speak(sample)
  }

  function measure() {
    if (measuring.current) return
    const observed: number[] = []
    let previous = 0
    function sample(now: number) {
      if (previous) observed.push(now - previous)
      previous = now
      if (observed.length < 120) { measuring.current = requestAnimationFrame(sample); return }
      measuring.current = 0
      const average = observed.reduce((sum,value) => sum + value, 0) / observed.length
      const p95 = [...observed].sort((a,b) => a-b)[113]!
      setMeter((1000 / average).toFixed(1) + ' FPS · среднее ' + average.toFixed(2) + ' мс · p95 ' + p95.toFixed(2) + ' мс')
    }
    measuring.current = requestAnimationFrame(sample)
  }

  return (
    <main className="mx-auto max-w-[75rem] space-y-4 p-3 wrap-anywhere sm:p-7">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-display font-semibold">Persona Lab 2.0</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" aria-pressed={resolved === 'dark'} onClick={() => setMode(resolved === 'light' ? 'dark' : 'light')}>Тёмная тема</Button>
          <Button variant="outline" aria-pressed={preferences.highContrast} onClick={() => setPreferences({ highContrast: !preferences.highContrast })}>Контраст</Button>
          <Button variant="outline" aria-pressed={!preferences.motion} onClick={() => setPreferences({ motion: !preferences.motion })}>Меньше движения</Button>
        </div>
      </header>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-h2 font-semibold">{originalArtwork ? 'Оригинальная Поли' : activeArt ? artDirections[activeArt].label : directions[direction].name}</h2>
          <div className="preview-stage rounded-xl">
            <PersonaV2 key={replay} artwork={originalArtwork} direction={direction} art={activeArt} layers={layers} eye={eye} state={state} detail={detail} still={!motionEnabled} paused={paused} interactive strength={strength} deformation={deformation} openness={openness} reaction={reaction} speed={speed} gaze={aim ? gaze : undefined} mouth={mouth} step={step} blink={{ kind, sequence: blink }} boundary={boundary} label="Анимированный прототип Поли" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setPaused(!paused)}>{paused ? 'Продолжить' : 'Пауза'}</Button>
            <Button variant="outline" onClick={() => { setPaused(false); setReplay(replay+1) }}>Повторить</Button>
            <Button variant="outline" disabled={!paused} onClick={() => setStep(step+1)}>Следующий кадр</Button>
            <Button variant="ghost" onClick={measure}>Измерить кадры</Button>
          </div>
          <p role="status">{meter}</p>
        </Card>
        <Card className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Редакция"><Select value={art} onChange={(e) => setArt(e.target.value as typeof art)}><option value="source">Оригинальная рисовка</option>{Object.entries(artDirections).map(([key,item]) => <option key={key} value={key}>{item.label}</option>)}<option value="legacy">Предыдущая ревизия</option></Select></Field>
            <Field label="Концепт"><Select aria-label="Концепт" value={direction} onChange={(e) => { setDirection(e.target.value as Direction); setArt('legacy') }}>{Object.entries(directions).map(([key,item]) => <option key={key} value={key}>{item.name}</option>)}</Select></Field>
            <Field label="Состояние"><Select aria-label="Состояние" value={state} onChange={(e) => selectState(e.target.value as PersonaV2State)}>{personaStates.map((key) => <option key={key}>{key}</option>)}</Select></Field>
            <Field label="Размер"><Select aria-label="Размер" value={detail} onChange={(e) => setDetail(e.target.value as typeof detail)}>{details.map((key) => <option key={key}>{key}</option>)}</Select></Field>
            <Field label="Рот"><Select aria-label="Рот" value={mouth ?? ''} onChange={(e) => setMouth((e.target.value || undefined) as Mouth | undefined)}><option value="">По состоянию</option>{Object.keys(mouths).map((key) => <option key={key}>{key}</option>)}</Select></Field>
            <Field label="Взгляд X"><input type="range" min="-1" max="1" step=".1" value={gaze[0]} onChange={(e) => { setAim(true); setGaze([e.target.valueAsNumber,gaze[1]]) }} /></Field>
            <Field label="Взгляд Y"><input type="range" min="-1" max="1" step=".1" value={gaze[1]} onChange={(e) => { setAim(true); setGaze([gaze[0],e.target.valueAsNumber]) }} /></Field>
            <Field label="Амплитуда"><input type="range" min="0" max="1.25" step=".05" value={strength} onChange={(e) => setStrength(e.target.valueAsNumber)} /></Field>
            <Field label="Форма тела"><input type="range" min="-.12" max=".12" step=".01" value={deformation} onChange={(e) => setDeformation(e.target.valueAsNumber)} /></Field>
            <Field label="Открытие глаз"><input type="range" min=".1" max="1.35" step=".05" value={openness} onChange={(e) => setOpenness(e.target.valueAsNumber)} /></Field>
            <Field label="Скорость"><input type="range" min=".25" max="2" step=".25" value={speed} onChange={(e) => setSpeed(e.target.valueAsNumber)} /></Field>
            <Field label="Моргание"><Select aria-label="Моргание" value={kind} onChange={(e) => setKind(e.target.value as Blink)}>{gestures.map((key) => <option key={key}>{key}</option>)}</Select></Field>
            <Button variant="outline" onClick={() => setBlink(blink+1)}>Моргнуть</Button>
            <Field label="Форма глаз"><Select value={eye ?? ''} onChange={(e) => setEye((e.target.value || undefined) as ArtEye | undefined)}><option value="">По состоянию</option>{Object.keys(artEyes).map((key) => <option key={key}>{key}</option>)}</Select></Field>
          </div>
          <fieldset className="flex flex-wrap gap-3 text-sm"><legend className="font-semibold">Видимые слои</legend>{([['face','Лицо'], ['star','Звезда'], ['shadow','Тень']] as const).map(([key,label]) => <label key={key} className="flex gap-2"><input type="checkbox" checked={layers[key]} onChange={(event) => setLayers({...layers,[key]:event.target.checked})} />{label}</label>)}</fieldset>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">События приложения</summary>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(personaEvents) as PersonaEvent[]).map((event) => <Button key={event} variant="outline" onClick={() => apply(event)}>{event}</Button>)}
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button onClick={previewSpeech}>Озвучить пример</Button>
              <Button variant="outline" onClick={() => { if (voice.current) window.speechSynthesis?.pause() }}>Пауза речи</Button>
              <Button variant="outline" onClick={() => { window.speechSynthesis?.resume(); if(voice.current) apply('speechStarted') }}>Продолжить речь</Button>
              <Button variant="outline" onClick={() => { voice.current = null; window.speechSynthesis?.cancel(); apply('speechEnded') }}>Остановить речь</Button>
            </div>
            <p role="status">{notice}</p>
          </details>
        </Card>
      </div>
      <Card className="lab-section space-y-3" id="original-comparison">
        <h2 className="text-h2 font-semibold">Оригинал и анимация</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <figure className="sheet-cell"><PolyPersona label="Оригинальная Persona 1.0" size={112} star motion="none" /><figcaption>Persona 1.0</figcaption></figure>
          <figure className="sheet-cell"><PersonaV2 label="Нейтральная Persona 2.0" artwork="original" detail="medium" still /><figcaption>Persona 2.0 в покое</figcaption></figure>
          <figure className="sheet-cell"><PersonaV2 label="Persona 2.0 в движении" artwork="original" detail="medium" state={state} still={!motionEnabled} /><figcaption>Persona 2.0 в движении</figcaption></figure>
        </div>
      </Card>
      <ArtSheets art={activeArt ?? 'heritage'} onState={key => { if (!activeArt) setArt('heritage'); selectState(key); setReplay(replay+1); document.querySelector('.preview-stage')?.scrollIntoView({block:'center'}) }} />
      <Button variant="outline" aria-expanded={framesOpen} onClick={() => setFramesOpen(!framesOpen)}>Контрольные кадры</Button>
      {framesOpen && <MotionSheet />}
      <Button variant="outline" aria-expanded={enginesOpen} onClick={() => setEnginesOpen(!enginesOpen)}>Сравнить движки</Button>
      {enginesOpen && <Suspense fallback={<p role="status">Загружаю сравнение…</p>}><EngineComparison canAnimate={motionEnabled} /></Suspense>}
      <Card className="space-y-3">
        <h2 className="text-h2 font-semibold">Предыдущие концепты</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-gallery="">
          <figure className="grid justify-items-center"><PolyPersona size={112} star /><figcaption>Persona 1.0</figcaption></figure>
          {(Object.keys(directions) as Direction[]).map((key) => <figure key={key} className="grid justify-items-center"><PersonaV2 direction={key} state={state} detail="medium" still /><figcaption>{directions[key].name}</figcaption></figure>)}
        </div>
      </Card>
      <NavigationPreview art={activeArt ?? 'heritage'} still={!motionEnabled} />
      <Card className="space-y-3">
        <h2 className="text-h2 font-semibold">Каталог состояний</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {personaStates.map((key) => <button key={key} className="grid min-w-0 justify-items-center rounded-lg border border-border p-2 text-sm" aria-label={'Состояние ' + key} onClick={() => { selectState(key); setReplay(replay+1) }}><PersonaV2 direction={direction} artwork={originalArtwork} art={activeArt} state={key} detail="medium" still />{key}</button>)}
        </div>
      </Card>
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<ThemeProvider><Lab /></ThemeProvider>)
