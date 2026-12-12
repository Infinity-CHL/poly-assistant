import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { emailFor, existingChat, otp, password } from './data'
import { scanAccessibility } from './axe'

const sectionLabel = 'Специальные возможности'

async function openAccessibility(page: Page) {
  if (!page.url().endsWith('#accessibility'))
    await page
      .getByRole('link', { name: new RegExp(sectionLabel) })
      .press('Enter')
  await expect(
    page.getByRole('group', { name: 'Размер текста', exact: true }),
  ).toBeVisible()
}

const standardVoice = {
  voiceURI: 'ru-standard',
  name: 'Ирина',
  lang: 'ru-RU',
  localService: true,
  default: true,
}
const premiumVoice = {
  voiceURI: 'ru-enhanced',
  name: 'Милена (улучшенная)',
  lang: 'ru-RU',
  localService: true,
  default: false,
}
const remoteVoice = {
  voiceURI: 'ru-remote',
  name: 'Сетевой голос',
  lang: 'ru-RU',
  localService: false,
  default: true,
}

async function mockSpeech(
  page: Page,
  initial: SpeechSynthesisVoice[] = [standardVoice],
) {
  await page.addInitScript((available) => {
    let voices = available
    const calls: string[] = []
    const spoken: {
      text: string
      rate: number
      lang: string
      voice: string
    }[] = []
    class Utterance {
      rate = 1
      lang = ''
      voice?: SpeechSynthesisVoice
      readonly text: string
      constructor(text: string) {
        this.text = text
      }
    }
    const engine = Object.assign(new EventTarget(), {
      paused: false,
      getVoices: () => [...voices],
      speak(value: Utterance) {
        calls.push('speak')
        spoken.push({
          text: value.text,
          rate: value.rate,
          lang: value.lang,
          voice: value.voice?.voiceURI ?? '',
        })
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
    })
    Reflect.set(window, 'qaSpeech', {
      calls,
      spoken,
      setVoices(next: SpeechSynthesisVoice[]) {
        voices = next
        engine.dispatchEvent(new Event('voiceschanged'))
      },
    })
    Object.defineProperty(window, 'speechSynthesis', {
      value: engine,
      configurable: true,
    })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: Utterance,
      configurable: true,
    })
  }, initial)
}

