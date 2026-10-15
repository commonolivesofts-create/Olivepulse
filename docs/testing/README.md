# Testing

## Server tests (`server/`)

```
cd server
npm test
```

- Uses a **separate database**, `olivepulse_test` (the `TEST_DB_NAME` setting). It is created automatically on the first run, then migrated and seeded before every run.
- Test data is **deleted** between tests. The setup refuses to run against any database whose name does not end in `_test`, so `olivepulse_dev` is never touched.
- MySQL must be running in XAMPP. Credentials come from `server/.env` (`DB_HOST`, `DB_USER`, `DB_PASSWORD`).
- Test files run one after another (they share the database).

| File | What it checks |
|---|---|
| `tests/system.test.js` | `/health`, `/ready`, 404 and invalid JSON responses |
| `tests/auth.login.test.js` | Sign-in success and failures, identical error for unknown email and wrong password, disabled/inactive accounts (AC-02), rate limiting, CSRF |
| `tests/auth.session.test.js` | Logout, idle and absolute timeouts, disabled account ends sessions, sign out other devices, cannot revoke another user's session, password change, profile safe fields |
| `tests/auth.activate.test.js` | `admin:create` bootstrap rules, activation link single-use and expiry, password policy |
| `tests/access.test.js` | Reporting-tree scope (recursive CTE), role → data scope, `requirePermission`, password policy |

Helpers in `tests/helpers.js`: `resetData()`, `createPerson({ role, managerEmployeeId, ... })`, `signIn(app, { user })`.

## Client tests (`client/`)

```
cd client
npm test
```

Component tests with Vitest, Testing Library and jsdom. No server or database needed.

| File | What it checks |
|---|---|
| `src/features/auth/LoginPage.test.jsx` | Required fields, server error display, session-ended message, safe redirect after sign-in |

## Before committing

Run in both `server/` and `client/`: `npm test`, `npm run lint`, `npm run format:check`.
