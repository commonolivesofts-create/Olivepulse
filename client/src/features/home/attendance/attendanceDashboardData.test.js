import { describe, expect, it } from 'vitest';
import { densityCells, densityStep, flowBars, weekdayOf } from './attendanceDashboardData.js';

describe('attendance dashboard helpers (Stage 21A)', () => {
  it('weekdayOf: Monday is 1, Sunday is 7', () => {
    expect(weekdayOf('2026-12-07')).toBe(1);
    expect(weekdayOf('2026-12-13')).toBe(7);
  });

  it('densityCells: weeks × 7 days ending with this week, Monday first; rates, off days and future days', () => {
    const byDate = [
      { date: '2026-12-07', working: 4, present: [1, 2, 3] },
      { date: '2026-12-06', working: 0, present: [] },
      { date: '2026-12-01', working: 2, present: [1, 2] },
    ];
    const cells = densityCells(byDate, '2026-12-07', 2);
    expect(cells).toHaveLength(2);
    expect(cells[0][0].date).toBe('2026-11-30');
    expect(cells[1][0]).toEqual({ date: '2026-12-07', rate: 0.75, future: false });
    expect(cells[0][1].rate).toBe(1); // 1 Dec
    expect(cells[0][6].rate).toBeNull(); // Sunday, nobody working
    expect(cells[1][1]).toEqual({ date: '2026-12-08', rate: null, future: true });
  });

  it('densityStep: 0 for no data, otherwise 1–4', () => {
    expect([null, 0, 0.2, 0.5, 0.9, 1].map(densityStep)).toEqual([0, 1, 1, 2, 4, 4]);
  });

  it('flowBars: heights relative to the busiest bucket and the cutoff position', () => {
    const { bars, cutoffAt } = flowBars(
      [
        { from: '08:45', onTime: 2, late: 0 },
        { from: '09:00', onTime: 3, late: 1 },
        { from: '09:15', onTime: 0, late: 2 },
      ],
      '09:15',
    );
    expect(bars.map((b) => b.total)).toEqual([2, 4, 2]);
    expect(bars[1].onTimeHeight).toBe(0.75);
    expect(bars[2].lateHeight).toBe(0.5);
    expect(cutoffAt).toBe(2);
    expect(flowBars([], '09:15').cutoffAt).toBeNull();
  });
});
