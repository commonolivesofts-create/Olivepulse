import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportContent } from './DailyReportParts.jsx';
import { dayOffLabel, dayStateLabel, excuseLabel, workTypeLabel } from './dailyReportLabels.js';
import { contentFrom, formFrom } from './reportFormState.js';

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

describe('report form state (shared by the editor and the Admin correction)', () => {
  it('turns a saved report into form values and back into the API content', () => {
    const report = {
      summary: 'Done',
      blockers: null,
      nextPlan: null,
      noWork: false,
      noWorkReason: null,
      entries: [
        {
          workType: 'TASK',
          task: { id: 7, taskNo: 'TSK-0007', title: 'Copy' },
          project: { id: 2 },
          description: 'Wrote it',
          minutesSpent: 45,
          progressNote: null,
        },
      ],
    };
    const form = formFrom(report);
    expect(form.entries[0]).toMatchObject({ taskId: '7', taskLabel: 'TSK-0007 · Copy', minutesSpent: 45 });
    // The project of a task entry comes from the task on the server, so it is not sent.
    expect(contentFrom(form).entries[0]).toEqual({
      workType: 'TASK',
      taskId: 7,
      projectId: null,
      description: 'Wrote it',
      minutesSpent: 45,
      progressNote: '',
    });
    expect(contentFrom({ ...form, noWork: true, noWorkReason: 'Off sick' })).toMatchObject({
      entries: [],
      noWorkReason: 'Off sick',
    });
    expect(formFrom(null).entries).toHaveLength(1);
  });
});
