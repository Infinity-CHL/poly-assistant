# Активация ежедневной синхронизации расписания

Статус #038.2 — механизм подготовлен и проверяется локально. `SCHEDULE_DAILY_WORKFLOW_ENABLED` в GitHub и `SCHEDULE_DAILY_SYNC_ENABLED` на runner выключены по умолчанию. Динамический импорт в SPA и прежний периодический цикл Render также остаются выключенными.

## Перед включением

- Согласовать доступ к официальным архивам и проверить актуальность обоих режимов на ограниченной выборке зарегистрированных групп. На 5 декабря 2026 года HEAD `semester.json` возвращал 200 с `Last-Modified` от 30 апреля 2025 года. Повторный HEAD для `session-file.json` показал 4 декабря 2026 года. Публичная выдача сессии 261-322 на 5 декабря вернула 22 строки за 11–24 января 2027 года. Ранее опубликованный срез содержал 26 записей. Расхождение требует редакторской сверки с источником. Запуск с таким архивом пар остаётся заблокированным. [Сведения об источнике](schedule-integration.md)
- На изолированном стенде сверить наличие согласованных миграций `20261130120000_dynamic_schedule_import.sql` и `20261130130000_schedule_auto_sync.sql`. Workflow не применяет SQL-миграции. Отдельно проверить сетевой доступ runner к PostgreSQL с `sslmode=verify-full` под ролью импортёра. Дать роли только необходимые права на чтение групп, журналы и публикацию расписания.
- Настроить GitHub Environment `schedule-sync` с доступом из защищённой ветки по умолчанию. Существующую переменную подключения `SCHEDULE_DATABASE_URL` задать как секрет окружения после согласования. Передать значение только шагу запуска. Оставить `VITE_SCHEDULE_DYNAMIC_IMPORT_ENABLED`, `SCHEDULE_DYNAMIC_IMPORT_ENABLED` и `SCHEDULE_AUTO_SYNC_ENABLED` выключенными при включении одного ежедневного runner.
- Выполнить пробный запуск команды `npm run schedule:sync-daily` с `SCHEDULE_DAILY_SYNC_ENABLED=true` на стенде. Проверить две попытки одного дня и совпадающие запуски. Повторить с 429, 503 и старым архивом. Сверить успешные даты в `schedule_sync_scopes` и неуспешные попытки в `sync_logs`. Убедиться, что снимок и сведения о занятиях сохранены. Исчезнувшая строка остаётся сигналом `source_missing` с `confirmed: false`.
- После утверждения выпуска задать `SCHEDULE_DAILY_WORKFLOW_ENABLED=true` только в репозитории с проверенной веткой по умолчанию. Убедиться, что правила окружения позволяют плановому заданию работать без ежедневного ручного подтверждения.

## Расписание и контроль работы

Workflow запланирован на `03:00 UTC` (06:00 МСК), имеет общую группу concurrency и запускает то же серверное хранилище и импортёр. Render и открытый браузер для этой команды не требуются. Фактический старт GitHub Actions может запаздывать, особенно на границе часа. В публичном репозитории плановые запуски могут отключиться после 60 дней без активности. При пропуске возможен однократный ручной запуск `workflow_dispatch` из ветки по умолчанию. Расчёт среза привязан к ближайшим прошедшим 06:00 МСК, поэтому задержка в пределах этого окна не сдвигает запуск следующего дня. [GitHub Actions schedule](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

Команда отдельно считает группы с успешной проверкой пар и экзаменов после одного и того же порога 06:00 МСК. Если подтверждённые обновления есть не у всех групп, runner выдаёт предупреждение GitHub Actions с агрегированными числами. Без свежей записи могут остаться группы без опубликованной сессии, в cooldown или с ошибкой источника. Проверяйте и успешность workflow, и результаты двух режимов в журнале. Успешный код выхода подтверждает обработку очереди, даже если источник вернул документированную ошибку. В журнале остаются отдельные попытки для пар и экзаменов. Системные ошибки очереди или выход за лимит пакетов завершают команду с ошибкой. Если группа отложена из-за активной lease или `Retry-After`, она остаётся доступной для следующего разрешённого прохода.

При сбое выключите `SCHEDULE_DAILY_WORKFLOW_ENABLED`. Сохранённые срезы и записи истории останутся на месте. Не запускайте цикл Render и GitHub runner одновременно для поддержания свежести. Render Free приостанавливается без входящего трафика, а Render Cron имеет минимальную ежемесячную плату. [Render Free](https://render.com/docs/free) · [Render Cron](https://render.com/docs/cronjobs)

### Read-only source health (v0.4.3 development)

Run `node server/schedule/check-source.ts 261-322` with up to ten
official group codes. The probe executes the same freshness and normalization
checks as the importer; it never connects to the database. A blocked source
returns a nonzero exit code and a per-group, per-mode reason. The
`Official source health` workflow checks this daily at 05:15 MSK after
merging to the default branch. It does not activate the 06:00 import.
Do not enable writes until both freshness and completeness have been reviewed.
The existing knowledge review CLI remains read-only with respect to published
cards; its persistent review journal and approval workflow still need an
operational deployment.

## v0.4.5: управление динамической загрузкой

Проверка 7 декабря 2026 года: архив обычных пар для 261-322, 243-322 и 262-611 отклонён как устаревший. Архив экзаменов прошёл структурную проверку для 261-322 и 262-611, но не содержит 243-322. Это не подтверждает полноту экзаменов. Не включать запись до согласования актуального источника и сверки расхождений.

После отдельной приёмки: задать на Render SCHEDULE_DYNAMIC_IMPORT_ENABLED=true и защищённый SCHEDULE_DATABASE_URL с проверкой TLS. В GitHub создать repository variable SCHEDULE_DYNAMIC_IMPORT_ENABLED=true, передаваемую в публичную сборку; релиз проверяет совпадение флагов. При выключенной переменной сборка не обращается к импортёру. Render SCHEDULE_AUTO_SYNC_ENABLED остаётся false; плановый runner включается независимо по существующему чек-листу. При сбое выключить флаги, не удаляя опубликованные данные. Не использовать групповой endpoint с подменой браузерных заголовков.
