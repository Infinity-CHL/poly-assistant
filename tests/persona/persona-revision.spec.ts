
import { mkdir } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { reviewStates } from '../../src/shared/ui/persona-v2/art'

const captures = 'docs/screenshots/persona/revision'
const recording = process.env.PERSONA_RECORD === '1'

test('revision sheets, mobile navigation, and reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 1210 })
  await page.goto('/')
  await page.getByLabel('Редакция').selectOption('heritage')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  await expect(actor).toHaveAttribute('data-art', 'heritage')
  await expect(actor.locator('[data-part=coat]')).not.toHaveAttribute('d', /NaN|Infinity/)
  await expect(page.locator('#expression-sheet button')).toHaveCount(8)
  await expect(page.locator('#eye-sheet figure')).toHaveCount(7)
  await expect(page.locator('#mouth-sheet figure')).toHaveCount(13)
  await page.getByRole('button', { name: 'Контрольные кадры', exact: true }).click()
  await expect(page.locator('#motion-sheet [data-art]')).toHaveCount(24)
  await page.locator('#motion-sheet').scrollIntoViewIfNeeded()
  if (recording) {
    await mkdir(captures, { recursive: true })
    for (const sheet of ['model', 'expression', 'eye', 'mouth', 'motion']) {
      await page.locator('#' + sheet + '-sheet').screenshot({ path: captures + '/' + sheet + '-sheet.png' })
    }
    await page.getByRole('button', { name: 'Тёмная тема' }).click()
    await page.locator('#model-sheet').screenshot({ path: captures + '/model-sheet-dark.png' })
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 430, height: 780 })
  const phone = page.locator('.phone-stage')
  for (const [layout, width] of [['compact', 320], ['floating', 390], ['center', 430]] as const) {
    await page.setViewportSize({ width, height: 780 })
    await page.getByLabel('Панель', { exact: true }).selectOption(layout)
    await page.getByLabel('Мобильная ширина').selectOption(String(width))
    await expect(phone.getByRole('button', { name: 'Поли' })).toBeVisible()
    expect(Math.round((await phone.boundingBox())!.width)).toBe(width)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (recording) await phone.screenshot({ path: captures + '/nav-' + layout + '.png' })
  }
  await page.getByRole('button', { name: 'Экранная клавиатура' }).click()
  await expect(phone.getByRole('navigation')).toBeHidden()
  await expect(phone.getByLabel('Область экранной клавиатуры')).toBeVisible()
  await actor.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-running', 'false')
})

test('Motion, WAAPI and Flubber actually change the contour', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Сравнить движки' }).click()
  const motion = page.locator('[data-engine=motion] [data-engine-path]')
  const waapi = page.locator('[data-engine=waapi] [data-engine-path]')
  const flubber = page.locator('[data-engine=flubber] [data-engine-path]')
  const before = await Promise.all([motion.getAttribute('d'), waapi.evaluate(node => getComputedStyle(node).d), flubber.getAttribute('d')])
  await page.getByRole('button', { name: 'Запустить сравнение' }).click()
  await expect(motion).not.toHaveAttribute('d', before[0]!)
  await expect.poll(() => waapi.evaluate(node => getComputedStyle(node).d)).not.toBe(before[1])
  await expect(flubber).not.toHaveAttribute('d', before[2]!)
  await page.getByRole('button', { name: 'Остановить сравнение' }).click()
  await expect(flubber).toHaveAttribute('d', before[2]!)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('button', { name: 'Запустить сравнение' })).toBeDisabled()
})

test('word boundaries, pause, stop and offline fallback remain local', async ({ page, context }) => {
  await page.addInitScript(() => {
    class TestUtterance {
      onstart?: () => void
      onpause?: () => void
      onresume?: () => void
      onboundary?: () => void
    }
    let current: TestUtterance | undefined
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: TestUtterance })
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ localService: true, lang: 'ru-RU' }],
      speak: (sample: TestUtterance) => { current = sample; sample.onstart?.() },
      pause: () => current?.onpause?.(),
      resume: () => current?.onresume?.(),
      cancel: () => { current = undefined },
    } })
    window.addEventListener('persona-word', () => current?.onboundary?.())
  })
  await page.goto('/')
  await page.getByLabel('Редакция').selectOption('heritage')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  await page.getByText('События приложения', { exact: true }).click()
  await page.getByRole('button', { name: 'Озвучить пример' }).click()
  await actor.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-state', 'speaking')
  const mouth = actor.locator('[data-part=mouth]')
  const initial = await mouth.getAttribute('d')
  await page.evaluate(() => window.dispatchEvent(new Event('persona-word')))
  await expect(mouth).not.toHaveAttribute('d', initial!)
  await page.getByRole('button', { name: 'Пауза речи' }).click()
  await actor.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-state', 'paused')
  await page.getByRole('button', { name: 'Продолжить речь' }).click()
  await actor.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-state', 'speaking')
  await page.getByRole('button', { name: 'Остановить речь' }).click()
  await actor.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-state', 'idle')
  await context.setOffline(true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(actor).toHaveAttribute('data-state', 'offline')
  await expect(actor).toHaveAttribute('data-running', 'false')
  await expect(actor.locator('[data-part=coat]')).not.toHaveAttribute('d', /NaN|Infinity/)
})

test('React Runtime plays a local official fixture without network', async ({ page, context }) => {
  const sample = process.env.PERSONA_RIVE_SAMPLE
  test.skip(!sample, 'Pass the local path of the official ball.riv fixture via PERSONA_RIVE_SAMPLE')
  const browserNetwork: string[] = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    browserNetwork.push(url.hostname)
    return route.abort()
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Сравнить движки' }).click()
  await page.getByLabel('Rive React Runtime').setInputFiles(sample!)
  await expect(page.getByText('Файл открыт в Rive Runtime.')).toBeVisible()
  expect(browserNetwork).toEqual([])
})

test('records the eight review motions at the authored timing', async ({ browser, baseURL }) => {
  test.skip(!recording, 'Set PERSONA_RECORD=1 to regenerate the review clip')
  await mkdir(captures, { recursive: true })
  const context = await browser.newContext({ baseURL, viewport: { width: 900, height: 680 }, recordVideo: { dir: 'test-results/persona/capture', size: { width: 900, height: 680 } } })
  const page = await context.newPage()
  const video = page.video()
  try {
    await page.goto('/')
    await page.getByLabel('Редакция').selectOption('heritage')
    const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
    await actor.scrollIntoViewIfNeeded()
    const select = page.getByLabel('Состояние', { exact: true })
    for (const state of reviewStates) {
      await select.selectOption(state)
      await expect(actor).toHaveAttribute('data-state', state)
      await page.waitForTimeout(state === 'speaking' || state === 'sleeping' ? 1600 : 1250)
    }
  } finally {
    await context.close()
  }
  await video?.saveAs(captures + '/eight-motions.webm')
})
