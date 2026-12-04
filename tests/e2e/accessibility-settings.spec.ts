import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { existingChat } from './data'
import { scanAccessibility } from './axe'

const sectionLabel = 'Специальные возможности'

async function openAccessibility(page: Page) {
  const section = page.getByText(sectionLabel, { exact: true })
  await section.press('Enter')
  await expect(page.getByLabel('Размер текста', { exact: true })).toBeVisible()
}

async function mockSpeech(page: Page, localService = true) {
  await page.addInitScript((local) => {
    const calls: string[] = []
    const spoken: { text: string; rate: number; lang: string }[] = []
    Reflect.set(window, 'qaSpeech', { calls, spoken })
    class Utterance {
      rate = 1
      lang = ''
      readonly text: string
      constructor(text: string) {
        this.text = text
      }
    }
    const engine = {
      paused: false,
      getVoices: () => [{ lang: 'ru-RU', localService: local }],
      speak(value: Utterance) {
        calls.push('speak')
        spoken.push({ text: value.text, rate: value.rate, lang: value.lang })
      },
      pause() {
        this.paused = true
        calls.push('pause')
      },
      resume() {
        this.paused = false
        calls.push('resume')
      },
      cancel() {
        this.paused = false
        calls.push('cancel')
      },
    }
    Object.defineProperty(window, 'speechSynthesis', {
      value: engine,
      configurable: true,
    })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    })
  }, localService)
}

const speechEvents = (page: Page) =>
  page.evaluate(
    () =>
      Reflect.get(window, 'qaSpeech') as {
        calls: string[]
        spoken: { text: string; rate: number; lang: string }[]
      },
  )

test('applies settings, previews speech, persists and resets only accessibility preferences', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await mockSpeech(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/more')
  await page.getByRole('main').getByRole('link', { name: 'Настройки' }).click()
  await openAccessibility(page)
  const root = page.locator('html')
  const scale = page.getByLabel('Размер текста', { exact: true })
  const startingSize = parseFloat(
    await root.evaluate((el) => getComputedStyle(el).fontSize),
  )
  for (const value of [125, 150, 200, 100]) {
    await scale.selectOption(String(value))
    await expect(root).toHaveCSS(
      'font-size',
      (startingSize * value) / 100 + 'px',
    )
  }
  await page.getByRole('checkbox', { name: 'Голосовой ввод' }).uncheck()
  const contrast = page.getByRole('checkbox', {
    name: 'Повышенная контрастность',
  })
  for (const name of ['Светлая', 'Тёмная']) {
    await page.getByRole('radio', { name }).press('Space')
    const original = await root.evaluate((node) =>
      getComputedStyle(node).getPropertyValue('--muted-foreground'),
    )
    await contrast.check()
    await expect(root).toHaveAttribute('data-contrast', 'high')
    expect(
      await root.evaluate((node) =>
        getComputedStyle(node).getPropertyValue('--muted-foreground'),
      ),
    ).not.toBe(original)
    await scanAccessibility(page)
    await contrast.uncheck()
  }
  await contrast.check()
  const focus = page.getByRole('checkbox', {
    name: 'Усиленный клавиатурный фокус',
  })
  await focus.check()
  await focus.press('Tab')
  await expect(
    page.getByRole('checkbox', { name: 'Уменьшить анимации' }),
  ).toBeFocused()
  await expect(page.locator(':focus-visible')).toHaveCSS('outline-width', '4px')
  await page.keyboard.press('Space')
  await expect(root).toHaveAttribute('data-motion', 'off')
  await expect(page.locator('.app-nav-persona')).toHaveCSS(
    'animation-name',
    'none',
  )
  await page.getByLabel('Скорость речи').selectOption('1.25')
  const play = page.getByRole('button', { name: 'Прослушать пример' })
  await play.click()
  expect((await speechEvents(page)).spoken.at(0)).toEqual({
    text: 'Привет! Я Поли. Так звучит мой ответ с выбранной скоростью.',
    rate: 1.25,
    lang: 'ru-RU',
  })
  await page.getByRole('button', { name: 'Пауза', exact: true }).click()
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click()
  await page.getByRole('button', { name: 'Остановить озвучивание' }).click()
  expect((await speechEvents(page)).calls).toEqual([
    'speak',
    'pause',
    'resume',
    'cancel',
  ])
  await scale.selectOption('150')
  await page.reload()
  await openAccessibility(page)
  await expect(root).toHaveAttribute('data-contrast', 'high')
  await expect(root).toHaveAttribute('data-motion', 'off')
  await expect(scale).toHaveValue('150')
  await expect(page.getByLabel('Скорость речи')).toHaveValue('1.25')
  await page
    .getByRole('button', { name: 'Сбросить настройки доступности' })
    .click()
  await expect(scale).toHaveValue('100')
  await expect(root).toHaveCSS('font-size', startingSize + 'px')
  await expect(root).toHaveAttribute('data-contrast', 'standard')
  await expect(root).toHaveAttribute('data-strong-focus', 'false')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect(
    page.getByRole('checkbox', { name: 'Голосовой ввод' }),
  ).not.toBeChecked()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(root).toHaveAttribute('data-motion', 'off')
})

