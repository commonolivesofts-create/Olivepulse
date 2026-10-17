# The background worker

> See also: [Admin accounts and two-step sign-in](admin-accounts.md).

## What it is, and why it runs separately

The **API** (`npm run dev`) only works when someone asks it something: a page loads, a button is pressed. Reminders, though, must happen **at a certain time even if nobody has OlivePulse open** — for example "your daily update is missing" at 18:30. Something has to keep watching the clock. That is the **worker**: a second, small program (`server/src/worker.js`) that uses the same code and database as the API but no web server.

It is kept separate on purpose:

- **The API stays fast.** Slow work (checking every employee's days, later sending emails) never makes a page wait.
- **Nothing is lost.** When something happens — a task is assigned, completed, commented on — the API writes a small "event" into the `notification_outbox` table **in the same database transaction** as the change. If the worker is stopped, the events simply wait; when it starts again it sends them (risk R-10).
- **No duplicates.** Every notification has a unique key (for example "task 12, assignment 31, user 5"), so even two workers, a restart in the middle of a run or `worker:once` twice can never notify anyone twice (AC-07, AC-09).
- **Production.** On the server it runs as its own service next to the API (Stage 5 deployment guide), and can be restarted without touching the website.

What it does, every 30 seconds (`WORKER_INTERVAL_SECONDS` in `server/.env`):

1. sends the waiting events as in-app notifications (task assigned, completed, reopened, commented);
2. once per **5-minute slot**, checks reminders: tasks due soon, overdue tasks, missing daily updates and — if switched on — the escalation to the manager. Each slot is recorded in `job_executions`;
3. once per 5-minute slot, **saves finished days**: for every employee, each day whose deadline (plus grace) has passed is saved with that day's rules and result in `daily_compliance_days` (Stage 4E, risk R-21). The first run saves all days since the calendar start. Saved days no longer change when the calendar, the policy or someone's requirement changes — see Administration → **Finished days**;
4. once a day, **housekeeping** (retention, D-92):
   - job records and sent events older than 30 days;
   - sign-in sessions 30 days after they ended (signed out or expired);
   - activation and password-reset links 30 days after they were used or expired;
   - notifications that were **read** more than 12 months ago (unread ones are kept);
   - the **audit log is never deleted**.

   A pretended time (`--now`) in the future never deletes anything early: housekeeping always uses the real time if it is earlier.

## Email (Stage 4D)

The worker also sends the **emails**. Where they go (decision D-64):

- **Development (default):** `MAIL_TRANSPORT=file` in `server/.env` — every email is saved as an `.eml` file in `server/.mail/` (double-click to open it in Outlook or Mail). Nothing leaves your computer.
- **Real sending:** Administration → **Email** → fill in your SMTP server, tick *Send real emails with this server* and save (it asks for your password). From then on, emails really go out. Untick it to go back to the `server/.mail` folder.
- Saving an SMTP password needs `EMAIL_SECRET_KEY` in `server/.env` (see `.env.example`). Keep the same value: if it changes, type the SMTP password again.

Failed emails are retried after 1, 5, 30 and 120 minutes; Administration → Email → **Email log** shows every try, and System status shows whether email is working.

## Starting it (a third terminal)

Keep the API (terminal 1: `cd server`, `npm run dev`) and the web app (terminal 2: `cd client`, `npm run dev`) running, and open **terminal 3**:

```
cd server
npm run worker
```

You should see `OlivePulse worker started (database "olivepulse_dev", every 30 s)`. Leave it open; stop it with Ctrl+C. While you are changing worker code, `npm run worker:dev` restarts it automatically.

**Is it running?** Administration → **System status** → "Background worker" shows **Running** when it has done a round in the last 15 minutes, with the time of the last run.

## Testing reminders without waiting for the real time

The worker treats reminders exactly like the real thing, so you only need to make "the moment" happen:

**Option A — move the deadline (simplest, what a real Admin would do).**
1. Administration → **Settings** → set *Daily deadline* to a time a few minutes **ago** (for example 10:00 if it is now 10:07) and *Grace period* to 0.
2. Make sure someone has **not** written today's daily update (and is required to report).
3. In terminal 3 run `npm run worker:once` — it does one full round **right now** and stops. (Or wait up to 5 minutes for the running worker.)
4. Sign in as that person: the bell shows the reminder.

**Option B — pretend it is a different time** (development only; refused when `NODE_ENV=production`):

```
npm run worker:once -- --now 2026-10-16T19:30
```

The time is read as this computer's local time (add `Z` at the end for UTC). Useful for "due soon", "overdue" (try tomorrow's date) and the escalation (try a time after deadline + escalation minutes). Only the reminder checks pretend; notifications are still stamped with the real time.

**Tasks:** give a task a due time within the next 24 hours → "Due soon"; a due time in the past → "Overdue" (once per day). Assigning, completing, reopening and commenting create their events at once; the worker sends them on its next round (within 30 seconds, or immediately with `worker:once`).

**The escalation** is off by default (D-5): Administration → **Reminders** → "Missing daily update — tell the manager" → tick *Send this notification* and set the minutes (for example 10). Its manager is told once, that long after the deadline.

## Testing the saved days (Stage 4E)

1. Make sure someone is required to report and has not written their updates for the last few days (the calendar's *Reports are expected from* date must be some days ago).
2. Save the days as if it were three days ago: `npm run worker:once -- --now 2026-10-13T12:00` (use a date three days before today). Days up to four days ago are now saved — Administration → **Finished days** shows "Saved days … to …".
3. Exempt that person (Employees → the person → Daily report requirement → Exempt).
4. Open Daily updates → Team → the person: the saved days still say **Missing**; the newer days that are not saved yet say **Optional**.
5. To correct it on purpose: Finished days → choose the dates → *Show what would change* → write a reason → *Recalculate* → your password.

The worker never saves a day that has not really finished, even with `--now` in the future.

**Tests:** `npm test` checks all of this without a worker or a clock: the tests call the same functions with a chosen time, against `olivepulse_test`.
