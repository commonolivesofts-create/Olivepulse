import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Board, BoardCard, BoardColumn } from '../../components/ui/Board.jsx';
import {
  approvalLine,
  approverGroups,
  formatMinutes,
  fromDueAt,
  moveLabel,
  taskStatus,
  toDueAt,
} from './taskLabels.js';
import { AlsoAssigned } from './TaskDetailPage.jsx';

describe('task labels (TSK-003, D-8)', () => {
  it('names statuses and status moves', () => {
    expect(taskStatus('BLOCKED')).toMatchObject({ label: 'Blocked', tone: 'danger' });
    expect(moveLabel('TODO', 'IN_PROGRESS')).toBe('Start');
    expect(moveLabel('BLOCKED', 'IN_PROGRESS')).toBe('Resume');
    expect(moveLabel('COMPLETED', 'IN_PROGRESS')).toBe('Reopen');
    expect(moveLabel('CANCELLED', 'TODO')).toBe('Restore');
    expect(moveLabel('IN_PROGRESS', 'IN_REVIEW')).toBe('Send for review');
    expect(moveLabel('BLOCKED', 'CANCELLED')).toBe('Cancel task'); // D-36
  });

  it('formats estimates', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(null)).toBe('—');
  });
});

describe('due date and time (D-34)', () => {
  it('uses the end of the day when no time is given, and reads it back the same way', () => {
    const endOfDay = toDueAt('2026-11-20', '');
    const local = new Date(endOfDay);
    expect([local.getFullYear(), local.getMonth(), local.getDate(), local.getHours(), local.getMinutes()]).toEqual([
      2026, 10, 20, 23, 59,
    ]);
    expect(fromDueAt(endOfDay)).toEqual({ date: '2026-11-20', time: '' });
  });

  it('keeps a chosen time and handles an empty date', () => {
    expect(fromDueAt(toDueAt('2026-11-20', '14:30'))).toEqual({ date: '2026-11-20', time: '14:30' });
    expect(toDueAt('', '14:30')).toBeNull();
    expect(fromDueAt(null)).toEqual({ date: '', time: '' });
  });
});

describe('Tabs', () => {
  it('marks the tab of the current page', () => {
    render(
      <MemoryRouter initialEntries={['/tasks/team']}>
        <Tabs
          label="Task lists"
          items={[
            { to: '/tasks/mine', label: 'My tasks' },
            { to: '/tasks/team', label: 'Team tasks' },
            { to: '/tasks', label: 'All tasks' },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('navigation', { name: 'Task lists' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Team tasks' })).toHaveAttribute('aria-current', 'page');
    // "All tasks" (/tasks) is not active on /tasks/team: tabs match the exact URL.
    expect(screen.getByRole('link', { name: 'All tasks' })).not.toHaveAttribute('aria-current');
  });
});

describe('StatGrid and Board (3C)', () => {
  it('links every number to its list and colours only non-zero warnings', () => {
    render(
      <MemoryRouter>
        <StatGrid
          items={[
            { label: 'Overdue', value: 3, to: '/tasks/mine?due=overdue', tone: 'danger' },
            { label: 'Blocked', value: 0, to: '/tasks/mine?status=BLOCKED', tone: 'danger' },
          ]}
        />
      </MemoryRouter>,
    );
    const overdue = screen.getByRole('link', { name: '3' });
    expect(overdue).toHaveAttribute('href', '/tasks/mine?due=overdue');
    expect(overdue.className).toContain('text-danger-text');
    expect(screen.getByRole('link', { name: '0' }).className).not.toContain('text-danger-text');
  });

  it('names each column with its count and shows a message when empty', () => {
    render(
      <Board label="Tasks by status">
        <BoardColumn title="To do" count={1}>
          <BoardCard>Write copy</BoardCard>
        </BoardColumn>
        <BoardColumn title="Blocked" count={0} empty="No tasks." />
      </Board>,
    );
    expect(screen.getByRole('region', { name: 'Tasks by status' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'To do, 1' })).toHaveTextContent('Write copy');
    expect(screen.getByText('No tasks.')).toBeInTheDocument();
  });
});

describe('Also assigned to (D-117)', () => {
  const copy = (id, name, status = 'TODO') => ({
    id,
    taskNo: `TSK-00${id}`,
    status,
    assignee: { id: id * 10, displayName: name, status: 'ACTIVE' },
  });
  const show = (copies) =>
    render(
      <MemoryRouter>
        <AlsoAssigned copies={copies} />
      </MemoryRouter>,
    );

  it('lists the copies the viewer may open, with a link and the status, and counts the rest', () => {
    show({ items: [copy(12, 'Omar Farooq', 'COMPLETED'), copy(13, 'Zara Khan')], hidden: 1 });
    expect(screen.getByText('This task was also given to 3 other people. Each copy is a separate task.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'TSK-0012' })).toHaveAttribute('href', '/tasks/12');
    expect(screen.getByText('Omar Farooq')).toBeVisible();
    expect(screen.getByText('Completed')).toBeVisible();
    expect(screen.getByText('And 1 more person, whose task you cannot open.')).toBeVisible();
  });

  it('names nobody when the viewer may open none of the other copies', () => {
    show({ items: [], hidden: 2 });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('This task was also given to 2 other people. Each copy is a separate task.')).toBeVisible();
    expect(screen.getByText('You cannot open their tasks.')).toBeVisible();
  });
});

describe('approval labels (D-119 … D-124)', () => {
  it('names the new statuses and the withdraw move', () => {
    expect(taskStatus('PENDING_APPROVAL')).toMatchObject({ label: 'Waiting for approval', tone: 'primary' });
    expect(taskStatus('REJECTED')).toMatchObject({ label: 'Rejected', tone: 'danger' });
    expect(moveLabel('PENDING_APPROVAL', 'CANCELLED')).toBe('Withdraw');
    expect(moveLabel('TODO', 'CANCELLED')).toBe('Cancel task');
  });

  it('shows who approves in lists: "Approver" before, "Assigned by" after', () => {
    const approver = { id: 2, displayName: 'Bilal Qureshi' };
    expect(approvalLine({ approver: null })).toBeNull();
    // D-132: a task someone gave themselves ("Self") shows their own name.
    const zara = { employeeId: 7, displayName: 'Zara Khan' };
    expect(approvalLine({ approver: null, creator: zara, assignee: { id: 7 } })).toBe('Assigned by Zara Khan');
    expect(approvalLine({ approver: null, creator: zara, assignee: { id: 8 } })).toBeNull();
    expect(approvalLine({ approver, approvedAt: null })).toBe('Approver: Bilal Qureshi');
    expect(approvalLine({ approver, approvedAt: '2026-10-22T10:00:00Z' })).toBe('Assigned by Bilal Qureshi');
  });

  it('groups the "Assigned by" options and leaves out empty groups', () => {
    const groups = approverGroups([
      { id: 1, displayName: 'Bilal Qureshi', jobTitle: 'Engineering Manager', group: 'MANAGER' },
      { id: 3, displayName: 'Mei Lin', jobTitle: null, employeeCode: 'E-7', group: 'LEAD' },
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Your managers', 'Project Leads']);
    expect(groups[1].options).toEqual([{ value: '3', label: 'Mei Lin', description: 'E-7' }]);
    expect(approverGroups()).toEqual([]);
  });
});
