# Автономная разработка Poly Assistant

Начало работы 5 декабря 2026 года. Версия 0.1.5 Beta. Релизное исправление остаётся отдельным в [PR №11](https://github.com/Infinity-CHL/poly-assistant/pull/11), SHA `1f5cf3d411f1b8c416cc0590d5916f2896eeb5dd`. Рабочие ветки локальные.

## #030 — Chat Experience 2.0

- Статус. Локальная UX-доработка готова, физические устройства и HTTPS-стенд ожидают ручной приёмки.
- Выполнено. Черновики привязаны к диалогам внутри сессии, поле главной передаёт черновик новому чату. Фрагменты SSE публикуются по кадрам без задержки завершения. При ошибке обновления доступная переписка сохраняется, ошибка доступа скрывает кеш. Обновлены типографика, таблицы и источники. Исходная Persona реагирует на диктовку через существующий взгляд.
- Файлы. `src/features/assistant-chat`, `src/widgets/assistant`, `src/shared/lib/chat-data.ts`, `server/ai/config.ts`, `src/app/styles.css`, `tests/e2e/assistant.spec.ts`, `tests/e2e/chat-layout.spec.ts`, `playwright.focus.config.ts`, документация и снимки.
- Проверки. Lint, typecheck, unit/integration, build и diff check. 14 целевых Chromium-проверок, 6 проверок компоновки и прокрутки в Chromium и WebKit. Mock-ответы, включая Action Calling. Ширины 320–1440 px, две темы, повышенный контраст, масштаб 200%, reduced motion. [До, светлая](screenshots/chat-2.0/before/light.png) · [После, светлая](screenshots/chat-2.0/after/light.png) · [До, тёмная](screenshots/chat-2.0/before/dark.png) · [После, тёмная](screenshots/chat-2.0/after/dark.png)
- Ограничения. Черновики сбрасываются после перезагрузки и смены аккаунта. WebKit в Playwright не подтверждает работу экранной клавиатуры на физическом iPhone.
- Следующая задача. #028 — Security Hardening, начиная с ограничений до обращения к Supabase Auth.

## Оставшаяся очередь

#028, #043, #031, #038.2, административный модуль, #033, актуализация базы знаний, #020, #025, интеграционная стабилизация. Статусы внешних проверок и границы активации остаются в [roadmap](roadmap.md).
