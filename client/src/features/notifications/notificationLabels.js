/** What each reminder rule means, in words, for the rules screen (spec 5.2, D-58 … D-63). */
export const RULE_TEXT = {
  TASK_ASSIGNED: {
    title: 'New or reassigned task',
    who: 'To the new assignee',
    when: 'Right after a task is given to someone (not when you give a task to yourself).',
  },
  TASK_COMPLETED: {
    title: 'Task completed',
    who: 'To the creator and the assignee',
    when: 'When a task is marked completed — not to the person who did it.',
  },
  TASK_REOPENED: {
    title: 'Task reopened',
    who: 'To the creator and the assignee',
    when: 'When a completed task is reopened, with the reason.',
  },
  TASK_COMMENTED: {
    title: 'New comment',
    who: 'To the creator and the assignee',
    when: 'When someone else comments on the task.',
  },
  TASK_DUE_SOON: {
    title: 'Task due soon',
    who: 'To the assignee',
    when: 'Once, when an open task gets close to its due time.',
    lead: true,
  },
  TASK_OVERDUE: {
    title: 'Task overdue',
    who: 'To the assignee (and optionally their manager)',
    when: 'Once a day while an open task is past its due time.',
    manager: true,
  },
  DAILY_REPORT_MISSING: {
    title: 'Daily update missing',
    who: 'To the employee',
    when: 'Once per missing day, after the daily deadline plus grace period (set in Settings). Off while no deadline is set.',
  },
  DAILY_REPORT_ESCALATION: {
    title: 'Missing daily update — tell the manager',
    who: 'To the direct manager',
    when: 'Once per missing day, this long after the deadline, if the update is still missing.',
    escalation: true,
  },
};
