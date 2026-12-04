import { mkdir } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { personaStates } from '../../src/shared/ui/persona-v2/poses'

const captures = 'docs/screenshots/persona/original'
const record = process.env.PERSONA_ORIGINAL_CAPTURE === '1'

async function neutralFrame(node: Locator) {
  const panel = node.locator('xpath=ancestor::figure')
  await panel.evaluate(element => {
    Object.assign(element.style, {
      position: 'fixed', inset: '24px auto auto 24px', width: '220px', zIndex: '1000',
    })
  })
  try {
    return await node.screenshot({ animations: 'disabled', scale: 'css' })
  } finally {
    await panel.evaluate(element => element.removeAttribute('style'))
  }
}

async function pixelDifference(page: Page, reference: Buffer, rig: Buffer) {
  return page.evaluate(async (source) => {
    const decode = (base64: string) => createImageBitmap(new Blob([
      Uint8Array.from(atob(base64), character => character.charCodeAt(0)),
    ], { type: 'image/png' }))
    const [first, second] = await Promise.all(source.map(decode))
    if (first!.width !== second!.width || first!.height !== second!.height) return -1
    const canvas = new OffscreenCanvas(first!.width, first!.height)
    const context = canvas.getContext('2d')!
    const read = (sample: ImageBitmap) => {
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(sample, 0, 0)
      return context.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const a = read(first!), b = read(second!)
    let count = 0
    for (let pixel = 0; pixel < a.length; pixel += 4) {
      if ([0, 1, 2, 3].some(offset => a[pixel + offset] !== b[pixel + offset])) count++
    }
    first!.close()
    second!.close()
    return count
  }, [reference.toString('base64'), rig.toString('base64')])
}

test('neutral original rig has exactly the same raster as Persona 1.0 in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' })
  await page.goto('/')
  const baseline = page.getByRole('img', { name: 'Оригинальная Persona 1.0' })
  const rig = page.getByRole('img', { name: 'Нейтральная Persona 2.0' })
  await expect(rig).toHaveAttribute('data-motion-state', 'idle')
  await expect(rig).toHaveAttribute('viewBox', '0 0 128 102')
  for (const theme of ['light', 'dark']) {
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    const difference = await pixelDifference(page, await neutralFrame(baseline), await neutralFrame(rig))
    console.log('Original pixels (' + theme + '): ' + difference)
    expect(difference).toBe(0)
    if (record) {
      await mkdir(captures, { recursive: true })
      await page.locator('#original-comparison').screenshot({ path: captures + '/comparison-' + theme + '.png' })
    }
    if (theme === 'light') await page.getByRole('button', { name: 'Тёмная тема' }).click()
  }
})

test('original rig swaps through all 33 poses and keeps authored motion', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1300 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
  const states = page.getByLabel('Состояние', { exact: true })
  const coat = actor.locator('[data-part=coat]')
  const initial = await coat.getAttribute('d')
  for (const state of personaStates) {
    await states.selectOption(state)
    await expect(actor).toHaveAttribute('data-motion-state', state)
    await expect(actor).toHaveAttribute('data-running', 'false')
    await expect(coat).toHaveAttribute('d', initial!)
  }
  await states.selectOption('idle')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByLabel('Моргание', { exact: true }).selectOption('wink')
  await page.getByRole('button', { name: 'Моргнуть', exact: true }).click()
  const eyes = actor.locator('[data-part$="-eye"]')
  await expect.poll(async () => eyes.evaluateAll(nodes => nodes.map(node => Number(node.getAttribute('ry')))), {
    intervals: [20, 20, 30, 30, 30, 30], timeout: 500,
  }).not.toEqual([7, 7])
  await states.selectOption('celebration')
  await expect(coat).not.toHaveAttribute('d', initial!)
  await states.selectOption('speaking')
  const mouth = actor.locator('[data-part=mouth]')
  const speakingStart = await mouth.getAttribute('d')
  await expect(mouth).not.toHaveAttribute('d', speakingStart!)
  await states.selectOption('idle')
  await expect(coat).toHaveAttribute('d', initial!)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(coat).toHaveAttribute('d', initial!)
  await expect(actor).toHaveAttribute('data-running', 'false')
})

test('records the original artwork in motion', async ({ browser, baseURL }) => {
  test.skip(!record, 'Enable PERSONA_ORIGINAL_CAPTURE to record a review clip')
  await mkdir(captures, { recursive: true })
  const context = await browser.newContext({
    baseURL, viewport: { width: 1000, height: 750 },
    recordVideo: { dir: 'test-results/persona/capture', size: { width: 1000, height: 750 } },
  })
  const page = await context.newPage()
  const video = page.video()
  try {
    await page.goto('/')
    const actor = page.getByRole('img', { name: 'Анимированный прототип Поли' })
    const state = page.getByLabel('Состояние', { exact: true })
    for (const pose of ['idle', 'greeting', 'thinking', 'speaking', 'celebration', 'sleeping', 'idle']) {
      await state.selectOption(pose)
      await actor.scrollIntoViewIfNeeded()
      await expect(actor).toHaveAttribute('data-motion-state', pose)
      await page.waitForTimeout(1400)
    }
  } finally {
    await context.close()
  }
  await video?.saveAs(captures + '/movement.webm')
})