const speechEvents = (page: Page) =>
  page.evaluate(
    () =>
      Reflect.get(window, 'qaSpeech') as {
        calls: string[]
        spoken: { text: string; rate: number; lang: string; voice: string }[]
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
  const scale = page.getByRole('group', { name: 'Размер текста', exact: true })
  const step = (value: number) =>
    scale.getByRole('radio', { name: value + '%', exact: true })
  const preview = page.locator('[data-text-preview]')
  const startingSize = parseFloat(
    await root.evaluate((el) => getComputedStyle(el).fontSize),
  )
  await step(100).press('ArrowRight')
  await expect(step(125)).toBeChecked()
  for (const value of [125, 150, 175, 200, 100]) {
    await step(value).press('Space')
    await expect(root).toHaveCSS(
      'font-size',
      (startingSize * value) / 100 + 'px',
    )
    await expect(preview).toHaveCSS(
      'font-size',
      (startingSize * value) / 100 + 'px',
    )
  }
  await page.goto('/settings#voice-input')
  await page.getByRole('switch', { name: 'Голосовой ввод' }).click()
  await page.goto('/settings#accessibility')
  const contrast = page.getByRole('switch', {
    name: 'Повышенная контрастность',
  })
  for (const [name, theme] of [
    ['Светлая', 'light'],
    ['Тёмная', 'dark'],
  ] as const) {
    await page.goto('/settings#appearance')
    await page.getByRole('radio', { name }).press('Space')
    await expect(root).toHaveAttribute('data-theme', theme)
    await page.goto('/settings#accessibility')
    const original = await root.evaluate((node) =>
      getComputedStyle(node).getPropertyValue('--muted-foreground'),
    )
    await contrast.click()
    await expect(root).toHaveAttribute('data-contrast', 'high')
    expect(
      await root.evaluate((node) =>
        getComputedStyle(node).getPropertyValue('--muted-foreground'),
      ),
    ).not.toBe(original)
    await page.evaluate(async () => {
      // Axe reads rendered colors. Let the browser apply the palette and finish
      // transitions before measuring it, without waiting for looping animations.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((animation) => animation instanceof CSSTransition)
          .map((animation) => animation.finished),
      )
    })
    await scanAccessibility(page)
    await contrast.click()
  }
  await contrast.click()
  const focus = page.getByRole('switch', {
    name: 'Усиленный клавиатурный фокус',
  })
  await focus.press('Space')
  await focus.press('Tab')
  await expect(
    page.getByRole('switch', { name: 'Уменьшить анимации' }),
  ).toBeFocused()
  await expect(page.locator(':focus-visible')).toHaveCSS('outline-width', '4px')
  await page.keyboard.press('Space')
  await expect(root).toHaveAttribute('data-motion', 'off')
  const persona = page
    .getByRole('navigation', { name: 'Основная навигация' })
    .getByRole('link', { name: 'Поли', exact: true })
    .locator('.persona-body')
  await expect(persona).toHaveCSS('animation-name', 'none')
  await page.goto('/settings#speech')
  await page.getByRole('radio', { name: '1,25×', exact: true }).press('Space')
  const play = page.getByRole('button', { name: 'Прослушать пример' })
  await play.click()
  expect((await speechEvents(page)).spoken.at(0)).toEqual({
    text: 'Привет! Я Поли. Так звучит мой ответ с выбранной скоростью.',
    rate: 1.25,
    lang: 'ru-RU',
    voice: 'ru-standard',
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
  await page.goto('/settings#accessibility')
  await step(175).press('Space')
  await page.reload()
  await openAccessibility(page)
  await expect(root).toHaveAttribute('data-contrast', 'high')
  await expect(root).toHaveAttribute('data-motion', 'off')
  await expect(step(175)).toBeChecked()
  await page.goto('/settings#speech')
  await expect(
    page.getByRole('radio', { name: '1,25×', exact: true }),
  ).toBeChecked()
  await page.goto('/settings#accessibility')
  await page
    .getByRole('button', { name: 'Сбросить настройки доступности' })
    .click()
  await expect(step(100)).toBeChecked()
  await expect(root).toHaveCSS('font-size', startingSize + 'px')
  await expect(root).toHaveAttribute('data-contrast', 'standard')
  await expect(root).toHaveAttribute('data-strong-focus', 'false')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.goto('/settings#voice-input')
  await expect(
    page.getByRole('switch', { name: 'Голосовой ввод' }),
  ).not.toBeChecked()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(root).toHaveAttribute('data-motion', 'off')
})

test('manual chat audio works and auto reads new answers once after SSE completion', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await mockSpeech(page, [standardVoice, premiumVoice])
  await page.goto('/assistant/' + existingChat)
  await page.getByRole('button', { name: 'Озвучить ответ' }).click()
  expect((await speechEvents(page)).spoken[0]?.text).toBe(
    'История первого аккаунта',
  )
  await page.getByRole('button', { name: 'Остановить озвучивание' }).click()
  await page.goto('/settings#speech')
  await page
    .getByRole('switch', { name: 'Автоматически озвучивать ответы' })
    .click()
  await page.getByLabel('Голос', { exact: true }).selectOption('ru-standard')
  await page.getByRole('radio', { name: '1,5×', exact: true }).press('Space')
  await page.goto('/assistant')
  expect((await speechEvents(page)).spoken).toHaveLength(0)
  const field = page.getByRole('textbox', { name: 'Сообщение Поли' })
  await field.fill('Проверка озвучивания')
  await page.getByRole('button', { name: 'Отправить сообщение' }).click()
  await expect
    .poll(async () => (await speechEvents(page)).spoken)
    .toEqual([
      {
        text: 'Первая часть. Учебный mock-ответ.',
        rate: 1.5,
        lang: 'ru-RU',
        voice: 'ru-standard',
      },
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
  await mockSpeech(page, [remoteVoice])
  await page.goto('/assistant/' + existingChat)
  await page.getByRole('button', { name: 'Озвучить ответ' }).click()
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'нужен локальный русский голос' }),
  ).toBeVisible()
  expect((await speechEvents(page)).spoken).toHaveLength(0)
})

