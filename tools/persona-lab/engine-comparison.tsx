
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react'
import { MotionPath } from './engine-adapters.mjs'
import { interpolate } from 'flubber'
import { Button } from '@/shared/ui/button'
import { Card } from '@/shared/ui/surfaces'
import { artCoat, artEye, artMouth, artMouths } from '@/shared/ui/persona-v2/art'
const RivePreview = lazy(() => import('./rive-preview'))

const poses = [artCoat('heritage'), artCoat('heritage', -.11, .09, -3), artCoat('heritage', .12, -.065, 6), artCoat('heritage')]
const at = [0, .23, .54, 1]
const flubber = poses.slice(1).map((next, i) => interpolate(poses[i]!, next, { maxSegmentLength: 3 }))
const asCss = (path: string) => 'path("' + path + '")'

type Engine = 'motion' | 'waapi' | 'flubber'

function Sample({ engine, playing }: { engine: Engine; playing: boolean }) {
  const shape = useRef<SVGPathElement>(null)
  const id = useId()
  useEffect(() => {
    const node = shape.current
    if (!playing || !node || engine === 'motion') return
    if (engine === 'waapi') {
      const timeline = node.animate(poses.map((path, i) => ({ d: asCss(path), offset: at[i] })), {
        duration: 1100, easing: 'ease-in-out', iterations: Infinity,
      })
      return () => timeline.cancel()
    }
    let token = 0
    let origin: number | undefined
    const render = (now: number) => {
      origin ??= now
      const time = ((now - origin) % 1100) / 1100
      const index = time < at[1]! ? 0 : time < at[2]! ? 1 : 2
      const progress = (time - at[index]!) / (at[index + 1]! - at[index]!)
      const p = progress * progress * (3 - 2 * progress)
      node.setAttribute('d', flubber[index]!(p))
      token = requestAnimationFrame(render)
    }
    token = requestAnimationFrame(render)
    return () => { cancelAnimationFrame(token); node.setAttribute('d', poses[0]!) }
  }, [engine, playing])
  return <svg viewBox="0 0 154 126" width="154" aria-hidden="true">
    <defs><radialGradient id={id} cx=".29" cy=".15" r=".92">
      <stop stopColor="#bdaaff" /><stop offset=".47" stopColor="#8666ed" /><stop offset=".8" stopColor="#6143c9" /><stop offset="1" stopColor="#8269e1" />
    </radialGradient></defs>
    {engine === 'motion'
      ? <MotionPath data-engine-path="" initial={false} animate={{ d: playing ? poses : poses[0]! }} transition={playing ? { duration: 1.1, repeat: Infinity, times: at, ease: 'easeInOut' } : { duration: 0 }} d={poses[0]} fill={'url(#' + id + ')'} />
      : <path data-engine-path="" ref={shape} d={poses[0]} fill={'url(#' + id + ')'} />}
    <g fill="#fffcff">
      <path d={artEye(1, 0)} transform="translate(56 69) rotate(-12)" />
      <path d={artEye(1, 0)} transform="translate(88 65) rotate(-12)" />
      <path d={artMouth(artMouths.smile)} />
    </g>
    <path d="M133 15q1 6 7 7-6 1-7 7-1-6-7-7 6-1 7-7Z" fill="#6143c9" />
  </svg>
}

export default function EngineComparison({ canAnimate }: { canAnimate: boolean }) {
  const [playing, setPlaying] = useState(false)
  const [file, setFile] = useState<{ buffer: ArrayBuffer; name: string }>()
  const [fileError, setFileError] = useState('')
  return <Card className="lab-section space-y-3">
    <h2 className="text-h2 font-semibold">Сравнение движков</h2>
    <p className="text-sm text-muted-foreground">Три реализации одного перехода контура. Лицо зафиксировано для сравнения формы.</p>
    <Button variant="outline" aria-pressed={playing && canAnimate} disabled={!canAnimate} onClick={() => setPlaying(!playing)}>{playing && canAnimate ? 'Остановить сравнение' : 'Запустить сравнение'}</Button>
    <div className="grid gap-3 sm:grid-cols-3">
      {(['motion', 'waapi', 'flubber'] as const).map((engine) => <figure key={engine} data-engine={engine} className="sheet-cell">
        <Sample engine={engine} playing={playing && canAnimate} />
        <figcaption>{engine === 'motion' ? 'Motion for React' : engine === 'waapi' ? 'SVG + WAAPI' : 'Flubber'}</figcaption>
      </figure>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <figure className="sheet-cell"><img src={new URL('../../docs/screenshots/persona/revision/rive-blink.png', import.meta.url).href} alt="Поли в середине моргания в Rive CLI" width="154" /><figcaption>Rive CLI · кадр прототипа</figcaption></figure>
      <div className="sheet-cell">
        <label className="grid gap-2 text-sm">Rive React Runtime
          <input type="file" accept=".riv" className="w-full min-w-0 text-sm" onChange={async event => {
            const selected = event.currentTarget.files?.[0]
            if (!selected) return
            setFile(undefined)
            if (!selected.name.toLowerCase().endsWith('.riv') || selected.size > 5 * 1024 * 1024) { setFileError('Выберите файл .riv размером до 5 МБ.'); return }
            try { setFile({ buffer: await selected.arrayBuffer(), name: selected.name }); setFileError('') }
            catch { setFileError('Файл недоступен. Выберите его ещё раз.') }
          }} />
        </label>
        {fileError && <p role="status">{fileError}</p>}
        {file && <Suspense fallback={<p role="status">Загружаю Rive Runtime…</p>}><RivePreview key={file.name + file.buffer.byteLength} buffer={file.buffer} autoplay={canAnimate} /></Suspense>}
      </div>
    </div>
  </Card>
}
