import { describe, expect, it } from 'vitest';
import { overtimeTop, periodMonths, punctualityOf, rateBars } from './reportCentreData.js';

describe('report centre helpers (Stage 21E)', () => {
  it('periodMonths: 1, 3 or 12 months ending this month, across a year change', () => {
    expect(periodMonths('month', '2026-12-07')).toEqual([{ year: 2026, month: 12 }]);
    expect(periodMonths('quarter', '2027-01-15')).toEqual([
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
      { year: 2027, month: 1 },
    ]);
    expect(periodMonths('year', '2026-12-07')).toHaveLength(12);
  });

  it('rateBars: days for a month, months for a quarter; headline over the period and the average', () => {
    const month = {
      year: 2026,
      month: 12,
      totals: { workingDays: 4, present: 3 },
      byDate: [
        { date: '2026-12-01', working: 2, present: [1, 2] },
        { date: '2026-12-02', working: 2, present: [1] },
        { date: '2026-12-05', working: 0, present: [] },
        { date: '2026-12-09', working: 2, present: [] },
      ],
    };
    expect(rateBars('month', [month], '2026-12-07')).toEqual({
      bars: [
        { key: '2026-12-01', label: '1', value: 100 },
        { key: '2026-12-02', label: '2', value: 50 },
      ],
      headline: 75,
      average: 75,
    });
    const q = rateBars(
      'quarter',
      [
        { year: 2026, month: 10, attendanceRate: 90, totals: { workingDays: 10, present: 9 } },
        { year: 2026, month: 11, attendanceRate: null, totals: { workingDays: 0, present: 0 } },
        { year: 2026, month: 12, attendanceRate: 80, totals: { workingDays: 10, present: 8 } },
      ],
      '2026-12-07',
    );
    expect(q.bars.map((b) => [b.label, b.value])).toEqual([
      ['Oct', 90],
      ['Nov', null],
      ['Dec', 80],
    ]);
    expect(q).toMatchObject({ headline: 85, average: 85 });
  });

  it('punctualityOf sums the months and gives shares', () => {
    const p = punctualityOf([
      { punctuality: { onTime: 6, lateUnder15: 1, lateOver15: 1 } },
      { punctuality: { onTime: 2, lateUnder15: 0, lateOver15: 0 } },
    ]);
    expect(p.total).toBe(10);
    expect(p.parts.map((x) => x.pct)).toEqual([80, 10, 10]);
  });

  it('overtimeTop adds months per person, busiest first, in hours', () => {
    const a = { people: [{ employee: { id: 1, displayName: 'Ana' }, minutes: 120 }] };
    const b = {
      people: [
        { employee: { id: 1, displayName: 'Ana' }, minutes: 60 },
        { employee: { id: 2, displayName: 'Ben' }, minutes: 240 },
      ],
    };
    expect(overtimeTop([a, b])).toEqual([
      { id: 2, name: 'Ben', minutes: 240, hours: 4, width: 1 },
      { id: 1, name: 'Ana', minutes: 180, hours: 3, width: 0.75 },
    ]);
  });
});
