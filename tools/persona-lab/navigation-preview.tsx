
import { useState } from 'react'
import { Button } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { Select } from '@/shared/ui/fields'
import { PersonaV2 } from '@/shared/ui/persona-v2/persona'
import type { ArtDirection } from '@/shared/ui/persona-v2/art'

const layouts = { compact: 'Компактная', floating: 'Плавающая', center: 'С акцентом на Поли' } as const
const nav = [['Главная','home'],['Пары','schedule'],['Поли',null],['Задачи','tasks'],['Ещё','more']] as const satisfies ReadonlyArray<readonly [string, IconName | null]>
type Tab = (typeof nav)[number][0]

export function NavigationPreview({ art, still }: { art: ArtDirection; still: boolean }) {
  const [layout, setLayout] = useState<keyof typeof layouts>('center')
  const [tab, setTab] = useState<Tab>('Поли')
  const [keyboard, setKeyboard] = useState(false)
  const [width, setWidth] = useState(390)
  return <Card className="lab-section space-y-3" id="navigation-sheet">
    <h2 className="text-h2 font-semibold">Нижняя навигация</h2>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Панель
        <Select aria-label="Панель" value={layout} onChange={(event) => setLayout(event.target.value as keyof typeof layouts)}>
          {Object.entries(layouts).map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </Select>
      </label>
      <label className="grid gap-1 text-sm">Мобильная ширина
        <Select value={width} onChange={(event) => setWidth(Number(event.target.value))}>
          {[320, 390, 430].map(value => <option key={value} value={value}>{value} px</option>)}
        </Select>
      </label>
      <Button variant="outline" aria-pressed={keyboard} onClick={() => setKeyboard(!keyboard)}>Экранная клавиатура</Button>
    </div>
    <div className="phone-stage" data-keyboard={keyboard} style={{ width: 'min(' + width + 'px, 100vw)' }}>
      <header className="phone-header">{tab === 'Поли' ? 'Ассистент' : tab}</header>
      <div className="phone-content">
        {tab === 'Поли' && <><p className="phone-message">Чем могу помочь?</p><div className="phone-composer">Спроси Поли</div></>}
      </div>
      <nav className="preview-nav" hidden={keyboard} data-layout={layout} aria-label="Предпросмотр навигации">
        {nav.map(([title, icon]) => <button key={title} aria-label={title} aria-current={tab === title ? 'page' : undefined} type="button" className="phone-tab" onClick={() => setTab(title)}>
          <span className="phone-icon">{icon ? <Icon name={icon} /> : <PersonaV2 artwork="original" art={art} detail="small" state={tab === 'Поли' ? 'happy' : 'idle'} still={still} interactive />}</span>
          <span>{title}</span>
        </button>)}
      </nav>
      {keyboard && <div className="phone-keys" aria-label="Область экранной клавиатуры"><span /><span /><span /></div>}
    </div>
  </Card>
}
