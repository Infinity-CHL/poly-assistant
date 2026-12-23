---
name: poly-release
description: "Релизный процесс Поли: ветки, PR, SemVer, CI, миграции, GitHub/Vercel/Render и production gates."
---

# poly-release

Прочитай docs/ci-cd.md, docs/release-checklist.md, scripts/release/migrations.json и актуальные workflows.

1. Работай в согласованной ветке от develop. Не трогай main, чужие изменения и presentation-assets/. Не создавай PR/Draft PR, не мержи и не деплой самостоятельно; владелец подтверждает эти действия.
2. Инженерная документация без функциональности не повышает версию. Для продуктового релиза согласуй package.json, package-lock.json, CHANGELOG, releases/candidate.json и releases/candidate.en.json.
3. SQL по умолчанию deferred; eligible только после отдельного согласования и проверки хеша и release-policy теста. Не применяй SQL вручную к production.
4. Требуй успешные Quality, Chromium, WebKit и checks на актуальном SHA. После разрешённого merge develop → main проверяй Production Release, опубликованный тег и целевой SHA Vercel/Render. Не ретегируй и не обходи gate при сбое.
5. Отчёт: SHA, PR, результаты CI, миграции, опубликованные компоненты, непроведённые smoke-тесты и ограничения. Уведомления о релизе не дублировать.

Никаких remote flags, secrets, Auth или production changes без явно согласованной операции.
