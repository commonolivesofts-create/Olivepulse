import { formatDate } from '../../utils/format.js';

/**
 * Stage 21D pure helpers: turn the month payloads into roster cells and coverage (tested in rosterData.test.js).
 * Cell = { date, kind, text, label, to?, flag? } — see components/ui/rosterKinds.js for the kinds.
 */

const pctTone = (pct) => (pct < 75 ? 'danger' : pct < 90 ? 'warning' : 'ok');

/* ---------------- Attendance month (/attendance/team-month) ---------------- */

const STATUS_CELL = {
  PRESENT: { kind: 'present', text: 'P', name: 'Present' },
  HALF_DAY: { kind: 'half', text: '½', name: 'Half day' },
  ABSENT: { kind: 'absent', text: 'Absent', name: 'Absent' },
  LEAVE: { kind: 'leave', text: 'Leave', name: 'On leave' },
  MISSING_PUNCH: { kind: 'missing', text: 'Miss', name: 'Missing punch' },
  PENDING: { kind: 'review', text: '?', name: 'Pending' },
  HOLIDAY: { kind: 'holiday', text: 'Hol', name: 'Holiday' },
  WEEK_OFF: { kind: 'off', text: '·', name: 'Weekly off' },
};

/** One attendance day as a roster cell. `link(date)` gives the day page. */
export function attendanceCell(day, today, link) {
  const when = formatDate(day.date);
  if (day.dayType === 'NOT_ASSIGNED')
    return { date: day.date, kind: 'outside', text: '', label: `${when}: not in this entity` };
  if (day.date > today || (!day.statusCode && day.dayType === 'WORKDAY' && day.date === today)) {
    if (day.dayType === 'WEEK_OFF') return { date: day.date, kind: 'off', text: '·', label: `${when}: weekly off` };
    if (day.dayType === 'HOLIDAY') return { date: day.date, kind: 'holiday', text: 'Hol', label: `${when}: holiday` };
    return { date: day.date, kind: 'scheduled', text: '', label: `${when}: scheduled` };
  }
  if (!day.statusCode) {
    if (day.dayType === 'WEEK_OFF') return { date: day.date, kind: 'off', text: '·', label: `${when}: weekly off` };
    if (day.dayType === 'HOLIDAY') return { date: day.date, kind: 'holiday', text: 'Hol', label: `${when}: holiday` };
    return { date: day.date, kind: 'none', text: '·', label: `${when}: not calculated`, to: link(day.date) };
  }
  const base = STATUS_CELL[day.statusCode] ?? { kind: 'review', text: '?', name: day.statusCode };
  const lateDay = day.late && (day.statusCode === 'PRESENT' || day.statusCode === 'HALF_DAY');
  const text = day.statusCode === 'PRESENT' && day.inTime ? day.inTime : base.text;
  const parts = [
    base.name,
    day.inTime && `in at ${day.inTime}`,
    lateDay && 'late',
    day.needsReview && 'needs checking',
  ];
  return {
    date: day.date,
    kind: lateDay ? 'late' : base.kind,
    text: lateDay && day.inTime ? day.inTime : text,
    label: `${when}: ${parts.filter(Boolean).join(', ')}`,
    to: link(day.date),
    flag: Boolean(day.needsReview),
  };
}

/** Per date up to today: people present (incl. half day) ÷ people with a recorded working day. */
export function attendanceCoverage(rows, dates, today) {
  return dates.map((date) => {
    if (date > today) return { date, text: '', tone: 'muted' };
    const days = rows.map((r) => r.days.find((d) => d.date === date)).filter(Boolean);
    const worked = days.filter(
      (d) => d.statusCode && !['WEEK_OFF', 'HOLIDAY'].includes(d.statusCode) && d.dayType !== 'NOT_ASSIGNED',
    );
    if (worked.length === 0) return { date, text: '—', tone: 'muted' };
    const present = worked.filter((d) => d.statusCode === 'PRESENT' || d.statusCode === 'HALF_DAY').length;
    const pct = Math.round((present / worked.length) * 100);
    return { date, text: `${pct}%`, tone: pctTone(pct) };
  });
}

/* ---------------- Leave calendar (/leave/calendar) ---------------- */

