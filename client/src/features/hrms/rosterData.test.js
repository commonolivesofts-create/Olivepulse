import { describe, expect, it } from 'vitest';
import {
  attendanceCell,
  attendanceCoverage,
  leaveCell,
  leaveCoverage,
  scheduleCell,
  scheduleCoverage,
  shiftCards,
} from './rosterData.js';

const link = (date) => `/day/${date}`;
const TODAY = '2026-12-07';

describe('roster helpers (Stage 21D)', () => {
  it('attendanceCell: present with time, late, absent, future scheduled, off, not calculated', () => {
    const day = (extra) => ({ date: '2026-12-02', dayType: 'WORKDAY', needsReview: false, ...extra });
    expect(attendanceCell(day({ statusCode: 'PRESENT', inTime: '08:52' }), TODAY, link)).toMatchObject({
      kind: 'present',
      text: '08:52',
      to: '/day/2026-12-02',
    });
    expect(attendanceCell(day({ statusCode: 'PRESENT', inTime: '09:31', late: true }), TODAY, link)).toMatchObject({
      kind: 'late',
      text: '09:31',
    });
    expect(attendanceCell(day({ statusCode: 'ABSENT' }), TODAY, link).kind).toBe('absent');
    expect(attendanceCell(day({ statusCode: 'PENDING', needsReview: true }), TODAY, link)).toMatchObject({
      kind: 'review',
      flag: true,
    });
    expect(attendanceCell(day({ date: '2026-12-09' }), TODAY, link).kind).toBe('scheduled');
    expect(attendanceCell(day({ dayType: 'WEEK_OFF' }), TODAY, link).kind).toBe('off');
    expect(attendanceCell(day({}), TODAY, link)).toMatchObject({ kind: 'none', text: '·' });
    expect(attendanceCell({ date: '2026-12-02', dayType: 'NOT_ASSIGNED' }, TODAY, link).kind).toBe('outside');
  });

  it('attendanceCoverage: present ÷ recorded working days, nothing for future dates', () => {
    const rows = [
      { days: [{ date: '2026-12-01', dayType: 'WORKDAY', statusCode: 'PRESENT' }] },
      { days: [{ date: '2026-12-01', dayType: 'WORKDAY', statusCode: 'ABSENT' }] },
      { days: [{ date: '2026-12-01', dayType: 'WEEK_OFF', statusCode: 'WEEK_OFF' }] },
    ];
    expect(attendanceCoverage(rows, ['2026-12-01', '2026-12-08'], TODAY)).toEqual([
      { date: '2026-12-01', text: '50%', tone: 'danger' },
      { date: '2026-12-08', text: '', tone: 'muted' },
    ]);
  });

  it('leaveCell and leaveCoverage', () => {
    const approved = { requestId: 4, code: 'CL', name: 'Casual', part: 'FIRST_HALF', status: 'APPROVED' };
    const waiting = { ...approved, part: 'FULL', status: 'PENDING' };
    expect(leaveCell({ date: '2026-12-02', leave: [approved] })).toMatchObject({
      kind: 'leave',
      text: 'CL½',
      to: '/hrms/leave/requests/4',
    });
    expect(leaveCell({ date: '2026-12-02', leave: [waiting] }).kind).toBe('leavePending');
    expect(leaveCell({ date: '2026-12-02', leave: [] }).kind).toBe('none');
    const rows = [
      { days: [{ date: '2026-12-02', leave: [approved] }] },
      { days: [{ date: '2026-12-02', leave: [waiting] }] },
      { days: [{ date: '2026-12-02', leave: [] }] },
      { days: [{ date: '2026-12-02', leave: [] }] },
    ];
    expect(leaveCoverage(rows, ['2026-12-02'])).toEqual([{ date: '2026-12-02', text: '75%', tone: 'warning' }]);
  });

  it('scheduleCell, scheduleCoverage and shiftCards', () => {
    const day = (extra) => ({
      date: '2026-12-08',
      dayType: 'WORKDAY',
      shiftCode: 'MOR',
      source: 'ASSIGNMENT',
      ...extra,
    });
    expect(scheduleCell(day({}))).toMatchObject({ kind: 'scheduled', text: 'MOR' });
    expect(scheduleCell(day({ source: 'TEMPORARY' })).kind).toBe('temporary');
    expect(scheduleCell(day({ shiftCode: null })).text).toBe('—');
    const rows = [
      { employee: { id: 1 }, days: [day({}), day({ date: '2026-12-15' })] },
      { employee: { id: 2 }, days: [day({ shiftCode: 'NGT' }), day({ date: '2026-12-15', dayType: 'WEEK_OFF' })] },
    ];
    expect(scheduleCoverage(rows, ['2026-12-08', '2026-12-15']).map((c) => c.text)).toEqual(['2', '1']);
    const shifts = [
      { id: 1, code: 'MOR', name: 'Morning', startTime: '09:00', endTime: '18:00', status: 'ACTIVE' },
      { id: 2, code: 'NGT', name: 'Night', startTime: '22:00', endTime: '07:00', status: 'ACTIVE' },
      { id: 3, code: 'OLD', name: 'Old', startTime: '06:00', endTime: '14:00', status: 'INACTIVE' },
    ];
    expect(shiftCards(shifts, rows, TODAY)).toEqual([
      { id: 1, name: 'Morning', time: '09:00 – 18:00', count: 1, icon: 'wb_sunny' },
      { id: 2, name: 'Night', time: '22:00 – 07:00', count: 1, icon: 'bedtime' },
    ]);
  });
});
