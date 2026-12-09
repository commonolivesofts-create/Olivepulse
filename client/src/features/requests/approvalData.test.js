import { describe, expect, it } from 'vitest';
import { coverage, kindTabs } from './approvalData.js';

const leave = (id, employeeId, name, fromDate, toDate, status = 'APPROVED') => ({
  id,
  status,
  fromDate,
  toDate,
  employee: { id: employeeId, displayName: name },
});

describe('approval workspace helpers (Stage 21C)', () => {
  it('coverage: people still in per day if approved, and who else is away', () => {
    const days = [{ date: '2026-12-08' }, { date: '2026-12-09' }, { date: '2026-12-10', active: false }];
    const rows = [
      leave(1, 10, 'Me', '2026-12-08', '2026-12-09', 'PENDING'), // the request itself
      leave(2, 11, 'Ana', '2026-12-08', '2026-12-08'),
      leave(3, 12, 'Ben', '2026-12-09', '2026-12-12', 'PENDING'),
      leave(4, 13, 'Cy', '2026-12-20', '2026-12-21'),
    ];
    expect(coverage(days, rows, 1, 10)).toEqual({
      days: [
        { date: '2026-12-08', pct: 80 }, // 10 − Ana − me
        { date: '2026-12-09', pct: 90 }, // Ben is only pending
      ],
      others: ['Ana', 'Ben'],
    });
    expect(coverage(days, [], 1, 0).days[0].pct).toBe(0);
  });

  it('kindTabs: All, Leave and the HR kinds present', () => {
    const rows = [{ type: { kind: 'LEAVE' } }, { type: { kind: 'OVERTIME' } }, { type: { kind: 'LEAVE' } }];
    expect(kindTabs(rows, { REGULARIZATION: 'Regularization', OVERTIME: 'Overtime' })).toEqual([
      { value: '', label: 'All', count: 3 },
      { value: 'LEAVE', label: 'Leave', count: 2 },
      { value: 'OVERTIME', label: 'Overtime', count: 1 },
    ]);
  });
});
