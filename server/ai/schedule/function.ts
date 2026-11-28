import type { ScheduleArgs, ScheduleTool } from './intent.ts'

const descriptions: Record<ScheduleTool, string> = {
  get_schedule:
    'Получить сохранённое расписание студента за выбранный московский день или неделю',
  get_next_lesson: 'Получить ближайшее сохранённое занятие студента',
  get_exam_schedule: 'Получить сохранённые события экзаменационной сессии',
  get_free_time: 'Найти промежутки между сохранёнными занятиями',
}

export function scheduleFunction(name: ScheduleTool, args: ScheduleArgs) {
  const properties: Record<string, object> = {
    start: {
      type: 'string',
      description: 'Начало московского диапазона, YYYY-MM-DD',
    },
    end: {
      type: 'string',
      description: 'Исключающая граница московского диапазона, YYYY-MM-DD',
    },
  }
  if (args.ordinal)
    properties.ordinal = {
      type: 'integer',
      minimum: 1,
      maximum: 8,
      description: 'Порядковый номер пары в дне',
    }
  if (args.firstExam)
    properties.firstExam = {
      type: 'boolean',
      description: 'Выбрать только ближайший экзамен',
    }
  return {
    name,
    description: descriptions[name],
    parameters: {
      type: 'object',
      properties,
      required: Object.keys(properties),
    },
  }
}
