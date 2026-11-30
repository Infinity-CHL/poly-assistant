# Размещение Poly Assistant

Локальная конфигурация готова для Vercel, Render и существующего Supabase. Фактические HTTPS-домены, проверка egress с Render и публичный smoke test ожидают авторизации и подтверждений. Репозиторий `Infinity-CHL/poly-assistant`, ветка `main`. Подключение Git и первый запуск сервиса выполняются после разрешения.

Для выпуска 0.1.1 используйте [порядок миграций, переключения писем и отката](release-v0.1.1.md).

Для автоматизированных выпусков используйте [CI/CD и настройки окружения production](ci-cd.md).

## Переменные

Добавляй публичные переменные в настройках проекта Vercel для Production. Vite включает их в браузерную сборку.

| Имя | Назначение |
| --- | --- |
| `VITE_SUPABASE_URL` | HTTPS URL существующего проекта Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Публичный ключ Supabase |
| `VITE_ASSISTANT_API_URL` | Точный HTTPS origin сервиса Render |

Добавляй серверные переменные только в Render → Service → Environment. Серверные ключи храни в защищённых переменных Render.

| Имя | Назначение | Обязательность |
| --- | --- | --- |
| `SUPABASE_URL` | HTTPS URL того же проекта Supabase | Да |
| `SUPABASE_PUBLISHABLE_KEY` | Публичный ключ для серверной проверки JWT | Да |
| `SUPABASE_SECRET_KEY` | Секрет для ограниченных RPC истории и действий | Да, секрет |
| `GIGACHAT_AUTH_KEY` | Ключ OAuth API GigaChat без префикса Basic | Да, секрет |
| `ASSISTANT_OWNER_ID` | UUID разрешённого владельца из Supabase Auth | Да, серверный |
| `ASSISTANT_ALLOWED_ORIGINS` | Точные HTTPS origin фронтенда через запятую. Для первого выпуска укажи только основной домен Vercel | Да |
| `NODE_EXTRA_CA_CERTS` | Путь к официальному PEM с цепочкой Минцифры, загруженному через Render Secret Files | Нужен, если цепочки нет в trust store |
| `ASSISTANT_PREFLIGHT_ON_START` | Временно включает обязательную проверку исходящих запросов из запущенного экземпляра Render, включая OAuth и наличие выбранной модели | На первом согласованном запуске |
| `ASSISTANT_ENABLED_MODEL_TIERS`, `ASSISTANT_CHAT_MODEL_TIER`, `ASSISTANT_TOOL_MODEL_TIER` | Разрешённые модели и маршруты текста и инструментов | Опционально, по умолчанию Pro |
| `ASSISTANT_MODEL_PRO_DAILY_TOKENS`, `ASSISTANT_MODEL_LITE_DAILY_TOKENS` | Дневные бюджеты моделей в пределах общего лимита | Опционально |
| `LLM_MODEL` | Совместимость с прежним параметром Pro | Устаревающий параметр |
| `ASSISTANT_TASK_ACTIONS_ENABLED` | Включение согласованных действий через защищённый RPC | Опционально |
| `ASSISTANT_DAILY_LIMIT`, `ASSISTANT_CHAT_LIMIT`, `ASSISTANT_MESSAGE_LIMIT`, `ASSISTANT_MESSAGE_CHARS`, `ASSISTANT_CONTEXT_MESSAGES`, `ASSISTANT_INPUT_TOKENS`, `ASSISTANT_OUTPUT_TOKENS` | Серверные лимиты. Значения можно понизить относительно встроенных | Опционально |
| `PORT`, `RENDER_EXTERNAL_HOSTNAME` | Порт и публичное имя сервиса | Выдаёт Render |