test('voice availability updates live and missing selection falls back without replacing it', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await mockSpeech(page, [remoteVoice])
  await page.goto('/settings#speech')
  const voice = page.getByLabel('Голос', { exact: true })
  const sample = page.getByRole('button', { name: 'Прослушать пример' })
  await expect(
    page.getByText('Русские голоса недоступны.', { exact: false }),
  ).toBeVisible()
  await expect(sample).toHaveCount(0)

  async function available(voices: SpeechSynthesisVoice[]) {
    await page.evaluate(
      (next) => Reflect.get(window, 'qaSpeech').setVoices(next),
      voices,
    )
  }

  await available([standardVoice, remoteVoice, premiumVoice])
  await expect(voice.locator('option')).toHaveText([
    'Автоматически',
    premiumVoice.name,
    standardVoice.name,
  ])
  await sample.click()
  expect((await speechEvents(page)).spoken.at(-1)?.voice).toBe('ru-enhanced')
  await voice.selectOption('ru-standard')
  await expect(sample).toBeVisible()
  await sample.click()
  expect((await speechEvents(page)).spoken.at(-1)?.voice).toBe('ru-standard')

  await available([premiumVoice])
  await expect(voice).toHaveValue('ru-standard')
  await expect(
    page.getByText('Выбранный голос недоступен.', { exact: false }),
  ).toContainText(premiumVoice.name)
  await page.getByRole('button', { name: 'Остановить озвучивание' }).click()
  await sample.click()
  expect((await speechEvents(page)).spoken.at(-1)?.voice).toBe('ru-enhanced')

  await page.reload()
  await expect(voice).toHaveValue('ru-standard')
  await available([standardVoice, premiumVoice])
  await expect(page.getByText('Голос устройства · Ирина')).toBeVisible()
  await page.goto('/settings#accessibility')
  await page
    .getByRole('button', { name: 'Сбросить настройки доступности' })
    .click()
  await page.goto('/settings#speech')
  await expect(voice).toHaveValue('')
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

test('auth, OTP and onboarding reflow at 200% in a 320 px viewport', async ({
  qa,
  page,
}) => {
  await qa.state()
  await page.setViewportSize({ width: 320, height: 800 })
  await page.addInitScript(() => {
    localStorage.setItem(
      'poly-assistant:preferences',
      JSON.stringify({ textScale: 200 }),
    )
  })
  const expectReflow = async (label: string) => {
    await expect(page.locator('html')).toHaveAttribute('data-text-scale', '200')
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    )
    expect(overflow, label).toBeLessThanOrEqual(1)
  }
  for (const route of ['/login', '/forgot-password', '/register']) {
    await page.goto(route)
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible()
    await expectReflow(route)
  }
  await page.getByLabel('Email', { exact: true }).fill(emailFor('new'))
  await page.getByLabel('Фамилия', { exact: true }).fill('Соколова')
  await page.getByLabel('Имя', { exact: true }).fill('Анна-Мария')
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByLabel('Подтверди пароль').fill(password)
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click()
  const code = page.getByLabel('Код из письма')
  await expect(code).toBeVisible()
  await expectReflow('OTP')
  await code.fill(otp)
  await page.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(page).toHaveURL(/\/onboarding/)
  await expect(page.getByLabel('Отображаемое имя')).toBeVisible()
  await expectReflow('onboarding')
})

for (const theme of ['light', 'dark']) {
  test(
    '200% interface stays usable from 320 to 1440 px in ' + theme,
    async ({ qa, page, context }) => {
      test.setTimeout(75_000)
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
          ...([320, 390, 1440].includes(width)
            ? ([
                ['/', 'Быстрый доступ'],
                ['/tasks', 'Мои задачи'],
                ['/profile', 'Личные данные'],
                ['/documents', 'Найти'],
                ['/navigation', 'Учебные корпуса'],
                ['/notifications', 'Проверка уведомлений'],
                ['/more', 'Университет'],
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
            documentAmount:
              document.documentElement.scrollWidth -
              document.documentElement.clientWidth,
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
            overflow.documentAmount,
            path + ' at ' + width + ' px',
          ).toBeLessThanOrEqual(1)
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
