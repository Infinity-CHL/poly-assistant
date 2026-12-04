const navigationKeys = new Set([
  'Tab',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Escape',
])

export function initFocusInput() {
  const root = document.documentElement

  function clearTouch() {
    delete root.dataset.focusInput
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isPrimary) return
      if (event.pointerType === 'touch' || event.pointerType === 'pen')
        root.dataset.focusInput = 'touch'
      else clearTouch()
    },
    true,
  )

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey)
        return
      const target = event.target
      const editing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.matches(
            'input:not([type=button],[type=checkbox],[type=radio],[type=submit]), textarea, select',
          ))
      if (
        navigationKeys.has(event.key) ||
        (!editing && (event.key === 'Enter' || event.key === ' '))
      )
        clearTouch()
    },
    true,
  )

  document.addEventListener(
    'click',
    (event) => {
      // Assistive activation can emit a click without a preceding key or pointer event.
      if (
        event.detail === 0 &&
        !(event instanceof PointerEvent && event.pointerType)
      )
        clearTouch()
    },
    true,
  )
}