На Render оставь Node.js 24 из `engines` в `package.json`. Сертификат скачай по официальной инструкции Сбера и загрузи PEM как Secret File. Укажи путь вида `/etc/secrets/<имя-файла>.pem` до старта Node. Сохрани проверку TLS. Секреты вводи напрямую в Dashboard, без чата и Git. [Render Environment и Secret Files](https://render.com/docs/configure-environment-variables) · [Node.js на Render](https://render.com/docs/node-version) · [Сертификаты GigaChat](https://developers.sber.ru/docs/ru/gigachat/certificates)

## Последовательность размещения

1. Войти в оба кабинета и проверить право подключить GitHub-репозиторий. Выбрать персональный Vercel Hobby, если учебное использование и владение репозиторием соответствуют условиям тарифа. Если импорт недоступен на Hobby, остановиться для выбора бесплатной альтернативы. Зафиксировать назначаемый HTTPS-домен Vercel до настройки CORS и Supabase Auth. [Vercel Hobby](https://vercel.com/docs/plans/hobby)
2. После согласования commit и push отправить подготовленные файлы. Подключение Git-интеграции может запустить деплой, поэтому связывать проекты только после разрешения. Для Render Free использовать `render.yaml` или создать Web Service вручную с теми же параметрами. Blueprint удобен для воспроизводимости. Build Command — `npm ci --omit=dev`, Start Command — `node server/ai/start.ts --production`, Health Check Path — `/healthz`. Локальный запуск через `npm run ai:serve` оставляет bind на loopback. Автодеплой Render выключен. [Render Web Services](https://render.com/docs/web-services) · [Render Blueprint](https://render.com/docs/blueprint-spec)
3. После разрешения на запуск backend задать секреты и временно включить `ASSISTANT_PREFLIGHT_ON_START`. Проверить в логах успешные Supabase HTTPS и GigaChat OAuth со списком моделей. Проверить `GET /healthz` по HTTPS. Health endpoint проверяет готовность процесса без внешнего запроса. Если исходящая проверка не проходит, остановиться до публикации SPA. При недоступном OAuth-порту 9443 или региональном ограничении использовать уже доступный команде Node.js-хост в поддерживаемой сети, за HTTPS-прокси. Для альтернативы нужно настроить точное допустимое имя backend и повторить egress/SSE smoke. Если на бесплатном тарифе подходящего хоста нет, отложить публикацию чата. [Render Free](https://render.com/docs/free)
4. Собрать Vite через `npm ci` и `npm run build` в Vercel, каталог `dist`. Задать три публичные переменные. `vercel.json` обслуживает файлы и прямые SPA-маршруты. Браузер обращается к HTTPS API Render напрямую, сохраняя SSE без таймаута reverse proxy Vercel. CORS разрешает точный origin Vercel. JWT передаётся заголовком только в запросах к защищённому API. При холодном старте клиент ограниченно повторяет анонимный GET health, отмена прерывает ожидание. Запрос генерации автоматически не дублируется. [Vercel proxy timeout](https://vercel.com/docs/limits#proxied-request-timeout) · [Render Health Checks](https://render.com/docs/health-checks)
5. Получив фактический production-домен, сначала согласовать точный diff Supabase Auth. **Site URL** заменить на фактический production origin. В **Redirect URLs** добавить точный `https://<production-домен>/auth/callback`. Сохранить все существующие URL, включая `http://localhost:5173/auth/callback`, `http://127.0.0.1:5173/auth/callback`, `http://localhost:4173/auth/callback` и `http://127.0.0.1:4173/auth/callback`. Подтверждение email сохраняется. Схема, RLS и данные в эту операцию не входят. [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## Smoke test и обновления

- На HTTPS-домене проверь прямой переход в расписание, вход и восстановление сессии, группу 261-322, документы, кампусы, учебный план, manifest и контроль Service Worker.
- Проверь backend health, запросы с разрешённого и чужого origin и отказ без токена. С разрешённого аккаунта проведи один реальный SSE-запрос GigaChat. Убедись, что первый фрагмент получен до завершения ответа, а история восстановилась после перезагрузки. Разрешение на публикацию не расширяет `ASSISTANT_OWNER_ID`.
- После успешной проверки выключи `ASSISTANT_PREFLIGHT_ON_START` для следующих запусков. После согласованного Git-обновления сначала запусти backend вручную и проверь health, затем обнови frontend. При смене любого публичного `VITE_*` собери SPA заново. Service Worker активирует новую оболочку после подтверждения обновления пользователем. История и токены через него не кешируются.
- При сбое верни предыдущие рабочие версии frontend и backend из истории деплоев и повтори health и прямой переход. Изменение маршрутов или домена требует проверки CORS и отдельного согласования изменений Supabase Auth.
