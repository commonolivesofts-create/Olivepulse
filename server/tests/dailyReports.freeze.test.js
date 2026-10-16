import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, DailyComplianceDay, Employee } from '../src/database/models/index.js';
import { freezeFinishedDays } from '../src/modules/dailyReports/freeze.service.js';
import { tick } from '../src/worker.js';
import { addDays, localDate, weekdayIso } from '../src/utils/workTime.js';
import { PASSWORD, buildApp, createCompany, resetData, send, signIn } from './helpers.js';

/**
 * Stage 4E — saved finished days (risk R-21, D-70 … D-74). "Time travel": days are saved, then the rules are
 * changed, and the past must not move — except through the day's own report and excuse, or an Admin's
 * recalculation.
 */
const app = buildApp();
let c;
let admin;
const today = () => localDate(new Date(), 'UTC');
const day = (n) => addDays(today(), n); // day(-1) = yesterday
const START = () => day(-10);
const eid = (person) => Number(person.employee.id);
const entry = { workType: 'MEETING', description: 'Planning', minutesSpent: 30 };
const PEOPLE = 7;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  await Employee.update({ hiredOn: day(-30) }, { where: {} });
  admin = await signIn(app, { user: c.admin.user });
  await send(admin, 'put', '/api/v1/admin/work-calendar').send({
    timezone: 'UTC',
    workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
    activeFrom: START(),
  });
});

const savedRow = (person, date) => DailyComplianceDay.findOne({ where: { employeeId: eid(person), workDate: date } });
const personDays = async (person, from = START(), to = today()) =>
  (await admin.agent.get(`/api/v1/daily-reports/people/${eid(person)}/days?from=${from}&to=${to}`)).body.data;
const stateOn = (days, date) => days.days.find((d) => d.date === date)?.state;
async function reauthToken(session) {
  return (await send(session, 'post', '/api/v1/auth/reauth').send({ password: PASSWORD })).body.data.reauthToken;
}

describe('saving finished days (D-70, D-71)', () => {
  it('saves only finished days, from the calendar start, once — never beyond the real time', async () => {
    // Pretend it is noon five days ago: only the days up to six days ago are finished then.
    const past = await freezeFinishedDays({ now: new Date(`${day(-5)}T12:00:00Z`) });
    expect(past).toMatchObject({ saved: PEOPLE * 5, through: day(-6), more: false });
    expect(await DailyComplianceDay.count({ where: { workDate: day(-5) } })).toBe(0);

    // A pretended future time does not save today or later: they have not really finished.
    const future = await freezeFinishedDays({ now: new Date(`${day(5)}T12:00:00Z`) });
    expect(future).toMatchObject({ saved: PEOPLE * 5, through: day(-1) });
    expect(await DailyComplianceDay.count()).toBe(PEOPLE * 10);
    expect(await DailyComplianceDay.count({ where: { workDate: today() } })).toBe(0);

    // Running again changes nothing (two workers, or a restart).
    expect((await freezeFinishedDays()).saved).toBe(0);
    expect(await DailyComplianceDay.count()).toBe(PEOPLE * 10);

    // Days saved long after their deadline are marked as a backfill; recent ones as AUTO.
    expect((await savedRow(c.report, START())).source).toBe('BACKFILL');
    expect((await savedRow(c.report, day(-1))).source).toBe('AUTO');
    expect(await savedRow(c.report, day(-1))).toMatchObject({
      state: 'MISSING',
      expected: true,
      dayKind: 'WORKING',
      wasRequired: true,
      wasActive: true,
      hadStarted: true,
    });
  });

  it('continues in the next round when a round has saved its maximum', async () => {
    const first = await freezeFinishedDays({ maxRows: 15 });
    expect(first).toMatchObject({ saved: 15, more: true });
    const rest = await freezeFinishedDays();
    expect(rest).toMatchObject({ saved: PEOPLE * 10 - 15, more: false });
  });

  it('is part of the worker round', async () => {
    const result = await tick({ manual: true });
    expect(result.frozen.detail).toMatchObject({ saved: PEOPLE * 10, through: day(-1) });
  });

  it('saves nothing before the calendar is set up', async () => {
    await resetData();
    expect(await freezeFinishedDays()).toMatchObject({ saved: 0, through: null });
  });
});

