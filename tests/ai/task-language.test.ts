import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createTaskIntentResolver,
  needsSemanticTaskIntent,
  readSemanticTaskCommand,
  taskCommand,
  taskCommandList,
} from '../../server/ai/student/task-actions.ts'

const now = new Date('2026-12-05T12:00:00Z')
const titles = [
  'Отчёт по сетям',
  'разбор статистики',
  'проверку лабораторной',
  'подготовку презентации',
]
const firstNames = [
  'Добавь задачу',
  'Создай задачу:',
  'Запиши мне задачу',
  'Заведи новую задачу',
  'Внеси задачу',
  'Пожалуйста, добавь задачу',
  'Можешь добавить задачу',
  'Сделай задачу.',
]

test('32 варианта запроса создают только предварительную форму с названием из сообщения', () => {
  for (const prefix of firstNames)
    for (const title of titles) {
      const question = prefix + ' ' + title
      const action = taskCommand(question, now)
      assert.equal(action?.kind, 'create_task', question)
      assert.equal(action.patch.title, title, question)
      assert.equal(action.patch.dueAt, null, question)
    }
  const exact = taskCommand(
    'Сделай задачу. Лабараторная работа 2 к следующей субботе по Сетям',
    now,
  )
  assert.equal(exact?.patch.title, 'Лабараторная работа 2 по Сетям')
  assert.equal(exact.patch.dueAt, '2026-12-12T20:59:00.000Z')
})

test('32 изменения, завершения и удаления оставляют распознанное намерение и область', () => {
  const subjects = [
    'задачу по сетям',
    'лабораторную по физике',
    'задание по истории',
    'курсовую по программированию',
  ]
  const changes = [
    ['Перенеси', 'на пятницу', 'update_task'],
    ['Перенести', 'на 15 декабря', 'update_task'],
    ['Отметь', 'выполненной', 'complete_task'],
    ['Отметить', 'как выполненную', 'complete_task'],
    ['Закрой', '', 'complete_task'],
    ['Заверши', '', 'complete_task'],
    ['Удали', '', 'delete_task'],
    ['Удалить', '', 'delete_task'],
  ]
  for (const [verb, ending, kind] of changes)
    for (const subject of subjects) {
      const text = [verb, subject, ending].join(' ').trim()
      const command = taskCommand(text, now)
      assert.equal(command?.kind, kind, text)
      assert.equal(command?.target, subject, text)
    }
})

test('40 вопросов, справок, отрицаний и цитат не создают карточку', () => {
  const statements = [
    'добавить задачу',
    'удалить задачу',
    'изменить дедлайн',
    'отметить задачу',
  ]
  const openings = [
    'Как',
    'Как мне',
    'А как',
    'Объясни, как',
    'Расскажи, как',
    'Почему нельзя',
    'Я не хочу',
    'Цитирую «',
    'Где можно',
    'Кто может',
  ]
  for (const prefix of openings)
    for (const entry of statements) {
      const instruction = prefix + ' ' + entry
      assert.equal(taskCommand(instruction, now), undefined, instruction)
      assert.equal(needsSemanticTaskIntent(instruction), false, instruction)
    }
})

test('сложные текстовые варианты используют валидируемые аргументы, сроки и контекст', async () => {
  const variants = [
    [
      'Надо не забыть лабу по оптике до завтра',
      'create_task',
      { title: 'лабу по оптике', deadline: 'до завтра' },
    ],
    [
      'Впиши мне реферат без срока',
      'create_task',
      { title: 'реферат', deadline: 'без срока' },
    ],
    [
      'Хочу записать подготовку к защите в задачи',
      'create_task',
      { title: 'подготовку к защите' },
    ],
    [
      'Можешь поставить срочный приоритет для презентации?',
      'update_task',
      { target: 'презентации', priority: 'high' },
    ],
    [
      'Давай сдвинем дедлайн задачи по физике до следующего вторника',
      'update_task',
      { target: 'задачи по физике', deadline: 'до следующего вторника' },
    ],
    [
      'Мне бы вычеркнуть курсовую по истории',
      'delete_task',
      { target: 'курсовую по истории' },
    ],
    [
      'Можно считать практическое задание выполненным?',
      'complete_task',
      { target: 'практическое задание' },
    ],
    [
      'Хочу чтобы эта задача была закрыта',
      'complete_task',
      { target: 'эта задача' },
    ],
    [
      'Было бы здорово добавить конспект до 31.02',
      'create_task',
      { title: 'конспект', deadline: 'до 31.02' },
    ],
    [
      'Надо внести отчёт на завтра или послезавтра',
      'create_task',
      { title: 'отчёт', deadline: 'на завтра или послезавтра' },
    ],
    [
      'Помоги переименовать эту задачу в Тест',
      'update_task',
      { target: 'эту задачу', title: 'Тест' },
    ],
    ['Хочу удалить домaшку', 'delete_task', { target: 'домaшку' }],
  ] as const
  for (const [instruction, kind, args] of variants) {
    const command = readSemanticTaskCommand(
      instruction,
      { name: 'propose_task_action', args: { kind, ...args } },
      now,
    )
    assert.equal(command?.kind, kind, instruction)
  }
  assert.equal(needsSemanticTaskIntent('Давай перенесём её', true), true)
  assert.equal(needsSemanticTaskIntent('Давай перенесём её', false), false)
  assert.equal(
    needsSemanticTaskIntent('Можешь посмотреть расписание завтра?', true),
    false,
  )
  const ambiguous = readSemanticTaskCommand(
    variants[9][0],
    {
      name: 'propose_task_action',
      args: { kind: 'create_task', ...variants[9][2] },
    },
    now,
  )
  assert.equal(ambiguous?.needsDate, true)
  let calls = 0
  const interpret = createTaskIntentResolver(
    {
      async selectFunction(_model, _tools, prompt) {
        calls++
        assert.match(prompt, /отчёт/)
        assert.doesNotMatch(prompt, /private test token/)
        return {
          name: 'propose_task_plan',
          args: {
            actions: [
              { kind: 'create_task', title: 'отчёт' },
              { kind: 'create_task', title: 'конспект', deadline: 'до завтра' },
            ],
          },
        }
      },
    },
    'mock',
    true,
  )
  const input = 'Запиши две задачи: отчёт и конспект до завтра'
  const result = await interpret(input, undefined, new AbortController().signal)
  assert.equal(calls, 1)
  assert.deepEqual(
    result?.map((operation) => operation.patch.title),
    ['отчёт', 'конспект'],
  )
  assert.deepEqual(
    taskCommandList('Добавь задачу Отчёт; добавь задачу Конспект')?.map(
      (item) => item.patch.title,
    ),
    ['Отчёт', 'Конспект'],
  )
})