const PART = { FULL: 'full day', FIRST_HALF: 'first half', SECOND_HALF: 'second half' };

/** One leave-calendar day as a roster cell (approved = filled, waiting = outlined). */
export function leaveCell(day) {
  const when = formatDate(day.date);
  const first = day.leave[0];
  if (!first) return { date: day.date, kind: 'none', text: '', label: `${when}: no leave` };
  const approved = day.leave.some((l) => l.status === 'APPROVED');
  const label = day.leave
    .map((l) => `${l.name} (${PART[l.part] ?? l.part}, ${l.status === 'APPROVED' ? 'approved' : 'waiting'})`)
    .join('; ');
  return {
    date: day.date,
    kind: approved ? 'leave' : 'leavePending',
    text: `${first.code}${first.part !== 'FULL' ? '½' : ''}`,
    label: `${when}: ${label}`,
    to: `/hrms/leave/requests/${first.requestId}`,
  };
}

/** Share of people not on approved leave, per date. */
export function leaveCoverage(rows, dates) {
  return dates.map((date) => {
    if (!rows.length) return { date, text: '—', tone: 'muted' };
    const away = rows.filter((r) =>
      r.days.find((d) => d.date === date)?.leave.some((l) => l.status === 'APPROVED'),
    ).length;
    const pct = Math.round(((rows.length - away) / rows.length) * 100);
    return { date, text: `${pct}%`, tone: away === 0 ? 'muted' : pctTone(pct) };
  });
}

/* ---------------- Team schedule (/hrms/schedule/team) ---------------- */

/** One schedule day as a roster cell: the shift code, off, holiday or no shift. */
export function scheduleCell(day) {
  const when = formatDate(day.date);
  if (day.dayType === 'NOT_ASSIGNED')
    return { date: day.date, kind: 'outside', text: '', label: `${when}: not in this entity` };
  if (day.dayType === 'WEEK_OFF') return { date: day.date, kind: 'off', text: '·', label: `${when}: weekly off` };
  if (day.dayType === 'HOLIDAY') return { date: day.date, kind: 'holiday', text: 'Hol', label: `${when}: holiday` };
  if (day.dayType !== 'WORKDAY' || !day.shiftCode)
    return { date: day.date, kind: 'none', text: '—', label: `${when}: no shift` };
  const temporary = day.source === 'TEMPORARY';
  return {
    date: day.date,
    kind: temporary ? 'temporary' : 'scheduled',
    text: day.shiftCode,
    label: `${when}: shift ${day.shiftCode}${temporary ? ' (temporary)' : ''}`,
  };
}

/** People rostered (with a shift) per date. */
export function scheduleCoverage(rows, dates) {
  return dates.map((date) => {
    const n = rows.filter((r) => {
      const d = r.days.find((x) => x.date === date);
      return d?.dayType === 'WORKDAY' && d.shiftCode;
    }).length;
    return { date, text: String(n), tone: n === 0 ? 'muted' : 'ok' };
  });
}

/**
 * The shift cards: per shift, the people rostered on it during the week of `today` (Monday–Sunday, only dates in
 * the loaded month). Shifts nobody works this week still show with 0.
 */
export function shiftCards(shifts, rows, today) {
  const d = new Date(`${today}T12:00:00Z`);
  const wd = d.getUTCDay() || 7;
  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - wd + 1);
  const week = Array.from({ length: 7 }, (_, i) => {
    const x = new Date(monday);
    x.setUTCDate(monday.getUTCDate() + i);
    return x.toISOString().slice(0, 10);
  });
  return shifts
    .filter((s) => s.status === 'ACTIVE')
    .map((s) => {
      const people = new Set(
        rows
          .filter((r) => r.days.some((x) => week.includes(x.date) && x.dayType === 'WORKDAY' && x.shiftCode === s.code))
          .map((r) => r.employee.id),
      );
      const hour = Number(s.startTime.slice(0, 2));
      const icon = hour < 7 ? 'wb_twilight' : hour < 15 ? 'wb_sunny' : 'bedtime';
      return { id: s.id, name: s.name, time: `${s.startTime} – ${s.endTime}`, count: people.size, icon };
    });
}
