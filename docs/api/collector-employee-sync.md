# Collector Employee Data Sync API

The attendance collector (the small program next to the biometric devices) pulls the employee list it needs from the
HRMS. The HRMS never connects to the collector: the collector stays **outbound-only** (stage-9 design), and change
notifications ride on its existing heartbeat.

- Base URL: `https://<hrms-host>/api/v1`
- Format: JSON, UTF-8. Times are ISO 8601 UTC (`2026-12-03T05:14:22.120Z`). Dates are `YYYY-MM-DD`.
- Code: `server/src/modules/biometric/employeeSync.service.js`, route in `collector.routes.js`; tests in
  `server/tests/biometric.employeeSync.test.js`.
- No new tables or columns were added. The API uses the existing `employees`, `employee_biometric_ids`,
  `biometric_devices` and `biometric_collectors` tables.

## 1. Authentication (reused, not new)

The API uses the **existing collector key** that already protects `/collector/v1/punches` and `/heartbeat`.

| Item | Detail |
| --- | --- |
| Header | `Authorization: Bearer opc_<secret>` |
| Issued by | Admin → Biometric → Collectors → add collector (the key is shown **once**) |
| Stored as | SHA-256 hash only (`biometric_collectors.credential_hash`); the plain key is never saved |
| Rotate / revoke | Admin → Biometric → Collectors. A revoked or rotated key stops working at once |
| Cookies / CSRF | None. It is a machine API, so it is mounted before the browser CSRF check |
| Rate limit | 120 requests per minute per collector, shared with the other collector endpoints |
| Transport | HTTPS only in production. Keep the key in the collector's config file or a secret store, never in code |

## 2. Endpoints

### 2.1 `GET /collector/v1/employees`: pull employees (full or incremental)

| Query parameter | Type | Required | Meaning |
| --- | --- | --- | --- |
| `cursor` | string (base64url, ≤ 200) | no | The `meta.nextCursor` from the previous call. **Omit it** for a full sync |
| `limit` | integer 1–500 | no (default 200) | Page size |

Any other query parameter is rejected (`400 VALIDATION_ERROR`).

**Scope (least privilege):** only employees who have, or had, a device user ID on a device **owned by this collector**.
Fields are minimal. Phone, e-mail, salary and similar fields are never sent.

**Response 200**

```json
{
  "success": true,
  "data": [
    {
      "employeeCode": "EMP-0012",
      "displayName": "Sara Khan",
      "firstName": "Sara",
      "lastName": "Khan",
      "status": "ACTIVE",
      "action": "UPSERT",
      "devices": [
        {
          "deviceCode": "OES-GATE",
          "deviceUserId": "101",
          "effectiveFrom": "2026-01-01",
          "effectiveTo": null,
          "active": true
        }
      ],
      "changedAt": "2026-12-03T05:14:22.120Z"
    },
    {
      "employeeCode": "EMP-0031",
      "displayName": "Ali Raza",
      "firstName": "Ali",
      "lastName": "Raza",
      "status": "INACTIVE",
      "action": "REMOVE",
      "devices": [
        {
          "deviceCode": "OES-GATE",
          "deviceUserId": "145",
          "effectiveFrom": "2025-06-01",
          "effectiveTo": null,
          "active": true
        }
      ],
      "changedAt": "2026-12-03T05:20:01.004Z"
    }
  ],
  "meta": {
    "fullSync": false,
    "count": 2,
    "hasMore": false,
    "nextCursor": "MTc2NDczODgwMTAwNC4zMQ",
    "serverTime": "2026-12-03T05:25:00.000Z"
  }
}
```

| Field | Meaning |
| --- | --- |
| `employeeCode` | Stable unique key. **Use it as the record key on the collector** (upsert by it) |
| `status` | `ACTIVE` or `INACTIVE` (deactivated in HRMS) |
| `action` | `UPSERT`: the employee is active and has at least one device ID valid today, so add or refresh them. `REMOVE`: the employee is deactivated, or has no current device ID on this collector, so remove or disable them on the device |
| `devices[]` | Every mapping on this collector's devices, past ones included. `active` = valid today |
| `changedAt` | When this employee's data (or a mapping) last changed. Ignore a record older than the one you already hold |
| `meta.fullSync` | `true` when no cursor was sent. After the last page, any employee you hold that was **not** sent is out of scope, so remove them |
| `meta.hasMore` | `true`: call again at once with `nextCursor` |
| `meta.nextCursor` | Save it **only after** the page has been applied successfully |

