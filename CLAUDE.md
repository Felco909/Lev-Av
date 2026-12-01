# LevAV_MAIN_SYSTEM — контекст для Claude Code

## Стек
Next.js 16.4.6 (App Router) + React 19.2.7 + Prisma 6.7.0 + PostgreSQL, next-auth 4.24.15, TypeScript 5.2.2.
Документы: `docx`, `exceljs`, локальный LibreOffice для PDF (см. ниже).
Работает на основном ПК, доступ по LAN (статический IP 192.168.0.100), порт 3000.

Апгрейд с Next.js 14.2.28/React 18 на Next.js 16/React 19 смёржен (`c3536a7`), ветка — `main`
(переименована с `master` 18.07.2026, репозиторий теперь на GitHub: `Felco909/Lev-Av`, приватный).

Пересборка после изменений в бэкенде:
```
Remove-Item -Recurse -Force .next
npm run build
npm start
```

## Правила работы (важно!)
- Команды в PowerShell — вставлять ПО ОДНОЙ, не склеивать в один блок (иначе баги конкатенации).
- Для путей со спецсимволами (например `[id]`) — использовать `-LiteralPath`.
- Не читать файлы целиком, если нужен только фрагмент — сначала грепать/искать конкретное место.
- Перед правкой БД/финансового модуля — сначала показать план, потом код.
- Перед `npm run build`/`npm start` в проде — проверить, не запущен ли уже процесс на порту 3000/5434.

## Финансовая логика
Формула прибыли (не менять без явного запроса):
```
profit = clientRateAmd + totalClientExpensesAmd - carrierRateAmd - totalCarrierExpensesAmd
```
Точка истины: `lib/finance/formulas.ts:66` (`computeTripProfitAmd()`), вызывается из
`app/(app)/trips/_components/trip-form.tsx:640` (`profitAmd = useMemo(() => computeTripProfitAmd(...))`).
Формула переехала из инлайна в trip-form.tsx в отдельную функцию — используйте
`computeTripProfitAmd()` как точку истины, а не строку в trip-form.tsx.
В том же `lib/finance/formulas.ts` — смежные, но НЕ идентичные хелперы (`computeExpeditionProfitAmd`,
`computeOwnTransportProfitAmd`, используются в `lib/finance/finance-metrics-service.ts` — там расходы
одной суммой, без раздельных client/carrier expenses). Не путать эти места при правках.

Валюты: AMD/RUB/USD/EUR/GEL. Известный баг (уже исправлен, но следить): конвертация RUB считалась по курсу×1.
Единая логика в `lib/finance/*` (`finance-contract.ts`, `finance-metrics-service.ts`, `formulas.ts`,
`types.ts`, `validation-gate.ts`).
Роли с доступом к критичным финансовым полям (`lib/auth/role-guard.ts`):
`admin`, `owner`, `director`, `accountant` — правка `clientPaidAmount*`/`carrierPaidAmount*`/статусов оплаты.
`dispatcher` дополнительно допущен к номерам счёта/акта и генерации PDF/DOCX по заявке.

Доход собственного транспорта (рейс/машина/парк) — с 22.07.2026 считается ТОЛЬКО через явную
связь `Trip.vehicleTripId` (`lib/finance/own-fleet-income.ts`), даты заявки/рейса в расчёте
не участвуют. Заявка без рейса — нормальное переходное состояние («Ожидают привязки»,
`lib/vehicle-trips/attach-service.ts`), в доход не входит, пока не привязана явно. Подробности
миграции (было/стало, что устарело): `docs/own-fleet-income-migration.md`.

Данные о топливе — с 24.07.2026 единственный источник истины во всей системе (аналитика,
отчёты, себестоимость заявки, карточка машины, Excel-экспорт) — `VehicleTrip`/Wialon:
`calculatedFuelConsumedL`/`calculatedKm` (расход), `fuelCostAmd` (стоимость). **`FleetExpense`
(даже строки `expenseType='fuel'`) — отдельный расходный поток, никогда не подмешивается в
«Топливо»** — это конвенция эталонного `app/api/reports/own-fleet/route.ts`, легко нарушить
по ошибке при добавлении нового потребителя. `FuelRecord` — только ручной журнал заправок на
`/fuel`, больше нигде не читается. Подробности: `docs/fuel-data-migration.md`.

## Известные проблемные зоны (не наступать повторно)
1. **OneDrive / Postgres** — это НЕ периодическая проблема, а разовый инцидент, разобранный
   и закрытый 07.07.2026. Причина (подтверждено по реестру и меткам времени): обновление
   клиента OneDrive 01.05.2026 молча включило Known Folder Move для Desktop — БД физически
   оказалась внутри `C:\Users\user\OneDrive\Desktop\LevAV_MAIN_SYSTEM\LOCAL_DB_RUNTIME\...`.
   07.07.2026 данные перенесены в `C:\LevAV_DB\pgdata_localprod_utf8` (переезжали только файлы
   БД, не весь проект — сам проект по-прежнему в OneDrive, и это нормально, лишь бы БД была вне).
   `PG_DATA=` в `PRODUCTION_START.bat`/`HEALTH_CHECK.bat`/`SAFE_SHUTDOWN.bat` уже указывает на
   новый путь. Перед серьёзной работой с БД — свериться, что путь всё ещё `C:\LevAV_DB\...`
   (`Get-CimInstance Win32_Process -Filter "Name='postgres.exe'"`, смотреть аргумент `-D`).