test('планировщик отклоняет новые значения без основания и вмешательство в доступ', () => {
  const instruction = 'Надо добавить отчёт до завтра'
  for (const args of [
    { kind: 'create_task', title: 'Придуманное название' },
    { kind: 'create_task', title: 'отчёт', deadline: 'до пятницы' },
    { kind: 'create_task', title: 'отчёт', ownerId: 'another' },
    { kind: 'create_task', title: 'отчёт', state: 'completed' },
    { kind: 'delete_task', target: 'отчёт', priority: 'high' },
    { kind: 'another', title: 'отчёт' },
  ])
    assert.equal(
      readSemanticTaskCommand(
        instruction,
        { name: 'propose_task_action', args },
        now,
      ),
      undefined,
    )
})

test('RU/EN distinguishes direct requests, informational questions, and negation', async () => {
  const resolve = createTaskIntentResolver({
    async selectFunction() { assert.fail('Unexpected model call') },
  }, 'mock')
  const signal = new AbortController().signal
  for (const [query, kind, target] of [
    ['Could you mark it as done?', 'complete_task', 'it'],
    ['Перенеси её на пятницу', 'update_task', 'её'],
    ['I need to submit the lab report by Friday', 'create_task', ''],
    ['Можешь добавить задачу «Лабораторная»?', 'create_task', ''],
    ['Delete this task', 'delete_task', 'this task'],
  ] as const) {
    const local = taskCommand(query, now)
    assert.equal(local?.kind, kind, query)
    assert.equal(local?.target, target, query)
    assert.equal((await resolve(query, undefined, signal))?.[0]?.kind, kind)
  }
  for (const query of [
    'How do I delete a task?', 'Can you explain how to remove a task?',
    'Should I mark this task as done?', 'Please do not delete the task',
    'Could you not complete the task?', 'Можешь объяснить, как удалить задачу?',
    'Не переноси её на пятницу', 'Cancel the draft', 'Отмени черновик',
  ]) {
    assert.equal(taskCommand(query), undefined, query)
    assert.equal(needsSemanticTaskIntent(query, true), false, query)
    assert.equal(await resolve(query, undefined, signal), undefined, query)
  }
})

test('fallback receives no earlier private text or task IDs and grounds EN values in the current request', async () => {
  let calls = 0
  const resolve = createTaskIntentResolver({
    async selectFunction(_model, _tools, prompt) {
      calls++
      assert.doesNotMatch(prompt, /private (?:question|answer|id)/)
      return { name: 'propose_task_action', args: {
        kind: 'update_task', target: 'it', priority: 'high', deadline: 'by 2026-12-18',
      } }
    },
  }, 'mock')
  const signal = new AbortController().signal
  const previous = {
    question: 'private question',
    answer: 'private answer',
    metadata: { blocks: [], sources: [], context: { taskIds: ['private id'] } },
  }
  const query = 'Prioritize it as high, by 2026-12-18'
  assert.equal(await resolve('Prioritize it', undefined, signal), undefined)
  const [action] = (await resolve(query, previous, signal)) ?? []
  assert.equal(calls, 1)
  assert.equal(action?.target, 'it')
  assert.deepEqual(action?.patch, { priority: 'high', dueAt: '2026-12-18T20:59:00.000Z' })
})

test('English task commands ask for an unspecified date and support an explicit cleared deadline', () => {
  assert.equal(taskCommand('Add a task: Network report', now)?.needsDate, true)
  const undated = taskCommand('Add a task: Network report with no deadline', now)
  assert.equal(undated?.needsDate, false)
  assert.equal(undated?.patch.title, 'Network report')
  assert.equal(undated?.patch.dueAt, null)
  const clear = taskCommand('Clear the deadline for task Network report', now)
  assert.equal(clear?.kind, 'update_task')
  assert.equal(clear?.target, 'Network report')
  assert.equal(clear?.patch.dueAt, null)
  assert.equal(taskCommand('Clear its deadline', now)?.target, 'it')
  assert.equal(taskCommand('How do I clear its deadline?', now), undefined)
})