### 2.2 `POST /collector/v1/heartbeat`: change notification (existing endpoint, one field added)

The request and all existing response fields are **unchanged**. The response now also has `data.employeeSync`:

```json
{
  "success": true,
  "data": {
    "serverTime": "2026-12-03T05:25:00.000Z",
    "settings": { "...": "unchanged" },
    "devices": [],
    "recoveryRequests": [],
    "employeeSync": { "latestChangeAt": "2026-12-03T05:20:01.004Z", "scopeCount": 42 }
  }
}
```

`latestChangeAt` is the newest change in this collector's scope (`null` when it has no mapped employees).
`scopeCount` is the number of employees in scope.

## 3. Synchronisation logic

**How changes are detected.** An employee's `changedAt` is the latest `updated_at` of:

1. the `employees` row (new employee, name change, deactivation through `status = INACTIVE`), and
2. its rows in `employee_biometric_ids` on this collector's devices (new mapping, changed ID, mapping ended with
   `effective_to`).

Employees and mappings are never hard-deleted in OlivePulse, so every new, changed and deactivated employee is caught by
timestamps alone.

**Collector algorithm**

```
on first start (or when told to resync, or after INVALID_CURSOR):
    cursor = none; seen = {}
    loop: GET /employees?limit=200[&cursor=…]
          apply each record by employeeCode (UPSERT / REMOVE); add to seen
          save meta.nextCursor; stop when hasMore = false
    remove local employees not in seen            # full sync only

every heartbeat (about once a minute):
    if employeeSync.latestChangeAt > lastAppliedChangeAt:
        loop GET /employees?cursor=<saved>&limit=200 until hasMore = false
        apply records; save nextCursor and lastAppliedChangeAt = max(changedAt)

optional safety net: run a full sync once a day
```

**Duplicate prevention and consistency**

- **Keyset cursor** on (`changedAt`, employee id): each page continues exactly after the last row sent. Nothing is
  repeated or skipped between pages, even when rows change in the meantime (a changed row simply moves to the end).
- **Settle window:** changes younger than 2 seconds are held back until the next call. A database transaction still
  committing therefore can't be skipped.
- **Idempotent apply:** records are keyed by `employeeCode` and carry `changedAt`. Applying the same page twice (for
  example after a crash before the cursor was saved) gives the same result.
- **No new data → same cursor:** an incremental call with nothing new returns `data: []` and the cursor unchanged.
- **Read-only:** the endpoint never changes HRMS data.

## 4. Errors

All errors use `{ "success": false, "error": { "code", "message", "details?" }, "requestId" }`.

```json
{
  "success": false,
  "error": { "code": "INVALID_CURSOR", "message": "The sync cursor is not valid; start a full sync without a cursor." },
  "requestId": "6f1c2a9e-…"
}
```

| HTTP | Code | When | What the collector should do |
| --- | --- | --- | --- |
| 400 | `VALIDATION_ERROR` | bad `limit`, malformed `cursor` characters, unknown query parameter | Fix the request; do not retry unchanged |
| 400 | `INVALID_CURSOR` | the cursor cannot be decoded | Throw it away and run a full sync |
| 401 | `COLLECTOR_UNAUTHENTICATED` | missing, wrong, rotated or revoked key | Stop and alert the admin; do not retry in a loop |
| 429 | `TOO_MANY_REQUESTS` | more than 120 calls per minute | Wait (see the `RateLimit` headers), then retry |
| 500 | `INTERNAL_ERROR` | server fault | Retry with backoff; keep the last saved cursor |

## 5. Quick test (Postman or curl, against a **test** server)

```bash
# full sync
curl -H "Authorization: Bearer opc_xxx" "http://localhost:4100/api/v1/collector/v1/employees?limit=50"
# incremental
curl -H "Authorization: Bearer opc_xxx" "http://localhost:4100/api/v1/collector/v1/employees?cursor=<nextCursor>"
```
