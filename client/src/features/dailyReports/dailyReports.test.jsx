import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportContent } from './DailyReportParts.jsx';
import { dayOffLabel, dayStateLabel, excuseLabel, workTypeLabel } from './dailyReportLabels.js';

describe('daily update labels (D-47, D-48, D-51)', () => {
  it('names day states, entry types and excuse reasons', () => {
    expect(dayStateLabel('MISSING')).toEqual({ label: 'Missing', tone: 'danger' });
    expect(dayStateLabel('SUBMITTED_LATE').tone).toBe('warning');
    expect(workTypeLabel('PROJECT')).toBe('Project work');
    expect(excuseLabel('BUSINESS_TRIP')).toBe('Business trip');
  });

  it('describes days off by holiday name or as a weekend', () => {
    expect(dayOffLabel({ kind: 'HOLIDAY', holidayName: 'Eid' })).toBe('Eid');
    expect(dayOffLabel({ kind: 'WEEKEND' })).toBe('Weekend');
    expect(dayOffLabel({ kind: 'WORKING' })).toBeNull();
  });
});

describe('ReportContent', () => {
  it('shows entries with their task and time, or the "no work" reason', () => {
    const { rerender } = render(
      <ReportContent
        content={{
          summary: 'Copy done',
          blockers: null,
          nextPlan: 'Review',
          noWorkReason: null,
          entries: [
            {
              workType: 'TASK',
              task: { id: 1, taskNo: 'TSK-0001', title: 'Write copy' },
              project: null,
              description: 'Wrote the homepage',
              minutesSpent: 90,
              progressNote: '80% done',
            },
          ],
        }}
      />,
    );
    expect(screen.getByText('TSK-0001 · Write copy')).toBeInTheDocument();
    expect(screen.getByText('1 h 30 min')).toBeInTheDocument();
    expect(screen.getByText('Progress: 80% done')).toBeInTheDocument();

    rerender(
      <ReportContent
        content={{ summary: null, blockers: null, nextPlan: null, noWorkReason: 'Waiting for access', entries: [] }}
      />,
    );
    expect(screen.getByText('No work to report')).toBeInTheDocument();
    expect(screen.getByText('Waiting for access')).toBeInTheDocument();
  });
});