describe('time travel: later rule changes do not re-judge saved days (D-70, D-74)', () => {
  it('keeps past days when someone is exempted, deactivated, a holiday is added or working days change', async () => {
    await freezeFinishedDays();
    const before = await personDays(c.report);
    expect(stateOn(before, day(-1))).toBe('MISSING');
    expect(before.days.find((d) => d.date === day(-1)).saved).toBe(true);
    expect(before.days.find((d) => d.date === today()).saved).toBe(false);

    // Change every rule that used to rewrite the past.
    await send(admin, 'patch', `/api/v1/employees/${eid(c.report)}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    await send(admin, 'patch', `/api/v1/employees/${eid(c.indirect)}/status`).send({ status: 'INACTIVE' });
    await send(admin, 'post', '/api/v1/admin/work-calendar/holidays').send({ date: day(-2), name: 'Late holiday' });
    await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({ defaultRequired: false });
    // Today's weekday (and so also the same weekday last week) is no longer a working day.
    const saved = await send(admin, 'put', '/api/v1/admin/work-calendar').send({
      timezone: 'UTC',
      workingWeekdays: [1, 2, 3, 4, 5, 6, 7].filter((w) => w !== weekdayIso(today())),
      activeFrom: START(),
    });
    expect(saved.status).toBe(200);

    // The finished days look exactly as before, for the exempted and the deactivated person.
    const after = await personDays(c.report);
    for (const d of after.days.filter((x) => x.date < today())) expect(d.state).toBe(stateOn(before, d.date));
    expect(after.summary.missing).toBe(before.summary.missing);
    expect(after.days.find((d) => d.date === day(-2)).holidayName).toBeNull(); // saved as a working day
    const indirect = await personDays(c.indirect);
    expect(stateOn(indirect, day(-1))).toBe('MISSING');

    // Today is not finished, so it follows the new rules.
    expect(stateOn(after, today())).toBe('NON_WORKING');

    // My history shows the same.
    const reportSession = await signIn(app, { user: c.report.user });
    const mine = (await reportSession.agent.get(`/api/v1/daily-reports/days?from=${START()}`)).body.data;
    expect(stateOn(mine, day(-1))).toBe('MISSING');
    expect(mine.summary.missing).toBe(before.summary.missing);

    // The saved rows themselves did not change.
    expect(await savedRow(c.report, day(-2))).toMatchObject({
      state: 'MISSING',
      dayKind: 'WORKING',
      wasRequired: true,
    });
  });

  it('keeps the team monitor numbers for past days', async () => {
    await freezeFinishedDays();
    const manager = await signIn(app, { user: c.manager.user });
    const period = async () =>
      (await manager.agent.get(`/api/v1/daily-reports/team/period?from=${day(-7)}&to=${day(-1)}`)).body.data.summary;
    const before = await period();
    await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({ defaultRequired: false });
    expect(await period()).toEqual(before);
  });
});

describe("a saved day's own records still count (D-70)", () => {
  it('turns Missing into Late when the report is written later', async () => {
    await freezeFinishedDays();
    const session = await signIn(app, { user: c.report.user });
    const res = await send(session, 'post', `/api/v1/daily-reports/days/${day(-1)}/submit`).send({ entries: [entry] });
    expect(res.status).toBe(200);
    const row = await savedRow(c.report, day(-1));
    expect(row).toMatchObject({ state: 'SUBMITTED_LATE', expected: true, source: 'LATE_REPORT' });
    expect(Number(row.dailyReportId)).toBe(res.body.data.report.id);
    expect(stateOn(await personDays(c.report), day(-1))).toBe('SUBMITTED_LATE');
  });

  it('excuses a saved day, and makes it missing again when the excuse is removed', async () => {
    await freezeFinishedDays();
    const added = await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
      employeeId: eid(c.report),
      from: day(-3),
      to: day(-2),
      reasonCode: 'SICK',
    });
    expect(added.status).toBe(201);
    expect(await savedRow(c.report, day(-3))).toMatchObject({ state: 'EXCUSED', expected: false, source: 'EXCUSE' });
    expect(stateOn(await personDays(c.report), day(-2))).toBe('EXCUSED');

    const list = (await admin.agent.get(`/api/v1/daily-reports/exceptions?employeeId=${eid(c.report)}`)).body.data;
    const excuse = list.find((row) => row.workDate === day(-3));
    expect((await send(admin, 'delete', `/api/v1/daily-reports/exceptions/${excuse.id}`)).status).toBe(200);
    expect(await savedRow(c.report, day(-3))).toMatchObject({ state: 'MISSING', expected: true });
  });

  it('the saved result always matches what the screens show', async () => {
    await freezeFinishedDays();
    const session = await signIn(app, { user: c.report.user });
    await send(session, 'post', `/api/v1/daily-reports/days/${day(-4)}/submit`).send({ entries: [entry] });
    await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
      employeeId: eid(c.report),
      from: day(-6),
      to: day(-6),
      reasonCode: 'LEAVE',
    });
    const days = await personDays(c.report);
    const rows = await DailyComplianceDay.findAll({ where: { employeeId: eid(c.report) } });
    expect(rows).toHaveLength(10);
    for (const row of rows) expect(row.state).toBe(stateOn(days, row.workDate));
  });
});

describe('recalculating saved days (D-73)', () => {
  const range = () => `from=${START()}&to=${day(-1)}`;

  it('is Admin only, needs a reason and a password confirmation, and matches its preview', async () => {
    await freezeFinishedDays();
    // Mistake to correct: c.report should have been exempt, and day(-2) was a holiday.
    await send(admin, 'patch', `/api/v1/employees/${eid(c.report)}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    await send(admin, 'post', '/api/v1/admin/work-calendar/holidays').send({
      date: day(-2),
      name: 'Forgotten holiday',
    });

    const manager = await signIn(app, { user: c.manager.user });
    expect((await manager.agent.get(`/api/v1/admin/compliance-days/recalculate/preview?${range()}`)).status).toBe(403);
    expect(
      (await send(manager, 'post', '/api/v1/admin/compliance-days/recalculate').send({ from: START(), to: day(-1) }))
        .status,
    ).toBe(403);

    // The preview: c.report's 10 days become optional; everyone else's day(-2) becomes a day off.
    const preview = (await admin.agent.get(`/api/v1/admin/compliance-days/recalculate/preview?${range()}`)).body.data;
    expect(preview).toMatchObject({ savedDays: PEOPLE * 10, changedDays: 10 + (PEOPLE - 1), people: PEOPLE });
    expect(preview.transitions).toEqual(
      expect.arrayContaining([
        { from: 'MISSING', to: 'NOT_REQUIRED', count: 9 },
        { from: 'MISSING', to: 'NON_WORKING', count: PEOPLE },
      ]),
    );
    expect(preview.examples.length).toBeGreaterThan(0);
    expect(await DailyComplianceDay.count({ where: { source: 'RECALCULATED' } })).toBe(0); // preview saves nothing

    const body = { from: START(), to: day(-1), reason: 'Forgot the holiday; Ali was exempt from the start' };
    const noPassword = await send(admin, 'post', '/api/v1/admin/compliance-days/recalculate').send(body);
    expect(noPassword.body.error.code).toBe('REAUTH_REQUIRED');
    const token = await reauthToken(admin);
    const noReason = await send(admin, 'post', '/api/v1/admin/compliance-days/recalculate')
      .set('X-Reauth-Token', token)
      .send({ from: START(), to: day(-1) });
    expect(noReason.body.error.details[0].field).toBe('reason');

    const done = await send(admin, 'post', '/api/v1/admin/compliance-days/recalculate')
      .set('X-Reauth-Token', token)
      .send(body);
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ changedDays: preview.changedDays, people: preview.people });
    expect(done.body.message).toBe(`Recalculated: ${preview.changedDays} days changed for ${PEOPLE} people.`);

    expect(await savedRow(c.report, day(-1))).toMatchObject({
      state: 'NOT_REQUIRED',
      wasRequired: false,
      source: 'RECALCULATED',
    });
    expect(await savedRow(c.manager, day(-2))).toMatchObject({ state: 'NON_WORKING', dayKind: 'HOLIDAY' });
    expect(await savedRow(c.manager, day(-1))).toMatchObject({ state: 'MISSING', source: 'AUTO' }); // unchanged
    expect(stateOn(await personDays(c.report), day(-1))).toBe('NOT_REQUIRED');

    const audit = await AuditLog.findOne({ where: { action: 'COMPLIANCE_RECALCULATED' } });
    expect(audit).toMatchObject({ resourceType: 'setting', resourceId: 'compliance_days', reason: body.reason });
    expect(audit.newValueJson).toMatchObject({ from: START(), to: day(-1), changedDays: preview.changedDays });

    // A second run finds nothing left to change.
    const again = (await admin.agent.get(`/api/v1/admin/compliance-days/recalculate/preview?${range()}`)).body.data;
    expect(again).toMatchObject({ changedDays: 0, rulesOnly: 0 });
  });

  it('only accepts finished days and at most 366 days', async () => {
    const preview = (query) => admin.agent.get(`/api/v1/admin/compliance-days/recalculate/preview?${query}`);
    expect((await preview(`from=${day(-1)}&to=${today()}`)).body.error.details[0].field).toBe('to');
    expect((await preview(`from=${day(-1)}&to=${day(-2)}`)).body.error.details[0].field).toBe('to');
    expect((await preview(`from=${day(-400)}&to=${day(-1)}`)).body.error.details[0].field).toBe('from');
  });

  it('shows the status for the Admin page', async () => {
    await tick({ manual: true });
    const status = (await admin.agent.get('/api/v1/admin/compliance-days')).body.data;
    expect(status).toMatchObject({
      setup: true,
      calendarStart: START(),
      savedFrom: START(),
      savedThrough: day(-1),
      rows: PEOPLE * 10,
      lastRun: { status: 'SUCCEEDED' },
    });
    expect(status.bySource.BACKFILL + status.bySource.AUTO).toBe(PEOPLE * 10);
  });
});
