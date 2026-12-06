export const achievements = {
  ru: {
    collection: 'Коллекция',
    congratulations: 'Поздравляем!',
    pioneerWelcome:
      'Ты в числе первых 100 участников Поли. Твой уникальный значок уже в коллекции!',
    dismissCelebration: 'Здорово!',
    celebrationError: 'Не удалось сохранить подтверждение. Попробуй ещё раз.',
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
    congratulations: 'Congratulations!',
    pioneerWelcome:
      'You are one of the first 100 Poly members. Your unique badge is in your collection!',
    dismissCelebration: 'Awesome!',
    celebrationError: 'Could not save your acknowledgement. Please try again.',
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
