# Stage 2 file plan — Identity and employees

Status: **approved** — based on the decisions approved on 15 October 2026 ([open-decisions.md](open-decisions.md)).

Scope (requirements Section 12 / master prompt): onboarding, sessions, reset, RBAC resources and permission middleware, employee hierarchy, audit logging, app layout. Covers EMP-001…005, AUTH-001…003, ACC-01…05, AC-01, AC-02, AC-03 (view part), AC-13.

Built in three checkpoints ([D-20](open-decisions.md#d-20)). Each ends with: changed-files list, commands, checklist, tests passing, commit.

## New packages

| Where | Package | Version (checked 15 Oct 2026) | Why |
|---|---|---|---|
| server | `argon2` | 0.45.1 | Argon2id password hashing (has prebuilt Windows binaries) |
| server | `cookie-parser` | 1.4.7 | Read the session and CSRF cookies |
| server | `express-rate-limit` | 8.7.1 | Throttle login, activate, forgot and reset |
| server | `nodemailer` | 10.1.1 | Write emails to `.mail/` files in dev, or send via SMTP |
| client (dev) | `vitest` | 5.0.4 | Run React component tests |
| client (dev) | `@testing-library/react` | 16.3.3 | Render components in tests |
| client (dev) | `@testing-library/user-event` | 14.6.8 | Simulate typing and clicks |
| client (dev) | `@testing-library/jest-dom` | 7.0.1 | Readable assertions (`toBeInTheDocument`) |
| client (dev) | `jsdom` | 30.1.3 | Browser-like environment for tests |

## New environment variables (`server/.env.example`)

| Variable | Example | Purpose |
|---|---|---|
| `APP_URL` | `http://localhost:5173` | Base for links in emails |
| `SESSION_IDLE_MINUTES` | `120` | Idle timeout (D-14) |
| `SESSION_ABSOLUTE_HOURS` | `12` | Absolute timeout (D-14) |
| `COOKIE_SECURE` | `false` (dev) / `true` (prod) | `Secure` cookie flag; forced `true` in production |
| `INVITE_TTL_HOURS` | `72` | Activation link lifetime |
| `RESET_TTL_MINUTES` | `30` | Reset link lifetime |
| `MAIL_TRANSPORT` | `file` | `file` or `smtp` (D-12) |
| `MAIL_FROM` | `OlivePulse <no-reply@olivesofts.com>` | Sender |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | — | Only when `MAIL_TRANSPORT=smtp` |
| `TEST_DB_NAME` | `olivepulse_test` | Database used by integration tests (must end in `_test`) |

## Checkpoint 2A — Sign-in foundation ✅ built 15 Oct 2026

Differences from the plan below (same behaviour, fewer files):
- `requireAuth` and `requirePermission` live in `middleware/authenticate.js`; the profile routes are one file, `modules/profile/profile.module.js`.
- Models are grouped: `models/Employee.js`, `User.js`, `access.js`, `auth.js`, `system.js`, plus `jsonColumn.js` (MariaDB JSON helper).
- One seeder for roles + catalog + grants (`…140000-access-catalog.js`) instead of three.
- Added: `modules/auth/auth.presenter.js`, `utils/deviceLabel.js`, `modules/employees/employeeCode.js` (moved forward from 2B for `admin:create`), `POST /auth/sessions/revoke-others`, permission `system.view_status`.
- Client: `TextField`/`PasswordField`/`Panel`/`Badge` instead of `Input`/`Field`/`Select`/`Skeleton`/`EmptyState` (those come when a screen needs them); guards in `features/auth/guards.jsx`; `hooks/useApiData.js`.
- New env settings `AUTH_HASH_SECRET` (required) and `TRUST_PROXY`.
- Login rate limit counts **failed** attempts only, so many colleagues behind one office IP can sign in.

### Database — `server/src/database/`

| File | Purpose |
|---|---|
| `migrations/<ts>-create-employees.js` | `employees` + self-FK, CHECKs, indexes |
| `migrations/<ts>-create-users.js` | `users` (1–1 employee) |
| `migrations/<ts>-create-access-tables.js` | `roles` (with `data_scope`), `user_roles`, `modules`, `resources`, `permissions`, `role_permissions` |
| `migrations/<ts>-create-auth-tables.js` | `auth_sessions`, `password_reset_tokens`, `email_verification_tokens` |
| `migrations/<ts>-create-audit-logs.js` | `audit_logs` |
| `migrations/<ts>-create-system-settings.js` | `system_settings` |
| `seeders/<ts>-roles.js` | ADMIN / MANAGER / EMPLOYEE (idempotent upsert by `code`) |
| `seeders/<ts>-access-catalog.js` | Modules, resources, permissions from [roles-and-access.md](roles-and-access.md) |
| `seeders/<ts>-role-permissions.js` | Default role → permission mapping |
| `seeders/<ts>-system-settings.js` | `daily_reporting.default_required = true` only |
| `models/index.js` | Loads all models, sets associations |
| `models/Employee.js`, `User.js`, `Role.js`, `UserRole.js`, `Module.js`, `Resource.js`, `Permission.js`, `RolePermission.js`, `AuthSession.js`, `PasswordResetToken.js`, `EmailVerificationToken.js`, `AuditLog.js`, `SystemSetting.js` | Sequelize models (JSON getters parse MariaDB strings) |
| `accessCatalog.js` | Single source for the permission catalog, used by seeders and tests |

### Server — shared code

| File | Purpose |
|---|---|
| `src/config/env.js` (change) | New variables above |
| `src/app.js` (change) | `cookie-parser`, auth + CSRF middleware, new routers |
| `src/middleware/authenticate.js` | Session cookie → `req.auth = { user, employee, role, permissions }`; idle/absolute expiry; updates `last_seen_at` |
| `src/middleware/requireAuth.js` | 401 if not signed in |
| `src/middleware/requirePermission.js` | `requirePermission('employees.view')` → 403 if missing |
| `src/middleware/csrf.js` | Double-submit token + `Origin` check on non-GET |
| `src/middleware/rateLimits.js` | Login / activate / forgot / reset limiters |
| `src/middleware/validate.js` | Zod schemas for body/query/params → `400 VALIDATION_ERROR` with field details |
| `src/services/audit.service.js` | `recordAudit({ actor, action, resourceType, resourceId, oldValue, newValue, reason, requestId }, transaction)` |
| `src/services/scope.service.js` | `getEmployeeScope(auth)` → ALL / ids of self + descendants (recursive CTE) / self |
| `src/services/password.service.js` | Argon2id hash/verify, password policy (D-19), common-password list |
| `src/services/token.service.js` | Random tokens + SHA-256 hashing |
| `src/utils/commonPasswords.js` | Blocked password list |
| `src/scripts/create-admin.js` + `npm run admin:create` | First-admin bootstrap (D-13) |

### Server — modules

| File | Purpose |
|---|---|
| `src/modules/auth/auth.routes.js` | `/auth/*` routes from the [API inventory](../api/api-inventory.md) |
| `src/modules/auth/auth.controller.js` | HTTP layer |
| `src/modules/auth/auth.service.js` | Login, logout, activate, change password |
| `src/modules/auth/session.service.js` | Create / validate / revoke sessions |
| `src/modules/auth/auth.validators.js` | Zod schemas |
| `src/modules/profile/profile.routes.js`, `.controller.js`, `.service.js`, `.validators.js` | `/me/profile` |

### Client

| File | Purpose |
|---|---|
| `src/services/apiClient.js` (change) | CSRF header, 401 → sign-in redirect |
| `src/app/router.jsx` (change) | Public + protected routes |
| `src/features/auth/AuthProvider.jsx`, `useAuth.js`, `authApi.js` | Current user, role, permission keys |
| `src/features/auth/RequireAuth.jsx`, `RequirePermission.jsx` | Route guards (UX only; API enforces) |
| `src/features/auth/LoginPage.jsx`, `ActivatePage.jsx` | Sign in; set password from invitation |
| `src/components/layout/AppShell.jsx`, `Sidebar.jsx`, `Topbar.jsx`, `MobileNav.jsx`, `navItems.js` | Layout; nav filtered by permission |
| `src/components/ui/Button.jsx`, `Input.jsx`, `Select.jsx`, `Field.jsx`, `Alert.jsx`, `Badge.jsx`, `Spinner.jsx`, `Skeleton.jsx`, `EmptyState.jsx`, `PageHeader.jsx`, `PasswordInput.jsx` | Shared design-system components |
| `src/features/home/HomePage.jsx` | Role-based home with real data only (D-11) |
| `src/features/system/SystemStatusPage.jsx` | Stage 1 status page moves to `/system/status` (Admin) |
| `src/features/profile/ProfilePage.jsx`, `ChangePasswordPage.jsx`, `SessionsPage.jsx`, `profileApi.js` | My account |
| `vitest.config.js`, `src/test/setup.js` | Client test setup |

### Tests (2A)

| File | Covers |
|---|---|
| `server/tests/setup/testDb.js` | Creates/migrates/seeds `olivepulse_test`; refuses any DB name not ending in `_test`; cleans tables between files |
| `server/tests/auth.login.test.js` | Success, wrong password, unknown email (same message), inactive user (AC-02), rate limit |
| `server/tests/auth.session.test.js` | Idle and absolute expiry, logout, logout-all, revoke one session |
| `server/tests/auth.csrf.test.js` | Missing/wrong token rejected; GET unaffected |
| `server/tests/auth.activate.test.js` | Valid, expired, reused token |
| `server/tests/password.service.test.js` | Policy, hashing |
| `server/tests/createAdmin.test.js` | Bootstrap, refuses second run |
| `client/src/features/auth/LoginPage.test.jsx` | Form validation and error display |

## Checkpoint 2B — Employees ✅ built 15 Oct 2026

Differences from the plan below:
- Server: routes and controller are one file (`employees.routes.js`); added `invitation.service.js` (shared by create and resend); mail templates are one file (`services/mail/templates.js`); no new tables or columns.
- Added routes `GET /employees/summary` (home page, D-11) and `GET /employees/form-options` (next code, allowed roles).
- Client: `ChangeManagerDialog` + `StatusDialog` (with "move direct reports") are in `EmployeeDialogs.jsx`; `MoveReportsDialog` became part of `StatusDialog`; added `EmployeeBadges.jsx`, `buildTree.js`, `reportingPolicy.js`, `home/EmployeeWidgets.jsx`; UI parts `SelectField`, `Dialog`, `Pagination`, `SearchInput`, `EmptyState`, `LinkButton`; hooks `useDocumentTitle`, `useApiData` now keeps `meta`.
- Tests: `EmployeeFormPage.test.jsx` replaced by `employees.test.jsx` (tree builder + reporting requirement field); the status tests live in `employees.hierarchy.test.js`.
- Concurrency fixes found by tests: forgot-password cooldown is checked under a row lock; reporting-tree changes take a database lock (`GET_LOCK`, same on MariaDB and MySQL 8).

| File | Purpose |
|---|---|
| `server/src/modules/employees/employees.routes.js`, `.controller.js`, `.service.js`, `.repository.js`, `.validators.js` | All `/employees/*` routes |
| `server/src/modules/employees/hierarchy.service.js` | Descendants (CTE), loop check, "move direct reports" |
| `server/src/modules/employees/reportingPolicy.js` | Effective requirement (override + company default) |
| `server/src/modules/employees/employeeCode.js` | Next `EMP-####` suggestion (D-18) |
| `server/src/modules/auth/passwordReset.service.js` | Forgot / reset flow (AUTH-002) |
| `server/src/services/mail/mail.service.js` | `sendMail()` with file or SMTP transport (D-12) |
| `server/src/services/mail/templates/invitation.js`, `passwordReset.js` | Plain-text + HTML templates; no private data in subjects |
| `.gitignore` (change) | Add `server/.mail/` |
| `client/src/features/employees/EmployeeListPage.jsx` | Table, search, filters, pagination |
| `client/src/features/employees/EmployeeFormPage.jsx` | Create / edit (shared form) |
| `client/src/features/employees/EmployeeDetailPage.jsx` | Detail, manager chain, reports, account, history |
| `client/src/features/employees/ReportingTreePage.jsx` | Expandable tree |
| `client/src/features/employees/ManagerSelect.jsx`, `ReportingPolicyField.jsx`, `StatusDialog.jsx`, `MoveReportsDialog.jsx` | Form parts |
| `client/src/features/employees/employeesApi.js` | API calls |
| `client/src/features/auth/ForgotPasswordPage.jsx`, `ResetPasswordPage.jsx` | Public reset pages |
| `client/src/components/ui/Table.jsx`, `Pagination.jsx`, `SearchInput.jsx`, `Dialog.jsx` | Shared components |

Tests (2B): `employees.create.test.js` (transaction, unique email/code, invite sent, AC-01), `employees.scope.test.js` (manager sees self + descendants; peer/unrelated IDs → 404; employee sees self only — AC-03), `employees.hierarchy.test.js` (self-manager, loops, D-17 rules), `employees.status.test.js` (deactivate revokes sessions — AC-02), `auth.reset.test.js` (uniform response, hashed single-use expiring token, sessions revoked — AC-13), `EmployeeFormPage.test.jsx`.

## Checkpoint 2C — Access control and audit ✅ built 16 Oct 2026

Differences from the plan below:
- **Password confirmation without a new column:** `POST /auth/reauth` returns a signed 15-minute token bound to the current session (HMAC with `AUTH_HASH_SECRET`); `requireRecentAuth` checks the `X-Reauth-Token` header. The client keeps it in memory only (`reauthStore.js`, `useReauth.jsx`, `ConfirmPasswordDialog.jsx`), so a full page reload asks again.
- **Escalation guards:** Admin-only permissions cannot be granted to other roles (`GRANTABLE` in `accessCatalog.js`); `access.view`, `access.configure`, `users.change_role` cannot be removed from Admin; only Admins give or remove the Admin role or create Admins.
- Routes are `modules/access/access.routes.js` + `access.service.js`, `modules/audit/audit.module.js`, `modules/admin/sessions.module.js`. Added `GET /admin/audit/actions` and `POST /employees/:id/revoke-sessions`.
- Client: `PermissionMatrixPage`, `AuditLogPage`, `SessionsAdminPage`, `EmployeeHistory` (on the employee page), `ChangeRoleDialog`; new shared UI `Checkbox`, `TextButton`, `TableGroupRow`.
- **Fixes found while building 2C:** missing unique constraints (new migration `20261016090000-add-missing-unique-constraints.js` + `schema.test.js`); unique dialog title ids; tables keep hidden labels inside their scroll area on phones.

| File | Purpose |
|---|---|
| `server/src/modules/access/access.routes.js`, `.controller.js`, `.service.js`, `.validators.js` | `/access/*`, role change, last-Admin protection |
| `server/src/middleware/requireRecentAuth.js` | Re-enter password within 15 minutes for role/permission changes (D-15) |
| `server/src/modules/audit/audit.routes.js`, `.controller.js`, `.service.js` | `/admin/audit`, `/employees/:id/audit` |
| `server/src/modules/admin/sessions.routes.js`, `.controller.js` | `/admin/sessions` |
| `client/src/features/access/PermissionMatrixPage.jsx`, `accessApi.js` | Roles × permissions grid |
| `client/src/features/access/ConfirmPasswordDialog.jsx` | Re-auth prompt |
| `client/src/features/audit/AuditLogPage.jsx`, `auditApi.js` | Filterable audit list |
| `client/src/features/admin/SessionsAdminPage.jsx` | All active sessions |

Tests (2C): `access.permissions.test.js` (matrix changes take effect, last-Admin protection, re-auth required), `access.negative.test.js` (every Stage 2 route called by each role without permission → 403/404), `audit.test.js` (every audited action writes old/new values and request ID).

## Documentation updated in Stage 2

- `docs/api/openapi.yaml` — every Stage 2 route with request/response examples
- `docs/database/stage-2-tables.md` — final columns, constraints, rollback notes
- `docs/testing/README.md` — how to create the test database and run tests
- `README.md` — `admin:create`, mail folder, new env variables
- `docs/architecture/requirements-traceability.md` — status updates
