import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InboxItem, InboxList } from '../../components/ui/InboxList.jsx';
import { RULE_TEXT } from './notificationLabels.js';

describe('InboxList', () => {
  it('marks unread items for screen readers and opens an item on click or Enter', async () => {
    const open = vi.fn();
    render(
      <InboxList>
        <InboxItem title="New task: TSK-0001 Copy" body="Maya assigned it." unread onOpen={open} />
        <InboxItem title="Completed: TSK-0002 Plan" onOpen={() => {}} />
      </InboxList>,
    );
    const unread = screen.getByRole('button', { name: /TSK-0001.*\(unread\)/ });
    expect(screen.getByRole('button', { name: /TSK-0002/ })).not.toHaveTextContent('(unread)');
    await userEvent.click(unread);
    unread.focus();
    await userEvent.keyboard('{Enter}');
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe('reminder rule texts', () => {
  it('describes every rule the server knows, with only the matching timing fields', () => {
    expect(Object.keys(RULE_TEXT)).toEqual([
      'TASK_ASSIGNED',
      'TASK_COMPLETED',
      'TASK_REOPENED',
      'TASK_COMMENTED',
      'TASK_DUE_SOON',
      'TASK_OVERDUE',
      'DAILY_REPORT_MISSING',
      'DAILY_REPORT_ESCALATION',
    ]);
    expect(RULE_TEXT.TASK_DUE_SOON.lead).toBe(true);
    expect(RULE_TEXT.DAILY_REPORT_ESCALATION.escalation).toBe(true);
    expect(RULE_TEXT.TASK_OVERDUE.manager).toBe(true);
  });
});
