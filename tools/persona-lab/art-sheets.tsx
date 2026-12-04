
import type { ReactNode } from 'react'
import { Card } from '@/shared/ui/surfaces'
import { PersonaV2 } from '@/shared/ui/persona-v2/persona'
import { artDirections, artEye, artEyes, artMouth, artMouths, reviewStates, type ArtDirection } from '@/shared/ui/persona-v2/art'
import { PolyPersona } from '@/shared/ui/poly-persona'
import type { PersonaV2State } from '@/shared/ui/persona-v2/poses'

export const reviewLabels: Record<(typeof reviewStates)[number], string> = {
  idle: 'Ожидание', greeting: 'Приветствие', listening: 'Слушает', thinking: 'Думает',
  responding: 'Начинает ответ', speaking: 'Говорит', celebration: 'Радуется', sleeping: 'Спит',
}
export const reviewMoments = [0, 390, 1070] as const

function Sheet({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <Card className="lab-section space-y-3" id={id} aria-labelledby={id + '-title'}>
    <h2 className="text-h2 font-semibold" id={id + '-title'}>{title}</h2>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{children}</div>
  </Card>
}

const eyeLabels = ['Нейтральные', 'Полуприкрытые', 'Радость', 'Сон', 'Любопытство', 'Удивление', 'Подмигивание']
const mouthLabels = ['Улыбка', 'Широкая улыбка', 'Закрытая улыбка', 'Смех', 'Удивление', 'Речь', 'Раздумье', 'Обеспокоенность', 'Сочувствие', 'Спокойствие', 'Сон', 'Грусть', 'Уверенность']

export function ArtSheets({ art, onState }: { art: ArtDirection; onState: (state: PersonaV2State) => void }) {
  return <>
    <Sheet id="model-sheet" title="Пропорции и ракурсы">
      <figure className="sheet-cell"><PolyPersona size={112} star /><figcaption>Persona 1.0</figcaption></figure>
      {(Object.keys(artDirections) as ArtDirection[]).map((direction) => <figure key={direction} className="sheet-cell">
        <PersonaV2 art={direction} detail="medium" still /><figcaption>{artDirections[direction].label}</figcaption>
      </figure>)}
      <figure className="sheet-cell model-guides"><PersonaV2 art={art} detail="medium" still /><figcaption>Фронтальный ракурс</figcaption></figure>
      <figure className="sheet-cell"><PersonaV2 art={art} detail="medium" poseTurn={-.62} still /><figcaption>Поворот влево</figcaption></figure>
      <figure className="sheet-cell"><PersonaV2 art={art} detail="medium" poseTurn={.62} still /><figcaption>Поворот вправо</figcaption></figure>
      <figure className="sheet-cell"><PersonaV2 art={art} detail="medium" deformation={-.15} still /><figcaption>Подготовка к прыжку</figcaption></figure>
      <figure className="sheet-cell"><PersonaV2 art={art} detail="medium" deformation={.17} still /><figcaption>Растяжение</figcaption></figure>
    </Sheet>
    <Sheet id="expression-sheet" title="Восемь базовых состояний">
      {reviewStates.map((state) => <button key={state} className="sheet-cell" type="button" onClick={() => onState(state)}>
        <PersonaV2 art={art} detail="medium" state={state} still /><span>{reviewLabels[state]}</span>
      </button>)}
    </Sheet>
    <Sheet id="eye-sheet" title="Формы глаз">
      {Object.values(artEyes).map(([left, right, curve], i) => <figure className="sheet-cell" key={eyeLabels[i]}>
        <svg viewBox="0 0 52 28" width="100" aria-hidden="true" className="shape-swatch">
          <g fill="#fffcff"><path d={artEye(left, curve)} transform="translate(16 15) rotate(-12)" /><path d={artEye(right,curve)} transform="translate(35 13) rotate(-12)" /></g>
        </svg><figcaption>{eyeLabels[i]}</figcaption>
      </figure>)}
    </Sheet>
    <Sheet id="mouth-sheet" title="Формы рта">
      {Object.values(artMouths).map((values, i) => <figure className="sheet-cell" key={mouthLabels[i]}>
        <svg viewBox="59 69 34 31" width="72" aria-hidden="true" className="shape-swatch"><path d={artMouth(values)} fill="#fffcff" /></svg>
        <figcaption>{mouthLabels[i]}</figcaption>
      </figure>)}
    </Sheet>
  </>
}

export function MotionSheet() {
  return <Card className="lab-section space-y-3" id="motion-sheet">
    <h2 className="text-h2 font-semibold">Контрольные кадры</h2>
    <div className="review-grid">
      <span /><span>Начало</span><span>Переход</span><span>Конец</span>
      {reviewStates.map(state => <div key={state} className="contents">
        <span>{reviewLabels[state]}</span>
        {reviewMoments.map(at => <PersonaV2 key={at} art="heritage" state={state} sampleAt={at} detail="medium" still />)}
      </div>)}
    </div>
  </Card>
}