test('manual chat audio works and auto reads new answers once after SSE completion', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await mockSpeech(page)
  await page.goto('/assistant/' + existingChat)
  await page.getByRole('button', { name: 'Озвучить ответ' }).click()
  expect((await speechEvents(page)).spoken[0]?.text).toBe(
    'История первого аккаунта',
  )
  await page.getByRole('button', { name: 'Остановить озвучивание' }).click()
  await page.goto('/settings')
  await openAccessibility(page)
  await page
    .getByRole('checkbox', { name: 'Автоматически озвучивать ответы' })
    .check()
  await page.getByLabel('Скорость речи').selectOption('1.5')
  await page.goto('/assistant')
  expect((await speechEvents(page)).spoken).toHaveLength(0)
  const field = page.getByRole('textbox', { name: 'Сообщение Поли' })
  await field.fill('Проверка озвучивания')
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect
    .poll(async () => (await speechEvents(page)).spoken)
    .toEqual([
      { text: 'Первая часть. Учебный mock-ответ.', rate: 1.5, lang: 'ru-RU' },
    ])
  await page.reload()
  await expect(
    page.getByText('Учебный mock-ответ.', { exact: false }),
  ).toBeVisible()
  expect((await speechEvents(page)).spoken).toHaveLength(0)
  await qa.state({ ai: 'hold' })
  await field.fill('Остановить тестовый поток')
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect(
    page.getByRole('button', { name: 'Остановить генерацию' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Остановить генерацию' }).click()
  await expect(
    page.getByRole('button', { name: 'Отправить сообщение' }),
  ).toBeVisible()
  expect((await speechEvents(page)).spoken).toHaveLength(0)
})

test('chat text stays local when the browser only lists a remote voice', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await mockSpeech(page, false)
  await page.goto('/assistant/' + existingChat)
  await page.getByRole('button', { name: 'Озвучить ответ' }).click()
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'нужен локальный русский голос' }),
  ).toBeVisible()
  expect((await speechEvents(page)).spoken).toHaveLength(0)
})

test('disabled import leaves published schedule available and sends no import request', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/schedule/import')
      requests.push(request.method())
  })
  await page.goto('/')
  await expect(
    page
      .getByRole('main')
      .getByText(/Спроси Поли|Студент Альфа/)
      .first(),
  ).toBeVisible()
  await page.goto('/profile')
  await expect(page.getByText('Личные данные')).toBeVisible()
  await page.goto('/schedule?date=2026-11-30')
  await expect(page.getByText('Системное моделирование')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Системное моделирование')).toBeVisible()
  expect(requests).toEqual([])
})

for (const theme of ['light', 'dark']) {
  test(
    '200% interface stays usable from 320 to 1440 px in ' + theme,
    async ({ qa, page, context }) => {
      await qa.useSession()
      await context.addInitScript((value) => {
        localStorage.setItem('poly-assistant:theme', value)
        localStorage.setItem(
          'poly-assistant:preferences',
          JSON.stringify({ textScale: 200, highContrast: true }),
        )
      }, theme)
      for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 850 })
        const screens = [
          ['/settings#accessibility', 'Сбросить настройки доступности'],
          ['/schedule?date=2026-11-30', 'Системное моделирование'],
          ...(width === 320
            ? ([
                ['/', 'Быстрый доступ'],
                ['/tasks', 'Мои задачи'],
                ['/profile', 'Личные данные'],
                ['/documents', 'Найти'],
                ['/navigation', 'Учебные корпуса'],
                ['/notifications', 'Проверка уведомлений'],
                ['/more', 'Персонализация'],
              ] as const)
            : []),
          ['/assistant', 'О чём поговорим?'],
        ] as const
        for (const [path, content] of screens) {
          await page.goto(path)
          await expect(
            page.getByRole('main').getByText(content, { exact: true }),
          ).toBeVisible()
          const overflow = await page.getByRole('main').evaluate((main) => ({
            amount: main.scrollWidth - main.clientWidth,
            elements: Array.from(
              main.querySelectorAll(
                'button, a, summary, p, fieldset, section, label, input, div',
              ),
            )
              .filter(
                (node) =>
                  node.getBoundingClientRect().right >
                  main.getBoundingClientRect().right + 1,
              )
              .slice(0, 7)
              .map((node) => [
                node.tagName,
                node.className,
                node.textContent?.trim().slice(0, 55),
              ]),
          }))
          expect(
            overflow.amount,
            path + ' at ' + width + ' px ' + JSON.stringify(overflow.elements),
          ).toBeLessThanOrEqual(1)
        }
        const composer = page.getByRole('textbox', { name: 'Сообщение Поли' })
        await composer.fill(
          'Длинный вопрос про оформление пояснительной записки',
        )
        const send = page.getByRole('button', { name: 'Отправить сообщение' })
        await expect(send).toBeInViewport()
        expect(
          await send.evaluate((button) => {
            const { x, y, width, height } = button.getBoundingClientRect()
            return button.contains(
              document.elementFromPoint(x + width / 2, y + height / 2),
            )
          }),
          'Chat button at ' + width + 'px',
        ).toBe(true)
      }
    },
  )
}
