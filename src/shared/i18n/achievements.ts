export const achievements = {
  ru: {
    collection: 'Коллекция',
    legendary: 'Легендарный',
    numbered: '№ {{serial}} из {{capacity}}',
    description: 'Коллекционный значок первых участников Поли.',
    issued: 'Выдано {{issued}} из {{capacity}} значков',
    noAwards: 'В коллекции пока нет значков.',
    loadError: 'Не удалось загрузить коллекцию.',
    statsError: 'Не удалось загрузить статистику выдачи.',
    loading: 'Загружаем коллекцию…',
  },
  en: {
    collection: 'Collection',
    legendary: 'Legendary',
    numbered: 'No. {{serial}} of {{capacity}}',
    description: 'A collectible badge for Poly’s earliest members.',
    issued: '{{issued}} of {{capacity}} badges issued',
    noAwards: 'Your collection is empty.',
    loadError: 'We couldn’t load your collection.',
    statsError: 'We couldn’t load badge statistics.',
    loading: 'Loading your collection…',
  },
} as const
