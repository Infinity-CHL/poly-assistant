import { mkdir } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { personaStates } from '../../src/shared/ui/persona-v2/poses'

test('Persona Lab renders every static state, every direction and navigation at seven widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByLabel('Редакция').selectOption('heritage')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  const select = page.getByLabel('Состояние', { exact: true })
  for (const state of personaStates) {
    await select.selectOption(state)
    await expect(actor).toHaveAttribute('data-state', state)
    await expect(actor).toHaveAttribute('data-running', 'false')
  }
  for(const direction of ['original','organic','expressive']) {
    await page.getByLabel('Концепт', {exact:true}).selectOption(direction)
    await expect(actor).toHaveAttribute('data-direction',direction)
  }
  for(const width of [320,360,390,430,768,1024,1440]) {
    await page.setViewportSize({width,height:900})
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
  await page.getByRole('button',{name:'Контраст',exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('data-contrast','high')
  await page.getByRole('button',{name:'Тёмная тема',exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  if (process.env.PERSONA_CAPTURE === '1') {
    await mkdir('docs/screenshots/persona', {recursive:true})
    const gallery = page.locator('[data-gallery]')
    await select.selectOption('happy')
    await gallery.screenshot({path:'docs/screenshots/persona/concepts-dark.png'})
    await page.getByRole('button',{name:'Тёмная тема',exact:true}).click()
    await page.getByRole('button',{name:'Контраст',exact:true}).click()
    await gallery.screenshot({path:'docs/screenshots/persona/concepts-light.png'})
    await page.getByRole('heading',{name:'Каталог состояний'}).locator('..').screenshot({path:'docs/screenshots/persona/states.png'})
    await page.setViewportSize({width:390,height:844})
    const navigation = page.getByRole('heading',{name:'Нижняя навигация'}).locator('..')
    await navigation.screenshot({path:'docs/screenshots/persona/navigation-mobile.png'})
  }
})

test('app events, keyboard focus, large text and rendering lifecycle work together', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 3800 })
  await page.goto('/')
  await page.getByLabel('Редакция').selectOption('heritage')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  const nav = page.getByRole('navigation', { name: 'Предпросмотр навигации' })
  await expect(actor).toHaveAttribute('data-running', 'true')
  await expect(nav.locator('svg[data-persona-v2]')).toHaveAttribute('data-running', 'true')
  await page.getByText('События приложения', { exact: true }).click()
  await page.getByRole('button', { name: 'requestStarted', exact: true }).click()
  await expect(actor).toHaveAttribute('data-state', 'thinking')
  await page.getByRole('button', { name: 'chunkReceived', exact: true }).click()
  await expect(actor).toHaveAttribute('data-state', 'responding')
  await context.setOffline(true)
  await expect(actor).toHaveAttribute('data-state', 'offline')
  await page.getByRole('button', { name: 'taskCompleted', exact: true }).click()
  await expect(actor).toHaveAttribute('data-state', 'offline')
  await context.setOffline(false)
  await expect(actor).toHaveAttribute('data-state', 'reconnecting')
  await expect(actor).toHaveAttribute('data-state', 'idle')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(actor).toHaveAttribute('data-running', 'false')
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false })
    document.dispatchEvent(new Event('visibilitychange'))
    document.documentElement.dataset.textScale = '200'
  })
  await expect(actor).toHaveAttribute('data-running', 'true')
  await page.setViewportSize({ width: 320, height: 720 })
  for (const layout of ['compact', 'floating', 'center']) {
    await page.getByLabel('Панель', { exact: true }).selectOption(layout)
    await nav.getByRole('button', { name: 'Пары' }).focus()
    await page.keyboard.press('Enter')
    await expect(nav.getByRole('button', { name: 'Пары' })).toHaveAttribute('aria-current', 'page')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }
})

test('Persona animates, pauses, steps, resumes and reports measured frame times', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Редакция').selectOption('heritage')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  await expect(actor).toHaveAttribute('data-running','true')
  await page.getByLabel('Состояние',{exact:true}).selectOption('celebration')
  await expect(actor).toHaveAttribute('data-state','celebration')
  const coat = actor.locator('[data-part=coat]')
  const initial = await coat.getAttribute('d')
  await expect(coat).not.toHaveAttribute('d',initial!)
  await page.getByRole('button',{name:'Пауза',exact:true}).click()
  await expect(actor).toHaveAttribute('data-running','false')
  const paused = await coat.getAttribute('d')
  await page.getByRole('button',{name:'Следующий кадр',exact:true}).click()
  await expect(coat).not.toHaveAttribute('d',paused!)
  await page.getByRole('button',{name:'Продолжить',exact:true}).click()
  await expect(actor).toHaveAttribute('data-running','true')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const snapshot = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics')
    const heap = await cdp.send('Runtime.getHeapUsage')
    return { task: metrics.find(metric => metric.name === 'TaskDuration')!.value, heap: heap.usedSize }
  }
  const start = await snapshot()
  const startedAt = Date.now()
  await page.getByRole('button',{ name:'Измерить кадры' }).click()
  const result = page.getByRole('status').filter({ hasText: /FPS/ })
  await expect(result).toBeVisible()
  const end = await snapshot()
  console.log('Persona benchmark:', await result.innerText(), 'renderer task ms:', Math.round((end.task - start.task) * 1000), 'window ms:', Date.now() - startedAt, 'heap bytes:', start.heap, '→', end.heap)
  await cdp.detach()
  if (process.env.PERSONA_CAPTURE === '1') {
    await page.getByLabel('Состояние', {exact:true}).selectOption('idle')
    await page.getByRole('button',{name:'Пауза',exact:true}).click()
    await page.getByLabel('Состояние', {exact:true}).selectOption('celebration')
    const stage = actor.locator('..')
    for (const [phase, frames] of [['anticipation', 10], ['apex', 17], ['landing', 21]] as const) {
      for (let frame = 0; frame < frames; frame++) {
        const before = await coat.getAttribute('d')
        await page.getByRole('button',{name:'Следующий кадр',exact:true}).click()
        await expect(coat).not.toHaveAttribute('d',before!)
      }
      await stage.screenshot({path:'docs/screenshots/persona/' + phase + '.png'})
    }
    await page.getByRole('button',{name:'Продолжить',exact:true}).click()
  }
  const catalog = page.getByRole('heading', { name: 'Каталог состояний' })
  await catalog.scrollIntoViewIfNeeded()
  await expect(actor).toHaveAttribute('data-running','false')
})
