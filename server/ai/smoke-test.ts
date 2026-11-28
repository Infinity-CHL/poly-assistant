import { loadGigaChatConfig } from './config.ts'
import { createGigaChatClient } from './providers/gigachat.ts'

try {
  const client = createGigaChatClient(loadGigaChatConfig())
  await client.authenticate()
  console.log('OAuth — токен получен.')

  const models = await client.listModels()
  console.log('Доступные модели — ' + models.join(', '))
  const preferred = 'GigaChat-2-Pro'
  const model = [preferred, 'GigaChat-2-Lite', 'GigaChat-2', 'GigaChat'].find(
    (id) => models.includes(id),
  )
  if (!model)
    throw new Error(
      'Список моделей не содержит GigaChat-2-Pro или подходящей базовой текстовой модели.',
    )
  if (model !== preferred)
    console.log('GigaChat-2-Pro недоступна. Используется ' + model + '.')

  const response = await client.generateText(
    model,
    'Объясни простыми словами, что такое алгоритм',
    256,
  )
  console.log(JSON.stringify(response, null, 2))
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : 'Не удалось завершить проверку GigaChat.',
  )
  process.exitCode = 1
}
