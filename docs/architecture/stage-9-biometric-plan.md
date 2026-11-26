# Stage 9 plan — Biometric devices and collector

Status: **APPROVED by the product owner on 2026-11-26** (plan and tables #60–65 in [schema-blueprint.md](../database/schema-blueprint.md#hrms-biometric--stage-9)).

Source: `OlivePulse_HRMS_Functional_Requirements.xlsx`, sections 07 and 08 (rows 59–85), plus row 32 (biometric mapping), row 180 (sync report), row 187 (collector credentials) and row 189 (sync settings). Builds on Stage 7: biometric punches become `attendance_punches` with source `BIOMETRIC` and are calculated exactly like manual ones.

## How it fits together

```
 fingerprint devices (eSSL / ZKTeco protocol, on the school / office network)
        │  read by
        ▼
 OlivePulse Collector — a small Windows program (Python + FastAPI), one per site
   • reads punches live, saves each one in a local SQLite queue first
   • sends them in batches (every 60–120 s, ≤ 100 per batch) over HTTPS
   • heartbeat every minute; recovery reads after a restart or disconnection
        │  outbound HTTPS only, with its own revocable key (never a database password)
        ▼
 OlivePulse server (Express)
   • stores every observation unchanged (raw punch register)
   • matches device user → employee (dated mapping), skips punches before go-live
   • turns matched punches into attendance punches and recalculates the day
   • answers per record: accepted / already stored / invalid / unmapped / retry
```

## Sub-stages

Each sub-stage ends with the usual file list, commands and checklist, and I stop for you to test it.

| Sub-stage | What you get | Rows |
|---|---|---|
| **9A** Devices & mapping ✅ built 2026-11-26 | Device master (code, model, IP / port, entity, collector, go-live instant). Collector master with a revocable key (shown once, stored only as a hash). Employee ↔ device user ID mapping, dated. | 32, 59, 60, 70, 85, 187 |
| **9B** Punch intake ✅ built 2026-11-26 | Bulk intake API for collectors: validation per record, idempotency by observation and device event, raw punch register, go-live filter, repeated-scan flag, unmapped punches with re-process after mapping. Matched punches become attendance punches (attendance date from the shift, also overnight) and the day is recalculated; a manual correction is never overwritten silently. | 71–79, 84, 85, 97, 107 |
| **9C** Monitoring ✅ built 2026-11-26 | Heartbeats, device and collector health, sync history, recovery requests queued for the collector, clock-drift and log-capacity warnings, biometric reports. | 65–69, 78, 80–83, 180, 189 |
| **9D** Windows collector ✅ built 2026-11-26 | The Python program: live capture, SQLite queue, batch upload with retries, heartbeat, recovery with overlap, a small local status page, running as a Windows service that starts with the PC. Tested against a simulated device; a real device test with you. | 61–64, 66, 69, 81, 82 |

## Notes from 9A

- Collector key: `opc_` + 43 random characters; shown once on create or "New key"; only its SHA-256 hash and the last 4 characters are stored; never logged or audited. "New key" also re-activates a revoked collector.
- A device has one collector, a unique code and a unique IP + port. Go-live is entered in India time on the page and stored as an instant; empty = not live (nothing is used).
- Device user IDs are mapped per device and dated: on one device an ID means one person at a time, and a person has one ID per device at a time; the same ID may be used on other devices. The person must be in the device's entity.
- Biometric pages and APIs are Admin-only by default (`biometric.view`, `biometric.manage`).

## Notes from 9B

- Collector API: `POST /api/v1/collector/v1/punches`, `Authorization: Bearer opc_…`, mounted before the browser CSRF check (collectors send no cookies), 120 uploads per collector per minute, 1–500 records per batch.
- Each record: device must belong to the collector and be active; device time `YYYY-MM-DD HH:MM:SS` in the entity's time zone (kept as text; converted to UTC); more than 10 minutes in the future = INVALID (check the device clock). Answers: ACCEPTED (+ result), ALREADY_STORED, INVALID, RETRY.
- Results: BEFORE_GO_LIVE, UNMAPPED, REPEAT (same person, same device, within 2 minutes of a used scan), CONFLICT (approved / locked month, person not in the entity, or a hand-corrected day — that day is flagged), MAPPED.
- Attendance date: of the local date and the day before, the one whose shift window (shift ± the policy's punch window) contains the scan and is closest to it — night-shift scans after midnight go to the start date.
- Device in/out codes are kept but not trusted: biometric punches have type UNKNOWN; the first IN / last OUT policy reads them in time order (with IN/OUT pairs the day is flagged for checking).
- Adding a mapping or moving a go-live re-processes waiting scans automatically; "Re-process waiting scans" does it by hand.
- Test tool until the collector exists: `npm run collector:send -- --key opc_… --device CODE --user 101 --time "YYYY-MM-DD HH:MM:SS"`.

## Notes from 9C

- Heartbeat every minute (`POST /api/v1/collector/v1/heartbeat`): the collector's version, uptime, queue (waiting / failed), last upload and per device: reachable or the error, logs kept on the device, clock difference. No attendance records. The answer carries the device list, the upload settings (60 s, at most 120 s, 100 per batch), the repeat window and the queued re-reads.
- States: collector ONLINE when heard from in the last 3 minutes, else OFFLINE (NEVER before its first call, REVOKED when its key is revoked). Device CONNECTED when its collector confirmed it in the last 15 minutes, DISCONNECTED otherwise — and UNKNOWN while the collector itself is offline (a collector outage is not a device outage, row 65).
- Warnings: clock off by more than 2 minutes, no go-live, scans without a mapped employee in the last 7 days, scans that could not be sent.
- Re-read a period (≤ 31 days, never before go-live): queued; the collector picks it up from its heartbeat, reads that period with overlap, sends it (duplicates are recognised) and reports the counts.
- Settings: the repeat window (0–30 minutes). Sync report per device and day, with Excel.
- The test tool can send a heartbeat: `npm run collector:send -- --key opc_… --heartbeat --device CODE [--down]`.
- Alerts by email / notifications for an offline collector (row 191) are not built yet: the health page shows the warnings.

## Notes from 9D

- `collector/` is a Python 3.12 program (pyzk 0.9, httpx, FastAPI + uvicorn for the status page, SQLite queue); see `collector/README.md`.
- One worker per device: connect, catch-up read from the last seen scan (minus 10 minutes, or everything since go-live on the first run), live capture, and every 5 minutes a status read (logs on the device, clock) plus a full catch-up read. Reconnects with a growing wait (5 s up to 2 minutes).
- Observation key `DEVICE-USER-YYYYMMDDHHMMSS` and device event key `USER-YYYYMMDDHHMMSS` are stable, so restarts and re-reads never create a second record (locally or on the server). Scans before go-live are not sent.
- The device list (code, IP, port, go-live) comes only from the server with each heartbeat; changing a device's IP or port on the server reconnects it.
- Re-reads read the whole device log and keep the period plus 5 minutes either side (pyzk cannot read a time range); the result reports scanned / sent (newly queued) / skipped.
- Running in the background: a Windows scheduled task as SYSTEM, at startup, restarting every minute if it stops. Chosen over a classic Windows service because it needs no extra programs and no pywin32 setup; it behaves the same (starts with the PC without login).
- `DEVICE_DRIVER=sim` gives a simulated device for testing. Verified end to end against a test server on `olivepulse_test`: live scans uploaded and accepted, a re-read reported 36 read / 0 new / 36 skipped. A test with a real eSSL device is still to do on site.
- Device IN/OUT codes are sent as `punchCode` and still treated as UNKNOWN by the server (as decided).

## Key design rules

- **Raw evidence is never edited.** The original device time and code are kept exactly as received, next to the UTC time and the entity's time-zone reading (row 73).
- **Idempotent intake.** The same observation sent twice (retry, recovery overlap, two collectors) is stored once, enforced by database unique keys, not by batch numbers (row 74).
- **Acknowledge only after commit.** The collector marks a record as sent only when the server answered "accepted" or "already stored" (row 77).
- **One bad record never rejects the others** (row 72).
- **Nothing before go-live.** Punches older than the device's go-live instant are recorded as skipped, never turned into attendance, and old device logs are never deleted (row 85).
- **Never invent an employee.** A device user without a mapping stays "unmapped" until HR adds the mapping, then it can be re-processed (row 76).
- **Manual corrections win.** A device punch for a day that was corrected by hand is stored, but the day is only flagged for checking, not changed (rows 97, 107).
- **The collector only talks outward.** The server never connects to the devices; recovery requests wait in a queue the collector polls (row 83).

## Decisions (answered 2026-11-26)

1 → **eSSL devices on the ZKTeco protocol** (network, port 4370); exact models are noted per device in the device master. 2 → **one Windows PC per site**, always on, on the devices' network, with Python 3.12: one collector per site, running as a Windows service. 3 → a repeat scan is the same person on the same device within **2 minutes** (setting `biometric.repeat_minutes`, a `system_settings` row, changeable later). 4 → **the manual correction wins**: the device punch is stored as evidence and the day is flagged for checking.

Original questions:

1. **Devices:** which eSSL models, how many, and at which sites? Do they support the ZKTeco (pyzk) protocol over the network on port 4370?
2. **Collector PC:** is there one Windows PC per site that stays on, on the same network as the devices, where Python 3.12 can be installed?
3. **Repeated scans:** a second scan by the same person on the same device within how many minutes counts as a repeat (still kept, but not used as a new IN/OUT)? The spreadsheet suggests making it configurable; proposed default 2 minutes.
4. **Device punch after a manual correction:** keep the manual correction and only flag the day for checking (proposed), or let the device punches replace it?