2. **PDF-рендеринг** — после перехода с Abacus.AI (внешний, платный, отвалился по оплате)
   на локальный LibreOffice (`soffice --headless`, `lib/pdf-convert.ts`) выяснилось: LibreOffice
   игнорирует CSS `border`/`width`/`background` на `<table>`, но уважает старые HTML4-атрибуты
   (`border="1"`, `width="100%"`, `bgcolor="..."`). Файл: `lib/document-templates.ts`.
   Не использовать grid/flex/сложный CSS в шаблонах документов — только table + HTML4-атрибуты.
3. **Postgres крэшился с exception 0xC000013A** — разобрано и закрыто 13.07.2026. Причина:
   Postgres запускался консольно (`pg_ctl start` из `PRODUCTION_START.bat`), дочерние процессы
   наследовали ту же консоль, что и `npm run start`; любой console control event (закрытие
   окна/Ctrl+C/logoff) убивал случайный дочерний процесс Postgres → полный crash-restart.
   Повторялось 78 раз с 06.05.2026. Решение: Postgres зарегистрирован как служба Windows
   `LevAV_Postgres` (Automatic, Session 0, без консоли). `SAFE_SHUTDOWN.bat` больше не
   останавливает Postgres — служба работает постоянно, батник останавливает только Next.js.
   Подробности и команды отката: `docs/postgres-windows-service.md`.

## Данные (Prisma)
29 моделей в `prisma/schema.prisma`: заявки/рейсы (`Trip`, `VehicleTrip`, `VehicleTripEvent`, `Expense`,
`FleetExpense`, `RouteTemplate`), контрагенты (`Client`, `ClientContact`, `Carrier`, `Supplier`), флот
(`Vehicle`, `Driver`, `FuelRecord`, `TireSet`, `DocumentExpiry`, `DriverVehicleHistory`, `CompanyZone`),
финансы (`Payment`, `TripHistory`), документы (`DocumentTemplate`, `TripAttachment`, `TripDocumentIssue`,
`PartAttachment`), закупки (`PartPurchase`, `PartPayment`), сервис (`ServiceRegulation`, `ServiceRecord`),
`User`, `Setting`. (`Maintenance` удалена миграцией `20260809163519_remove_maintenance_model`.)

С 18.07.2026 схема отслеживается через **Prisma Migrate** (`prisma/migrations/0_init/` —
бейзлайн-миграция от текущего состояния боевой БД, применена через `migrate resolve --applied`
без выполнения SQL, т.к. на момент бейзлайна drift был нулевым). Новые изменения схемы —
`npx prisma migrate dev --name <описание>`, **не** `prisma db push` (у пользователя `postgres`
в `.env` есть CREATEDB для shadow-базы, дополнительной настройки не требуется). Перед серьёзной
правкой схемы — сначала план, потом код (см. «Правила работы»).

## Хранилище файлов
Основной путь вложений — локальный диск (`lib/attachment-service.ts`, `storage/uploads/...`,
`/api/upload/local`, `/api/files`). `clients/[id]/templates`, `templates` и `part-purchases*`
уже мигрированы на локальное хранилище (коммит `d66c9df`) — S3 там больше не используется.
Единственный оставшийся роут на S3 (`lib/s3.ts`) — `documents/by-client` (проверено грепом
`from '@/lib/s3'` по `app/`); на этой машине нет `~/.aws/credentials`, поэтому именно он сейчас
не работает. Не удивляться и не чинить как "новый баг" — известный, ещё не закрытый пункт
миграции.

## Статусы сделок
Воркфлоу: ... → "На оплату" → "Сверка" (чек-лист долг/налоговый код) → "Завершён".

## Бизнес-контекст (для генерации документов/текстов)
- Компания: ООО «Лев Энд Ав», Ереван, ул. С. Таронци 3/18, ИНН 02248043.
- Директор: А. Зограбян (RU) / Ա. Զոհրաբյան (AM) — это НЕ опечатка, разные языковые варианты.
- ~40–50 сделок/мес, 7 своих машин, маршруты Армения↔Россия↔Грузия/СНГ.

## Инструкции по /compact
При сжатии контекста — сохранять код изменений и результаты тестов/логов,
не сохранять историю обсуждений и промежуточные варианты.

## Что НЕ класть в этот файл
- Длинные логи, дампы БД, старые версии кода — только текущие правила и структура.
- Подробные инструкции по миграциям/redeploy — вынести в отдельные .md и ссылаться по пути,
  например `docs/onedrive-migration.md`, `docs/ati-su-integration.md`.

## Язык общения
Всегда отвечай пользователю на русском языке в чате и объяснениях.
Код, комментарии в коде, названия коммитов, названия переменных и функций —
оставляй на английском языке, как принято в разработке.
Эта инструкция должна применяться во всех последующих сессиях.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
