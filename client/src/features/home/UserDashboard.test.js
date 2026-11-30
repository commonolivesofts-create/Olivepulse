import { describe, expect, it } from 'vitest';
import { onTimeStreak, quickMove } from './userPanel.js';

const day = (date, statusCode, late = 0) => ({
  date,
  dayType: 'WORKING',
  day: { statusCode, lateApplicableMinutes: late },
});

describe('onTimeStreak', () => {
  it('counts attended days in a row without lateness, newest first; leave neither breaks nor counts', () => {
    const month = {
      today: '2026-11-06',
      rows: [
        day('2026-11-02', 'PRESENT', 5),
        day('2026-11-03', 'PRESENT'),
        day('2026-11-04', 'LEAVE'),
        day('2026-11-05', 'HALF_DAY'),
        { date: '2026-11-06', dayType: 'WORKING', day: null }, // today, not calculated yet
      ],
    };
    expect(onTimeStreak(month)).toBe(2);
  });

  it('stops at an absent day', () => {
    expect(
      onTimeStreak({ today: '2026-11-03', rows: [day('2026-11-02', 'ABSENT'), day('2026-11-03', 'PRESENT')] }),
    ).toBe(1);
  });
});

describe('quickMove', () => {
  it('offers Start for to do and blocked, Complete for in progress, nothing otherwise', () => {
    expect(quickMove({ status: 'TODO' })).toMatchObject({ to: 'IN_PROGRESS', label: 'Start' });
    expect(quickMove({ status: 'BLOCKED' })).toMatchObject({ to: 'IN_PROGRESS' });
    expect(quickMove({ status: 'IN_PROGRESS' })).toMatchObject({ to: 'COMPLETED', label: 'Complete' });
    expect(quickMove({ status: 'IN_REVIEW' })).toBeNull();
  });
});
