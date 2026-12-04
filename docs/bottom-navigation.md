# Нижняя навигация 2.0

Пять мобильных вкладок используют один компонент `BottomNavigation`. Подпись «Поли» находится под оригинальной Persona 1.0. Активный индикатор занимает область иконки. Общие токены задают цвет, длительность и кривую перехода. Persona при нажатии слегка наклоняется целиком. Системное сокращение движения и настройка Поли выключают переходы и реакцию.

На точном маршруте ссылка получает `aria-current="page"`. Для истории чата активна вкладка «Поли», для настроек, профиля и университетских страниц активна «Ещё». В этих случаях используется `aria-current="location"`. На десктопе доступна боковая навигация. При сенсорном вводе действует политика фокуса #029, при клавиатурном вводе рамка расположена внутри ссылки.

Панель участвует в сетке приложения и учитывает safe area по трём сторонам. При уменьшении видимой области из-за клавиатуры существующий механизм оболочки скрывает панель, оставляя поле чата в видимой области. Подписи могут переноситься при увеличении текста. Темы, высокий контраст и масштаб 100–200% берутся из настроек приложения.

## Сравнение

| Активная вкладка | До | После |
| --- | --- | --- |
| Главная | [Светлая](screenshots/bottom-navigation/before/light/01-home.png) · [Тёмная](screenshots/bottom-navigation/before/dark/01-home.png) | [Светлая](screenshots/bottom-navigation/after/light/01-home.png) · [Тёмная](screenshots/bottom-navigation/after/dark/01-home.png) |
| Пары | [Светлая](screenshots/bottom-navigation/before/light/02-schedule.png) · [Тёмная](screenshots/bottom-navigation/before/dark/02-schedule.png) | [Светлая](screenshots/bottom-navigation/after/light/02-schedule.png) · [Тёмная](screenshots/bottom-navigation/after/dark/02-schedule.png) |
| Поли | [Светлая](screenshots/bottom-navigation/before/light/03-assistant.png) · [Тёмная](screenshots/bottom-navigation/before/dark/03-assistant.png) | [Светлая](screenshots/bottom-navigation/after/light/03-assistant.png) · [Тёмная](screenshots/bottom-navigation/after/dark/03-assistant.png) |
| Задачи | [Светлая](screenshots/bottom-navigation/before/light/04-tasks.png) · [Тёмная](screenshots/bottom-navigation/before/dark/04-tasks.png) | [Светлая](screenshots/bottom-navigation/after/light/04-tasks.png) · [Тёмная](screenshots/bottom-navigation/after/dark/04-tasks.png) |
| Ещё | [Светлая](screenshots/bottom-navigation/before/light/05-more.png) · [Тёмная](screenshots/bottom-navigation/before/dark/05-more.png) | [Светлая](screenshots/bottom-navigation/after/light/05-more.png) · [Тёмная](screenshots/bottom-navigation/after/dark/05-more.png) |

[Видео переключения вкладок](screenshots/bottom-navigation/switching.webm). Снимки и видео сделаны на ширине 390 px с локальной тестовой сессией в Chromium. Все пять состояний также доступны в интерактивном примере UI Kit.

## Проверки

`tests/e2e/bottom-navigation.spec.ts` проверяет семь ширин от 320 до 1440 px, обе темы, высокий контраст, масштаб 100–200%, вложенные маршруты, фокус, размеры ссылок, отсутствие перекрытия и переполнения. Отдельный сценарий моделирует standalone, safe area и уменьшение visual viewport при появлении клавиатуры. Проверка реальной клавиатуры и установленной PWA на физических устройствах выполняется отдельно. Для повторной записи текущих материалов используйте `BOTTOM_NAV_CAPTURE=after` с `npm run test:e2e -- bottom-navigation-capture.spec.ts`.
