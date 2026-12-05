# Автономная разработка Poly Assistant

Начало работы 5 декабря 2026 года. Версия 0.1.5 Beta. Релизное исправление остаётся отдельным в [PR №11](https://github.com/Infinity-CHL/poly-assistant/pull/11), SHA `1f5cf3d411f1b8c416cc0590d5916f2896eeb5dd`. Рабочие ветки локальные.

## #030 — Chat Experience 2.0

Коммит `7af4a3efcc4673e70738b913ec0a6c3abe9129f9` в `codex/task-030-chat-drafts`.

- Статус. Локальная UX-доработка готова, физические устройства и HTTPS-стенд ожидают ручной приёмки.
- Выполнено. Черновики привязаны к диалогам внутри сессии, поле главной передаёт черновик новому чату. Фрагменты SSE публикуются по кадрам без задержки завершения. При ошибке обновления доступная переписка сохраняется, ошибка доступа скрывает кеш. Обновлены типографика, таблицы и источники. Исходная Persona реагирует на диктовку через существующий взгляд.
- Файлы. `src/features/assistant-chat`, `src/widgets/assistant`, `src/shared/lib/chat-data.ts`, `server/ai/config.ts`, `src/app/styles.css`, `tests/e2e/assistant.spec.ts`, `tests/e2e/chat-layout.spec.ts`, `playwright.focus.config.ts`, документация и снимки.
- Проверки. Lint, typecheck, unit/integration, build и diff check. 14 целевых Chromium-проверок, 6 проверок компоновки и прокрутки в Chromium и WebKit. Mock-ответы, включая Action Calling. Ширины 320–1440 px, две темы, повышенный контраст, масштаб 200%, reduced motion. [До, светлая](screenshots/chat-2.0/before/light.png) · [После, светлая](screenshots/chat-2.0/after/light.png) · [До, тёмная](screenshots/chat-2.0/before/dark.png) · [После, тёмная](screenshots/chat-2.0/after/dark.png)
- Ограничения. Черновики сбрасываются после перезагрузки и смены аккаунта. WebKit в Playwright не подтверждает работу экранной клавиатуры на физическом iPhone.
- Следующая задача. #028 — Security Hardening, начиная с ограничений до обращения к Supabase Auth.

## #028 — Security Hardening

- Статус. Локальное усиление готово. Публичный доступ к ИИ зависит от HTTPS-проверок и условий провайдера.
- Выполнено. Ограничены параллельные обращения к Supabase Auth, отклоняется неверный тип или чрезмерный размер тела до Auth, проверяется UUID подтверждённого субъекта. В dev-дереве обновлён `minimatch` до 11.0.10.
- Файлы. `server/ai/http.ts`, `server/ai/supabase-auth.ts`, `tests/ai/assistant.test.ts`, `package-lock.json`, реестр безопасности и roadmap.
- Проверки. 24 целевых теста, 136 тестов общего комплекта, 15 миграций PGlite. Матрица изоляции и полномочий двух студентов, CORS и заголовки, SSE, очереди, безопасность Action Calling. npm audit, lint, typecheck, build, скан сборки и diff check.
- Оставшиеся проверки. Supabase Auth/Storage и CSP enforcement на HTTPS-стенде. Пограничное распределённое ограничение и мониторинг перед #024.
- Следующая задача. #043 — Account Integrity & Anti-Abuse.

## Оставшаяся очередь

#028, #043, #031, #038.2, административный модуль, #033, актуализация базы знаний, #020, #025, интеграционная стабилизация. Статусы внешних проверок и границы активации остаются в [roadmap](roadmap.md).
