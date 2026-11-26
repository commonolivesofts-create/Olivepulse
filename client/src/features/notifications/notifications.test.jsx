import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InboxItem, InboxList } from '../../components/ui/InboxList.jsx';
import { DELIVERY_STATUS, RULE_TEXT, SKIP_REASONS } from './notificationLabels.js';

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
      'PROJECT_LEAD_ASSIGNED',
      'TASK_APPROVAL_REQUESTED',
      'TASK_APPROVED',
      'TASK_REJECTED',
      'TASK_APPROVAL_REMINDER',
      'HR_REQUEST_WAITING',
      'HR_REQUEST_DECIDED',
      'HR_REQUEST_REMINDER',
      'DOCUMENT_REVIEW_WAITING',
      'DOCUMENT_EXPIRING',
      'OPERATIONAL_ALERT',
    ]);
    expect(RULE_TEXT.TASK_DUE_SOON.lead).toBe(true);
    expect(RULE_TEXT.DAILY_REPORT_ESCALATION.escalation).toBe(true);
    expect(RULE_TEXT.TASK_OVERDUE.manager).toBe(true);
    expect(RULE_TEXT.HR_REQUEST_REMINDER.escalation).toBe(true);
    expect(RULE_TEXT.DOCUMENT_EXPIRING.lead).toBe(true);
  });
});

describe('email labels (4D)', () => {
  it('names every delivery result and explains skip reasons in words', () => {
    expect(Object.keys(DELIVERY_STATUS).sort()).toEqual(['FAILED', 'GAVE_UP', 'SENDING', 'SENT', 'SKIPPED']);
    expect(DELIVERY_STATUS.GAVE_UP.tone).toBe('danger');
    expect(SKIP_REASONS.PREFERENCE_OFF).toMatch(/chose no email/);
    expect(SKIP_REASONS.EAUTH).toMatch(/user name or password/);
  });
});
