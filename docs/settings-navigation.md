# «Ещё», настройки и профиль

«Ещё» объединяет карточку профиля, университетские разделы и ссылки на настройки, помощь и информацию о Поли. Версия отображается внизу страницы. Основные маршруты нижней панели остаются в панели.

| Функция | Основное место |
| --- | --- |
| Тема и специальные возможности | Настройки → Интерфейс |
| Микрофон, локальный голос, скорость и чтение ответов | Настройки → Ассистент |
| Счётчик, установка, история обновлений и конфиденциальность | Настройки → Приложение |
| Выход с подтверждением | Настройки → Аккаунт |
| Аватар, имя, группа и подгруппа | Профиль |
| Контакты и информация о проекте | «Ещё» → Помощь и обратная связь / О Поли |

Ссылки `/settings#accessibility`, `#installation`, `#privacy`, `#feedback` и `#about` открывают соответствующие подразделы напрямую. При переходе фокус попадает на заголовок. Кнопка «Назад» использует историю приложения, а для прямого входа в подраздел запасным маршрутом служит `/settings`. Неизвестный фрагмент открывает обзор. Темы, локальные предпочтения и обработка ввода #029 используются в существующих компонентах.

`SettingsGroup` объединяет ссылки под доступным заголовком. `SettingsRow` показывает действие и текущее значение. Обе детали доступны в UI Kit. Для скорости подходит общая `SegmentedChoice`. Системные голоса используют подписанный нативный список, поскольку его содержимое и длина динамические.

## Сравнение

| Экран | До | После |
| --- | --- | --- |
| Ещё | [Светлая](screenshots/settings/before/more-light.png) · [Тёмная](screenshots/settings/before/more-dark.png) | [Светлая](screenshots/settings/after/more-light.png) · [Тёмная](screenshots/settings/after/more-dark.png) |
| Настройки | [Светлая](screenshots/settings/before/settings-light.png) · [Тёмная](screenshots/settings/before/settings-dark.png) | [Светлая](screenshots/settings/after/settings-light.png) · [Тёмная](screenshots/settings/after/settings-dark.png) |
| Оформление | [Светлая](screenshots/settings/before/appearance-light.png) · [Тёмная](screenshots/settings/before/appearance-dark.png) | [Светлая](screenshots/settings/after/appearance-light.png) · [Тёмная](screenshots/settings/after/appearance-dark.png) |
| Доступность | [Светлая](screenshots/settings/before/accessibility-light.png) · [Тёмная](screenshots/settings/before/accessibility-dark.png) | [Светлая](screenshots/settings/after/accessibility-light.png) · [Тёмная](screenshots/settings/after/accessibility-dark.png) |
| Озвучивание | [Светлая](screenshots/settings/before/assistant-light.png) · [Тёмная](screenshots/settings/before/assistant-dark.png) | [Светлая](screenshots/settings/after/assistant-light.png) · [Тёмная](screenshots/settings/after/assistant-dark.png) |
| Уведомления | [Светлая](screenshots/settings/before/notifications-light.png) · [Тёмная](screenshots/settings/before/notifications-dark.png) | [Светлая](screenshots/settings/after/notifications-light.png) · [Тёмная](screenshots/settings/after/notifications-dark.png) |
| Аккаунт | [Светлая](screenshots/settings/before/account-light.png) · [Тёмная](screenshots/settings/before/account-dark.png) | [Светлая](screenshots/settings/after/account-light.png) · [Тёмная](screenshots/settings/after/account-dark.png) |

Снимки сделаны в Chromium с синтетическим аккаунтом. Состояния до правок фиксируют исходный обзор или экран, где ранее находилась функция. Для повторной записи текущих экранов установите `SETTINGS_CAPTURE=after` и запустите `npm run test:e2e -- settings-capture.spec.ts`.
