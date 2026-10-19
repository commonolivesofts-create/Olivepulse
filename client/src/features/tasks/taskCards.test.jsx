import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { TaskCards, TaskLayoutSwitch } from './TaskCards.jsx';
import { useTaskLayout } from './taskLayout.js';

const TASK = {
  id: 7,
  taskNo: 'TSK-0007',
  title: 'Fix the weekly totals',
  status: 'IN_PROGRESS',
  priority: 'HIGH',
  overdue: true,
  dueAt: null,
  project: { projectCode: 'PRJ-0002' },
  assignee: { displayName: 'Ali Khan', status: 'ACTIVE' },
};

describe('TaskCards (Stage 5G)', () => {
  it('shows the same fields and link as the table row', () => {
    render(
      <MemoryRouter>
        <TaskCards rows={[TASK]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Fix the weekly totals' })).toHaveAttribute('href', '/tasks/7');
    for (const text of ['TSK-0007', 'PRJ-0002', 'In progress', 'High', 'Overdue', 'Ali Khan'])
      expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('leaves out the project and the assignee when the page says so', () => {
    render(
      <MemoryRouter>
        <TaskCards rows={[TASK]} showProject={false} showAssignee={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByText('PRJ-0002')).not.toBeInTheDocument();
    expect(screen.queryByText('Ali Khan')).not.toBeInTheDocument();
  });
});

function Switch() {
  const [layout, setLayout] = useTaskLayout();
  return <TaskLayoutSwitch value={layout} onChange={setLayout} />;
}

describe('Cards / Table switch', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('starts as a table, tells which view is on and remembers the choice', async () => {
    const { unmount } = render(<Switch />);
    expect(screen.getByRole('group', { name: 'Show tasks as' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Table' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem('op_task_layout')).toBe('cards');
    unmount();
    render(<Switch />);
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('still switches when storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<Switch />);
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(screen.getByRole('button', { name: 'Cards' })).toHaveAttribute('aria-pressed', 'true');
  });
});
