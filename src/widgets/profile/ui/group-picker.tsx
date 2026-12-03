import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { matchesGroup } from '@/entities/schedule'
import { Button, IconButton } from '@/shared/ui/button'
import { SearchInput } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { cn } from '@/shared/lib/utils'

export function GroupPicker({
  groups,
  value,
  onChange,
  loading,
  failed,
  retry,
  errorId,
}: {
  groups?: { id: string; code: string }[]
  value: string
  onChange: (group: string) => void
  loading: boolean
  failed: boolean
  retry: () => void
  errorId?: string
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const focusSearch = useRef(false)
  const drag = useRef<{ id: number; x: number; y: number }>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<string>()
  const [position, setPosition] = useState<CSSProperties>()
  const selected = groups?.find((group) => group.id === value)
  const matches =
    groups?.filter((group) => matchesGroup(group.code, search)) ?? []
  const activeIndex = matches.findIndex((group) => group.id === active)

  useEffect(() => {
    if (!open) return
    const visual = window.visualViewport
    function fit() {
      const field = trigger.current?.getBoundingClientRect()
      if (!field) return
      const height = visual?.height ?? innerHeight
      setPosition({
        '--picker-height': height + 'px',
        '--picker-bottom':
          Math.max(0, innerHeight - height - (visual?.offsetTop ?? 0)) + 'px',
        '--picker-left':
          Math.max(8, Math.min(field.left, innerWidth - 360)) + 'px',
        '--picker-top':
          Math.max(8, Math.min(field.bottom + 8, height - 335)) + 'px',
      } as CSSProperties)
    }
    fit()
    if (focusSearch.current || matchMedia('(min-width: 40rem)').matches)
      searchInput.current?.focus({ preventScroll: true })
    visual?.addEventListener('resize', fit)
    visual?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      visual?.removeEventListener('resize', fit)
      visual?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [open])

  function choose(group: string) {
    if (group !== value) onChange(group)
    setOpen(false)
  }

  return (
    <div className="grid min-w-0 gap-1">
      <span id={id + '-label'} className="text-sm font-medium">
        Учебная группа
      </span>
      <button
        ref={trigger}
        type="button"
        aria-invalid={Boolean(errorId) || undefined}
        aria-describedby={errorId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        aria-labelledby={id + '-label ' + id + '-value'}
        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-control-border bg-surface px-3 text-left hover:bg-muted"
        onClick={(event) => {
          focusSearch.current = event.detail === 0
          setSearch('')
          setActive(value)
          setOpen(true)
        }}
      >
        <span id={id + '-value'}>
          {selected?.code ?? (loading ? 'Загружаем группы…' : 'Выбрать группу')}
        </span>
        <Icon name="down" className="text-muted-foreground" />
      </button>
      <MotionDialog
        id={id}
        open={open}
        onDismiss={() => setOpen(false)}
        aria-labelledby={id + '-title'}
        className="group-picker-dialog"
        style={position}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return
          const box = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < box.left ||
            event.clientX >= box.right ||
            event.clientY < box.top ||
            event.clientY >= box.bottom
          )
            setOpen(false)
        }}
      >
        <div className="flex min-h-0 flex-col gap-3">
          <div
            className="group-picker-heading flex shrink-0 items-center justify-between gap-2"
            onPointerDown={(event) => {
              if (
                event.pointerType !== 'touch' ||
                !event.isPrimary ||
                (event.target as Element).closest('button')
              )
                return
              drag.current = {
                id: event.pointerId,
                x: event.clientX,
                y: event.clientY,
              }
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerUp={(event) => {
              const start = drag.current
              drag.current = null
              if (
                event.currentTarget.clientWidth &&
                start?.id === event.pointerId &&
                matchMedia('(max-width: 39.99rem)').matches &&
                event.clientY - start.y >= 55 &&
                event.clientY - start.y >
                  Math.abs(event.clientX - start.x) * 1.5
              )
                setOpen(false)
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
          >
            <h2 id={id + '-title'} className="text-h3 font-semibold">
              Учебная группа
            </h2>
            <IconButton
              aria-label="Закрыть выбор группы"
              onClick={() => setOpen(false)}
            >
              <Icon name="close" />
            </IconButton>
          </div>
          <SearchInput
            ref={searchInput}
            role="combobox"
            aria-label="Поиск учебной группы"
            aria-expanded={open}
            aria-controls={id + '-list'}
            aria-autocomplete="list"
            aria-activedescendant={
              activeIndex === -1 ? undefined : id + '-option-' + active
            }
            placeholder="Например, 261-322"
            maxLength={40}
            value={search}
            onChange={(event) => {
              setSearch(event.currentTarget.value)
              setActive(undefined)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                const choice =
                  matches[activeIndex] ??
                  (matches.length === 1 ? matches[0] : undefined)
                if (choice) choose(choice.id)
              }
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
              event.preventDefault()
              if (!matches.length) return
              const offset = event.key === 'ArrowDown' ? 1 : -1
              const index =
                activeIndex === -1
                  ? offset === 1
                    ? 0
                    : matches.length - 1
                  : (activeIndex + offset + matches.length) % matches.length
              const group = matches[index]!
              setActive(group.id)
              document
                .getElementById(id + '-option-' + group.id)
                ?.scrollIntoView({ block: 'nearest' })
            }}
          />
          {loading && !groups && (
            <SkeletonStatus label="Загружаем группы…" className="grid gap-2">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-10" />
              ))}
            </SkeletonStatus>
          )}
          {failed && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p role="alert">Справочник групп недоступен.</p>
              <Button variant="ghost" onClick={retry}>
                Повторить
              </Button>
            </div>
          )}
          {!loading && !failed && !matches.length && (
            <p role="status" className="py-2 text-sm text-muted-foreground">
              {search
                ? 'Группы с таким номером не найдены.'
                : 'В справочнике пока нет групп.'}
            </p>
          )}
          <div
            id={id + '-list'}
            role="listbox"
            aria-label="Номера групп"
            className="min-h-0 overflow-y-auto overscroll-contain [max-height:min(20rem,calc(var(--picker-height,100dvh)-10rem))]"
          >
            {matches.map((group) => (
              <div
                role="option"
                aria-selected={value === group.id}
                id={id + '-option-' + group.id}
                key={group.id}
                onClick={() => choose(group.id)}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center justify-between rounded-md px-3 text-sm hover:bg-muted',
                  active === group.id && 'bg-muted',
                  value === group.id &&
                    'bg-accent font-semibold text-accent-foreground',
                )}
              >
                {group.code}
                {value === group.id && <Icon name="check" />}
              </div>
            ))}
          </div>
        </div>
      </MotionDialog>
    </div>
  )
}
