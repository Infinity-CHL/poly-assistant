// Coordinates come from the Moscow Polytech map linked on its official addresses page.
// Yandex route destinations are latitude,longitude (the map publishes the reverse order).
export const universityCampuses = [
  { code: 'bs', name: 'Большая Семёновская', address: 'Москва, ул. Большая Семёновская, 38', point: '55.781444,37.7113' },
  { code: 'av', name: 'Автозаводская', address: 'Москва, ул. Автозаводская, 16', point: '55.70440734903231,37.64523086871693' },
  { code: 'pk', name: 'Павла Корчагина', address: 'Москва, ул. Павла Корчагина, 22', point: '55.819732,37.663565' },
  { code: 'pr', name: 'Прянишникова', address: 'Москва, ул. Прянишникова, 2А', point: '55.833312,37.544148' },
  { code: 'mh', name: 'Михалковская', address: 'Москва, ул. Михалковская, 7', point: '55.837575,37.533233' },
  { code: 'ss', name: 'Садовая-Спасская', address: 'Москва, ул. Садовая-Спасская, 6', point: '55.77113,37.639563' },
  { code: 'lv', name: 'Лефортовский вал', address: 'Москва, ул. Лефортовский вал, 26', point: '55.755778,37.696346' },
  { code: 'db', name: '1-я Дубровская', address: 'Москва, ул. 1-я Дубровская, 16а', point: '55.72271,37.672326' },
] as const
