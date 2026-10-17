# Speed test (Stage 5D-3, NFR-01, D-92)

## What it does

Two scripts in `server/perf/`. Both refuse to run unless `DB_NAME` ends in `_test`, so the made-up company **never** goes into `olivepulse_dev` or production.

| Command (inside `server/`) | What it does | Time |
|---|---|---|
| `npm run perf:seed` | **Empties** `olivepulse_test` and fills it with a large company: 501 people (Admin, 25 managers, 475 employees), 40 projects, 20,000 tasks with their status history, a year of daily updates (~111,000) and saved days (~182,000), 50,000 activity entries | ~1½ min |
| `npm run perf:measure` | Starts its own API on port **4300** (test database, test-only secrets), signs in as `perf.admin@example.com` and `perf.manager@example.com`, then measures. Prints a table and saves it as `server/perf/results.md` | ~6 min |

PowerShell, inside `server/`:

```
$env:DB_NAME='olivepulse_test'; npm run perf:seed
$env:DB_NAME='olivepulse_test'; npm run perf:measure
```

Options: `$env:PERF_STRESS='0'` skips the stress run; `$env:PERF_MIX_SECONDS='30'` shortens the realistic run.

The password of the made-up people is in `perf/seed.js`. It only exists in the test database.

After a speed test, the server tests and browser tests empty the test database again before they start, so nothing else needs cleaning up.

**On GitHub:** Actions → **Speed test** → *Run workflow*. It runs the same two commands on a fresh MySQL 8.4 database and keeps `results.md` as a download (*speed-results*). It runs only when started by hand, because it takes about 10 minutes.

## Two measurements

1. **Realistic use (the target).** 50 people use the app at the same time: 40 Managers and 10 Admins. Each opens a page about every 5 seconds, cycling through all lists, reports and the home dashboard, for 60 seconds. **Target: 97.5% of answers under 2 seconds.** That is stricter than the spec's 95% (10.2).
2. **Stress (for information).** 50 requests on **one** page at the same moment, non-stop for 10 seconds, for each page in turn. That is far more than real use: it shows where the limit is.

## Results (2026-10-17, laptop, XAMPP MariaDB 10.4)

### Realistic use — ✅ target met

| As | p50 | p90 | p97.5 | p99 | errors |
|---|---|---|---|---|---|
| Manager ×40 | 331 ms | 918 ms | **1274 ms** | 1419 ms | 0 |
| Admin ×10 | 343 ms | 842 ms | **1070 ms** | 1253 ms | 0 |

### Stress — limits found

- **Fast under stress (p97.5 under 2 s):**
  - Admin and Manager: the employees, projects and activity lists and the team monitor;
  - Manager: the tasks list, the daily register and team capacity.
- **Manager, 2.1–2.5 s:** work summary, task performance and project progress. **Manager home dashboard: 4.4 s.**
- **Admin company-wide reports**, each covering all 500 people or all 20,000 tasks:
  - The register, task performance, project progress and team capacity take **5–10 s**, because 50 requests queue behind each other.
  - The **work summary** and the **home dashboard** did not answer within the test's 10-second limit with 50 at the same time.
  - The full table is in `server/perf/results.md`.

**Why these numbers are pessimistic:** XAMPP's database is set up with a very small cache (16 MB, `innodb_buffer_pool_size`). A production MySQL 8 server normally has hundreds of MB or more, so it reads from memory instead of disk. The GitHub *Speed test* workflow gives a second opinion on a normal MySQL 8.4.

### What was improved while building the test

Each of these was found by the test:

- Admin home dashboard: **10.9 s → 0.8 s** (one request). Counting is now done by the database instead of in the app. The 8 weeks of data are loaded once, not once per week.
- Saved days and reports are read as plain rows, which is about 3× faster for a year of data.
- Task performance only loads the tasks that could matter for the period, not all 20,000.
- These changes did not change any numbers: all 241 server tests pass, including the "dashboard = report" checks.

## Finding P-1 — for the product owner to decide

**What it is.** In normal use, every page answers within 1.3 seconds (97.5%). But if many Admins open the *same* company-wide report at the *same* moment, they wait: 5–10 seconds, and some requests even time out. The report also has to cover the whole company of 500 people.

**How likely.** Low. A company usually has 1–3 Admins, so 50 opening one report at once is very unlikely. Managers only see their own team, which is much smaller and faster.

**Options:**

- **(a) Accept for V1 (recommended).** Revisit in 5E together with finding A-3, once we know how many API processes and how much database memory production has. Two API processes or a bigger database cache would both help directly.
- **(b) Do more now.** For example, keep the company-wide numbers for a few minutes so repeated requests are instant. This adds complexity and the risk of briefly outdated numbers.

**Decision (product owner, 2026-10-17): ✅ (a) accepted for V1.** Revisit in 5E together with A-1 and A-3 (number of API processes, database memory), and re-measure on the production database.
