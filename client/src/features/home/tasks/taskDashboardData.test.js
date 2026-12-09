import { describe, expect, it } from 'vitest';
import { isoWeek, onTimeRate, smoothPath, workloadRows } from './taskDashboardData.js';

const week = (onTime, withDue) => ({ onTime, withDue, created: 0, completed: withDue });

describe('task dashboard helpers (Stage 21B)', () => {
  it('onTimeRate: last 4 weeks against the 4 before', () => {
    const weeks = [week(1, 4), week(1, 4), week(1, 4), week(1, 4), week(3, 4), week(3, 4), week(2, 4), week(2, 4)];
    expect(onTimeRate(weeks)).toEqual({ rate: 63, onTime: 10, withDue: 16, change: 38 });
    expect(onTimeRate([week(0, 0)])).toEqual({ rate: null, onTime: 0, withDue: 0, change: null });
  });

  it('smoothPath: starts at the first point and ends at the last', () => {
    const d = smoothPath([0, 10], 10, 100, 100, 0);
    expect(d.startsWith('M0.0 100.0')).toBe(true);
    expect(d.endsWith('100.0 0.0')).toBe(true);
    expect(smoothPath([], 5)).toBe('');
  });

  it('isoWeek', () => {
    expect(isoWeek('2026-12-07')).toBe(50);
    expect(isoWeek('2026-01-01')).toBe(1);
  });

  it('workloadRows: busiest first, hours, bar width; people without open work left out', () => {
    const rows = [
      { employee: { id: 1, displayName: 'Ana' }, open: 3, estimatedMinutes: 600, unestimated: 1 },
      { employee: { id: 2, displayName: 'Ben' }, open: 1, estimatedMinutes: 1200, unestimated: 0 },
      { employee: { id: 3, displayName: 'Cy' }, open: 0, estimatedMinutes: 0, unestimated: 0 },
    ];
    expect(workloadRows(rows)).toEqual([
      { id: 2, name: 'Ben', hours: 20, open: 1, unestimated: 0, width: 1 },
      { id: 1, name: 'Ana', hours: 10, open: 3, unestimated: 1, width: 0.5 },
    ]);
  });
});
