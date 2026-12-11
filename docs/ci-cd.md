# CI/CD Poly Assistant

На 3 декабря 2026 года последний завершённый выпуск — v0.1.2 Beta. Тег и публичный маркер совпали с SHA успешного запуска. Инструкция ниже сохраняет порядок первого выпуска и повторного запуска. [Аудит выпуска](project-audit.md#последний-выпуск) · [Успешный запуск](https://github.com/Infinity-CHL/poly-assistant/actions/runs/46544760710)

`develop` используется для работы и preview, `main` — для production. Git-тег `vX.Y.Z` идентифицирует опубликованный SHA. CI проверяет push и PR и отменяет устаревшие проверки. PR не получает production credentials. Защитите `main` правилом: изменения только через PR, обязательный успешный `CI / checks`, запрет force push и удаления, актуальная ветка перед merge. Включите merge commits или squash merge. Release дополнительно проверяет, что точный SHA относится к объединённому PR в `main`. Автоматическое объединение не настраивается. [Защита веток GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)

Quality и два браузерных запуска выполняются параллельно. Итоговый job `checks` сохраняет имя обязательной проверки и требует успеха всех запусков. Диагностика Chromium и WebKit сохраняется отдельно. npm использует существующий кеш. Каждый браузер устанавливается по версии Playwright из lockfile вместе с системными библиотеками Ubuntu. Кеш браузерных бинарников возможен с ключом для ОС, архитектуры, движка и версии Playwright. Восстановление кеша сопоставимо по времени с загрузкой, а системные библиотеки всё равно нужно устанавливать. [Рекомендации Playwright](https://playwright.dev/docs/ci#caching-browsers)

## Версия и заметки

Используйте Conventional Commits (`fix`, `feat`, `perf`, `refactor`, `docs`, `test`, `chore`, `!` или footer `BREAKING CHANGE`). Отдельный release PR фиксирует следующую версию до сборки через `npm version X.Y.Z --no-git-tag-version --ignore-scripts`. Правило для 0.x — fix/perf обычно patch, изменения возможностей и совместимости обычно minor. Первый согласованный кандидат — **0.1.2 Beta**. Заполните `releases/candidate.json` русскими пользовательскими заметками и добавьте запись в секцию «В разработке» CHANGELOG. Обычные коммиты версию не меняют. Workflow сверяет `package.json`, `package-lock.json`, версию в секции «В разработке» и заметки, затем создаёт тег и GitHub Release после smoke. SPA читает версию из package.json. Прошлые заметки хранятся в `releases/published` и опубликованных строках. Автоматический коммит для обновления changelog не используется.

## Настройка GitHub и платформ

1. Создайте GitHub Environment `production` для `main`, с required reviewer — владельцем проекта. Для единственного владельца проверьте, что запрет self-review не блокирует выпуск. Добавляйте секреты **в Environment**, не на уровне репозитория. При отсутствии environment secrets или required reviewers на текущем тарифе используйте согласованный ручной процесс и оставьте `PRODUCTION_RELEASE_ENABLED=false`. GitHub Free поддерживает защиту окружения с reviewer у публичного репозитория. [Окружения GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
2. Отключите автоматические production-деплои Git на Render и Vercel. Preview для `develop` можно оставить. На Vercel используйте настройку Git, исключающую сборки main, или отключите автоназначение production-домена и проверьте, что push не заменяет боевой deploy. Staging через Vercel CLI `48.12.0` использует `--prebuilt --prod --skip-domain` и архив `tgz`. Workflow предварительно проверяет проект и привязку production-домена через Vercel API, а также сверяет SHA staging-сборки до запуска миграций. После остальных проверок workflow вызывает `promote`. [Vercel CLI](https://vercel.com/docs/cli/deploying-from-cli) · [Render Deploys](https://render.com/docs/deploys)
3. На Render в Service → Environment явно задайте `ASSISTANT_ACCESS_MODE=owner`, сохраните `ASSISTANT_OWNER_ID`, выключите `SCHEDULE_DYNAMIC_IMPORT_ENABLED` и `SCHEDULE_AUTO_SYNC_ENABLED` значением `false`. Убедитесь, что Env Groups не переопределяют эти параметры. Проверьте прежние серверные ключи, CORS, SMTP и переходные email-шаблоны отдельно. [Порядок OTP и отката Auth](release-v0.1.1.md)

| GitHub Production Secrets | Где получить |
| --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Supabase Account → Access Tokens. Для ограниченного токена права чтения проекта/ветки и доступа к подключению БД по документации CLI. |
| `SUPABASE_DB_PASSWORD` | Пароль БД существующего Supabase из защищённого хранилища команды. Dashboard → Project Settings → Database управляет им. Ротацию согласуйте отдельно. |
| `SUPABASE_RELEASE_KEY` | Supabase Project Settings → API Keys → Secret key для записи опубликованной версии через Data API. Хранить только в Environment. |
| `RENDER_API_KEY` | Render Account Settings → API Keys, ключ владельца доступного сервиса. |
| `VERCEL_TOKEN` | Vercel Account Settings → Tokens, ограничьте срок и область нужным аккаунтом. |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Только если доступный тариф поддерживает automation bypass для protected staging. Vercel → Project → Deployment Protection. Иначе нужен доступный staging URL для проверки. |

| GitHub Production Variables | Значение или источник |
| --- | --- |
| `PRODUCTION_RELEASE_ENABLED` | `true` только после подготовки окружения |
| `SUPABASE_PROJECT_REF` | `hstvofipasoatdcechdq`, Project Settings → General |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Публичный `sb_publishable_…`, Supabase API Keys |
| `RENDER_SERVICE_ID` | Сервис `poly-assistant-api`, ID `srv-…` в Dashboard |
| `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | `orgId` и `projectId` после `vercel link` из локального `.vercel/project.json` или Dashboard |

GitHub даёт краткоживущий `GITHUB_TOKEN` с `contents:write` только release job. В сборку попадают три публичные переменные Vite. CI проверяет артефакты на известные форматы секретов и контрольные значения, release повторяет проверку с реальными значениями в памяти без печати. Сканер дополняет разграничение окружений. Vercel Hobby может ограничивать деплой из Git-организации, число сборок и откат только предыдущим deploy. Render Free спит без трафика. Health проверяется с ограниченным ожиданием и без вызовов GigaChat. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Render Free](https://render.com/docs/free)

## Первый выпуск и повтор

При сбое Vercel смотрите Actions Summary. В нём видны команда, версия CLI, код выхода и ограниченный вывод с маскировкой учётных данных. При `401`, `403` или `404` сверяйте оба ID с `.vercel/project.json` и проверьте доступ токена к проекту. Если CLI укажет на ограничение автора Git-коммита, проверьте подключение GitHub к аккаунту владельца Vercel. [Подключение CLI](https://vercel.com/docs/cli/global-options) · [Ограничения совместной работы](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)

1. Убедитесь, что до релиза базе применены все базовые миграции по `20261130130000`, включая согласованную смену RPC. Старый Render после отзыва прав на legacy RPC несовместим с новым контрактом. При недостающей базовой миграции workflow остановится. В подтверждённый выпуск v0.1.2 входят миграции истории обновлений и приватных аватарок. Они применяются перед продвижением SPA.
2. Объедините проверенный release PR в `main`. Подтвердите job в Environment `production` один раз. Для повторного запуска используйте **Production release → Run workflow → main** с прежним SHA ветки. Если `main` уже изменился, старый запуск остановится. Повтор учитывает существующий deploy по SHA, Supabase migration history, тег и уникальную строку версии. Незавершённый активный выпуск не отменяется автоматически.
3. Проверьте GitHub Actions Summary. Порядок: CI → Vercel staging → dry-run и Supabase → Render → проверка staging → продвижение → production smoke → GitHub Release → уведомление. При ошибке workflow останавливается на соответствующем этапе. Smoke проверяет SHA и версию SPA, прямые маршруты, manifest, SW, health, CORS и отказ анонимному AI-запросу. Проверка не расходует GigaChat и не проверяет реальную генерацию или почту.

### Миграции и восстановление

Решение о совместимости принимается при ревью содержимого SQL и закрепляется SHA-256 в `scripts/release/migrations.json`. Проверки прогоняют всю цепочку на локальном PostgreSQL/PGlite. CLI работает во временном каталоге с согласованным набором SQL, сверяет production ref и историю через dry-run. Для v0.1.2 разрешены `20261201090000_release_updates.sql` и затем `20261201100000_profile_avatars.sql`. Первая добавляет таблицы релизов и отметок просмотра. Вторая добавляет необязательный `profiles.avatar_path`, приватный bucket и политики Storage. Старый клиент по-прежнему может читать и редактировать профиль. Шаг запрещает seed, repair, reset и Vault. Dry-run остановит выпуск при неизвестных миграциях или несовпадении истории. После выпуска проверьте загрузку аватара и изоляцию через Storage API с двумя тестовыми аккаунтами.

У кандидата v0.2.0 список `eligible` пуст. Три уже применённые миграции находятся в `applied` и остаются в рабочей папке для сверки с production. Если CLI обнаружит ожидающую SQL, workflow завершится до обновления backend. [Граница выпуска](product-release-plan.md#граница-v020-beta)

`eligible` разрешает применение после dry-run. `applied` описывает уже выполненный SQL с подтверждённой production-историей и закреплённым SHA-256. Эти файлы присутствуют в рабочей папке для сверки локальной и удалённой истории. Если dry-run предлагает файл из `applied`, выпуск останавливается до записи. `deferred` исключает файл из рабочей папки. Категории взаимно исключаются.

Для несовместимого или разрушительного SQL подготовьте отдельный операторский процесс с отдельным подтверждением владельца. Сначала добавьте совместимые объекты, затем разверните переходный код, проверьте оба клиента и только отдельным шагом удаляйте старый контракт. Не запускайте независимые операции миграции параллельно release job.

- **Vercel:** верните предыдущий рабочий deployment через Instant Rollback. Для отката OTP сначала восстановите переходные email-шаблоны. Если уведомление уже опубликовано, право ручной корректировки публичной истории остаётся у оператора. Клиент проверяет SHA фактической сборки перед переключением.
- **Render:** восстановите совместимый deployment из сохранённых ID. Старый backend с legacy RPC нельзя возвращать после отзыва их прав без отдельного плана.
- **Supabase:** при частичном применении изучите историю и исходный SQL, затем повторите dry-run. Обновляйте схему вперёд проверенной миграцией или восстанавливайте по согласованному плану. Автоматического SQL rollback нет.
- **Promotion уже прошёл:** повтор сначала проверит боевой SHA и повторит smoke. GitHub Release создаётся после smoke, один broadcast публикуется по ключу версии. Перед ручным исправлением проверьте Actions Summary и состояние внешних сервисов. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) · [Render Rollbacks](https://render.com/docs/rollbacks)

## Обновления в приложении

Одна публичная запись `app_releases` представляет успешный релиз и пригодна для будущего отправителя push. Персональные отметки просмотра хранятся в `app_release_reads` под RLS владельца. Запись видна в существующем центре уведомлений и истории настроек. Сведения о неудачном smoke туда не попадают. Web Push пока отсутствует.

PWA сверяет версию и SHA опубликованной записи с `/release-build.json` на боевом домене. Обновление запускает пользователь. Открытый редактор задач, ввод кода, загрузка аватара, мутации, черновик чата и генерация удерживают текущую страницу. После явного обновления сохраняются URL диалога и сессия Supabase. Другая вкладка новой SPA не перезагружается автоматически. Старый клиент 0.1.1 сохраняет своё поведение до первой установки нового Service Worker. Локально проверена смена production-сборок 0.1.1 → 0.1.2 в Chromium с настоящим Service Worker. Установку и переход в standalone на физических устройствах подтвердите на HTTPS после выпуска. Черновики чата не записываются в служебные кеши, пользователь отправляет или закрывает черновик до обновления. Очистка Workbox касается статической оболочки.

### Запуск с v0.5.0

Автоматический Production release запускается при изменении `releases/candidate.json` в `main`. Read-only job сравнивает версии до и после push; одинаковая версия пропускает публикацию, понижение или неизвестная предыдущая версия останавливает workflow. Обычные PR без изменения кандидата проходят CI без публикации. Ручной workflow остаётся для повторной попытки на точном SHA. Изменение заметок кандидата той же версии не разрешает переназначать существующий тег; защита в `production.ts` сохраняется.
