---
description: Проверка ТМС и состояния ПК 2 — короткий отчёт для телефона
---

Run a READ-ONLY health check of this PC (PC2-TMS, hostname `WIN-H4E5L2O21CS`, desktop, no battery).
Do NOT restart, stop, fix, edit or delete anything — only collect facts and report.
Fixes happen only after the user confirms.

SECURITY: never print `.env` contents, passwords or tokens. Bot logs contain the Telegram bot
token inside request URLs (`/bot<digits>:<secret>/...`) — never print raw bot log lines; print only
`msg` / `err.message`, and mask anything matching `\d{8,}:[A-Za-z0-9_-]{30,}`.

Run independent checks in parallel. Use the PowerShell tool unless noted.

## 1. TMS (Next.js, port 3000)
- Listener: `Get-NetTCPConnection -State Listen -LocalPort 3000` → must exist; get the PID's
  command line, expect `next start -H 0.0.0.0 -p 3000` from `LevAV_MAIN_SYSTEM`.
  Started by `PRODUCTION_START.bat` in a console window via task `LevAV TMS Autostart`
  (not a service, not pm2).
- HTTP with timing (Stopwatch): `http://localhost:3000` → 307/302/200 is OK (307 = redirect to login);
  `http://localhost:3000/login` → 200; `http://192.168.0.100:3000/api/auth/session` → 200 (LAN access).
  Report response time of `/login`; > 5 s is a problem.
  (`/api/health` needs a session → 401 without login is normal, do not report it.)

## 2. Database (PostgreSQL 17, service `LevAV_Postgres`, port 5434)
- `(Get-Service LevAV_Postgres).Status` → Running, StartType Automatic.
- `& C:\LevAV_DB\pgsql\bin\pg_isready.exe -h localhost -p 5434 -d levav_prod_local` → "accepting connections".
  Do NOT call `psql` without `-w` (it hangs on a password prompt).
- Backups: newest file in `%USERPROFILE%\LevAv_Postgres_Backups\db\` (task `LevAV PostgreSQL Daily Backup`,
  daily 13:00). ПРОБЛЕМА if none or older than 24 h (allow up to 26 h before 13:00 run), or the file's
  last line isn't `-- PostgreSQL database dump complete`. Log: `...\LevAv_Postgres_Backups\logs\pg_backup.log`.

## 3. TMS logs — errors in the last 2 hours
- Server log: `.runtime\npm_start_last.log` (Next.js stdout/stderr, NO timestamps). If its
  LastWriteTime is within 2 h, grep the last 300 lines for `error|exception|⨯|unhandled|ECONN|Prisma| 500 `
  (case-insensitive). `[finance-audit] ... ok` lines are normal.
- Scheduled jobs: for every task named `LevAV *` and `PC2-TMS Remote Control` show State,
  LastRunTime, LastTaskResult (0 = OK; 267009 = still running; 3221225786 = window was closed).
  - `LevAV Company Base Check` — every 5 min → LastRunTime older than 15 min is a problem.
    Log `logs\company_base_check.log`: count `FAILED` lines in the last 2 h.
  - `LevAV Wialon Mileage Sync` — daily 06:00, log `logs\wialon_sync.log`.
  - `LevAV Attachments Daily Backup` — daily 13:15.
  - `PC2-TMS Remote Control` must be Running (otherwise the phone can't reach this PC after reboot).
    "Running" is not enough: `start-rc.bat` loops forever even when `claude remote-control` dies instantly.
    Read the last 20 lines of `.runtime\remote_control.log`: if there are ≥ 3 `remote-control exited`
    lines within the last 10 min → ПРОБЛЕМА «Remote Control в цикле перезапуска — скорее всего слетел
    вход в Claude». Fix (needs user): run `/login`, then `Start-ScheduledTask "PC2-TMS Remote Control"`
    (stop the looping window first if the task is still Running). Also check a `claude.exe` process
    with `remote-control` in its command line exists.

## 4. Bot (only one on this PC)
`calorit-bmi-bot` (Telegram, long polling) under pm2, folder `%USERPROFILE%\OneDrive\Desktop\ИМТ БОТ`.
`levav_cargo_bot` and `LevAvWhatsApp` are NOT on this machine — don't search for them.
- Status via Bash (PowerShell's ConvertFrom-Json fails on pm2 output):
  `pm2 jlist | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{for(const p of JSON.parse(s))console.log(p.name,p.pm2_env.status,'restarts='+p.pm2_env.restart_time,'uptimeMin='+Math.round((Date.now()-p.pm2_env.pm_uptime)/60000))})"`
- Log `ИМТ БОТ\logs\bot.log` (pino JSON, `time` = epoch ms, level 50 = error), ~20 MB — read only the
  tail (~3000 lines) with node: count level-50 lines in the last 2 h + top-3 `msg`/`err.message`.
  `ETELEGRAM: 502 Bad Gateway` = Telegram-side, usually transient. No lines for days is info, not an error.

## 5. PC
- Boot time: `(Get-CimInstance Win32_OperatingSystem).LastBootUpTime`.
- Shutdowns / sleep in the last 24 h:
  `Get-WinEvent -FilterHashtable @{LogName='System'; Id=1074,6006,6008,41,42,107; StartTime=(Get-Date).AddHours(-24)} -ErrorAction SilentlyContinue`
  → list time + meaning (1074 shutdown/restart initiated, 6006 clean stop, 6008/41 UNEXPECTED
  shutdown = ПРОБЛЕМА, 42 sleep, 107 resume). No events = OK.
- Free space on C: (`Get-PSDrive C`) → ПРОБЛЕМА if < 10 GB.
- CPU `(Get-CimInstance Win32_Processor).LoadPercentage`, RAM free/total from `Win32_OperatingSystem`
  → ПРОБЛЕМА if CPU > 90 % or free RAM < 10 %.
- Battery: desktop, none — skip (if `Win32_Battery` ever returns something, ПРОБЛЕМА when not charging).

## Report format (Russian, short, phone-friendly, no wide tables)
```
PC2-TMS — OK | ПРОБЛЕМА   (HH:MM)
ТМС: ✅/❌  База: ✅/❌  Бот: ✅/❌  ПК включён с DD.MM HH:MM
Проблемы:
• <что> — <причина/факт из лога>
Предлагаю:
• <как исправить>; отметить, что требует подтверждения («да») или прав админа
```
If everything is OK, skip "Проблемы"/"Предлагаю" and add 1–2 key numbers instead
(time of last backup, `/login` response time, free space on C:).
