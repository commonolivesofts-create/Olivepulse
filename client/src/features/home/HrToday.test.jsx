import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Briefing, NeedsAttention } from './HrToday.jsx';

const dashboard = (today, waiting = { requests: 0, leave: 0 }) => ({
  data: { date: '2026-11-30', people: { active: 236 }, today, waiting, holidays: [], payroll: null },
  loading: false,
  error: null,
});
const quiet = { present: 236, late: 0, absent: 0, missingPunch: 0, pendingReview: 0 };
const none = { data: null, loading: false, error: null };

describe('Briefing', () => {
  it('names only what needs a look, from the real numbers', () => {
    const hr = {
      dashboard: dashboard(
        { present: 212, late: 13, absent: 8, missingPunch: 1, pendingReview: 0 },
        { requests: 2, leave: 4 },
      ),
      approvals: { data: [{}, {}], loading: false, error: null },
      alerts: { data: [{ status: 'OPEN' }, { status: 'RESOLVED' }], loading: false, error: null },
      canApprove: true,
      canAlerts: true,
    };
    render(<Briefing hr={hr} />);
    expect(
      screen.getByText(
        '212 of 236 active people are present today; 13 people came in late, 8 absent and 1 missing punch. ' +
          '2 requests wait for your decision, 6 requests open in total and 1 open alert.',
      ),
    ).toBeInTheDocument();
  });

  it('says so when nothing is waiting', () => {
    const hr = { dashboard: dashboard(quiet), approvals: none, alerts: none, canApprove: false, canAlerts: false };
    render(<Briefing hr={hr} />);
    expect(
      screen.getByText('236 of 236 active people are present today. Nothing is waiting for a decision.'),
    ).toBeInTheDocument();
  });

  it('says plainly when nobody is assigned to the entity', () => {
    const empty = dashboard({ ...quiet, present: 0 });
    empty.data.people.active = 0;
    const hr = { dashboard: empty, approvals: none, alerts: none, canApprove: false, canAlerts: false };
    render(<Briefing hr={hr} />);
    expect(
      screen.getByText('Nobody you look after is assigned to this entity yet. Nothing is waiting for a decision.'),
    ).toBeInTheDocument();
  });
});

describe('NeedsAttention', () => {
  it('puts critical alerts first and says when nothing needs you', () => {
    const hr = {
      dashboard: dashboard({ ...quiet, missingPunch: 3 }),
      approvals: { data: [{}], loading: false, error: null },
      alerts: {
        data: [
          { id: 1, status: 'OPEN', severity: 'WARNING', title: 'Approval backlog', firstSeenAt: '2026-11-29' },
          { id: 2, status: 'OPEN', severity: 'CRITICAL', title: 'Collector silent', firstSeenAt: '2026-11-30' },
        ],
        loading: false,
        error: null,
      },
      canApprove: true,
      canAlerts: true,
    };
    const { unmount } = render(<NeedsAttention hr={hr} />, { wrapper: MemoryRouter });
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual([
      expect.stringContaining('Collector silent'),
      expect.stringContaining('1 request waits for your decision'),
      expect.stringContaining('Approval backlog'),
      expect.stringContaining('3 missing punches today'),
    ]);
    unmount();

    render(<NeedsAttention hr={{ dashboard: dashboard(quiet), approvals: none, alerts: none, canApprove: false }} />, {
      wrapper: MemoryRouter,
    });
    expect(screen.getByText('Nothing needs you right now.')).toBeInTheDocument();
  });
});
