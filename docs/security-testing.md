# Проверки безопасности Poly Assistant

Проверки Task #028 выполняются на локальных fixtures и mock-ответах. Производственные пользователи, реальные AI-запросы и удалённые миграции исключены из этого прогона.

## Повторяемые команды

```sh
npm run lint
npm run typecheck
npm test
node scripts/release/check-migrations.ts
npm run build
node scripts/release/artifact-check.ts
npm audit
npm audit --omit=dev
git diff --check
```

[CI](../.github/workflows/ci.yml) проверяет синтаксис Actions. В Task #028 workflow-файлы не менялись.

| Объект | Локальная проверка |
| --- | --- |
| Два аккаунта PostgreSQL | `tests/student/security.test.ts` применяет все миграции, проверяет RLS таблиц, invoker views, `search_path` и роли SECURITY DEFINER. Тест сравнивает доступ двух владельцев к профилям, задачам, уведомлениям, диалогам и сообщениям. `profile-avatar.test.ts` проверяет приватность и защиту активного файла, `release.test.ts` и `check-migrations.ts` проверяют публикацию и отметки просмотра. |
| Auth и границы API | `tests/auth/auth.test.ts` проверяет Auth SDK, маршруты возврата, сессии и восстановление. `tests/ai/assistant.test.ts` проверяет JWT/Origin, ошибки, заголовки, oversized JSON и SSE. `tests/schedule/on-demand.test.ts` проверяет авторизацию импорта и принадлежность группы. |
| AI | `tests/ai/task-actions.test.ts` проверяет предложение, подтверждение, владельца, устаревание и идемпотентность. `assistant.test.ts` проверяет, что присланная история и роль не принимаются, вывод модели и строки из сохранённой истории не подтверждают действие, ошибки провайдера скрываются и ответ не расходует модель повторно. `multi-user.test.ts` проверяет очередь, квоты и границы двух пользователей на mock. |
| SPA и PWA | `tests/design/security-headers.test.ts` проверяет Vercel routes, CSP-хеш inline bootstrap и перенос заголовков в prebuilt. Workbox precache содержит статическую оболочку, а `runtimeCaching` пуст. Тесты PWA и регрессии кеша находятся в `tests/design/pwa-install.test.ts` и `tests/student/network.test.ts`. |
| Секреты и зависимости | Сканер артефактов проверяет характерные формы ключей, серверные параметры в окружении и отсутствие env-файлов и sourcemaps. Дополнительно выполнена локальная проверка Git на известные сигнатуры. Для supply chain сравниваются полный audit и production-only audit. |

## Регрессии Task #027

`tests/student/validation.test.ts` покрывает Unicode, UUID, календарные границы, enum задач, испорченную историю, SSE и аргументы модели. Тесты Auth и Chat Client используют mocks. Некорректная ссылка на чат останавливается и в хуке, и в API истории. Права на запись, межпользовательская изоляция и запрет исполнения произвольного вывода модели остаются покрытыми тестами Task #028. [Матрица](validation.md)

## Браузерные регрессии Task #026

Chromium проверяет смену аккаунта, приватный Storage, отсутствие доступа к чужой истории, подтверждение и повтор Action Calling и отсутствие приватных API в Cache Storage. В тестовом сервере используются заголовки из Vercel-конфигурации и фактический Service Worker. Проверки RLS и RPC выполняются отдельно в PGlite. Проверка фактического HSTS и защиты на хостингах запланирована в [чек-листе стенда](staging-checklist.md). [Запуск Playwright](e2e-testing.md)

## План проверки в выделенной HTTPS-среде

1. Установить Vercel/Render-артефакты только в согласованной тестовой среде. Проверить заголовки на HTML, прямом `/auth/callback`, статике, Service Worker, OPTIONS, JSON и SSE. HSTS оставить HTTPS-прокси. Проверить фактический заголовок и параметры прокси на обоих доменах.
2. Пройти авторизацию, OTP, PKCE, загрузку аватара, Solar SVG, локальные шрифты, запросы Supabase, streaming и Web Speech. Для CSP в Report-Only собирать диагностику локально в браузере. Внешний endpoint отчётов отсутствует. После проверки совместимости и отдельного разрешения переключить заголовок в enforcement.
3. Под двумя синтетическими аккаунтами сверить запрет чтения и записи чужого профиля, задачи, уведомления, диалога и объекта Storage. Проверить, что с истекшим или отозванным JWT API не отдаёт данные. Через панель Supabase отдельно сверить Auth Settings, TTL OTP, SMTP, Signups, Redirect URLs, ограничения rate и hosted ACL.
4. На iPhone и Android проверить установку PWA, отказ в доступе к микрофону, переключение аккаунта и offline. После logout прежние ответы, аватар и черновик не отображаются. Cache Storage содержит только публичную оболочку.
5. С mock AI повторить изоляцию между аккаунтами, день/квоты и подтверждение Action Calling. Ключи и scopes production оставить в утверждённых границах. Проверить Environment reviewer, список разрешённых SQL и блокировку неуспешного выпуска до promote.

В локальном Chromium отдельно проверены офлайн-оболочка, список ключей Cache Storage и отсутствие там mock API. CSP временно исполнялась только в тестовом HTTP-сервере. В конфигурации Vercel сохранён Report-Only. [Реестр и фактические результаты](security-audit.md)

