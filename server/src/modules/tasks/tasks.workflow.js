/**
 * Task status workflow as approved in decision D-8, extended by D-36 (docs/architecture/open-decisions.md#d-8).
 *
 * Who may make a move depends on how the person relates to the task:
 *   assignee – the task is assigned to them
 *   creator  – they created it
 *   manager  – the assignee is one of their direct or indirect reports (never themselves, see D-37)
 *   admin    – Admin role (may make every move)
 */
const ASSIGNEE = 'assignee';
const CREATOR = 'creator';
const MANAGER = 'manager';

/** Each row: from → to, and who (besides Admins) may make that move. Order = button order on the task page. */
const MOVES = [
  { from: 'TODO', to: ['IN_PROGRESS', 'BLOCKED', 'CANCELLED'], by: [ASSIGNEE, CREATOR, MANAGER] },
  { from: 'IN_PROGRESS', to: ['IN_REVIEW', 'BLOCKED', 'COMPLETED'], by: [ASSIGNEE, MANAGER] },
  { from: 'BLOCKED', to: ['TODO', 'IN_PROGRESS'], by: [ASSIGNEE, MANAGER] },
  // "and the assignee, if they created the task themselves" is covered by CREATOR.
  { from: 'IN_REVIEW', to: ['COMPLETED', 'IN_PROGRESS'], by: [CREATOR, MANAGER] },
  // D-36: a task that has started can be cancelled by its creator, the assignee's manager or an Admin.
  { from: 'IN_PROGRESS', to: ['CANCELLED'], by: [CREATOR, MANAGER] },
  { from: 'BLOCKED', to: ['CANCELLED'], by: [CREATOR, MANAGER] },
  { from: 'IN_REVIEW', to: ['CANCELLED'], by: [CREATOR, MANAGER] },
  { from: 'COMPLETED', to: ['IN_PROGRESS'], by: [CREATOR, MANAGER] },
  { from: 'CANCELLED', to: ['TODO'], by: [CREATOR, MANAGER] },
  // D-122: while it waits for approval, its creator may withdraw it. Approving, rejecting and sending again are
  // separate actions (tasks.service: approveTask, rejectTask, resubmitTask), not status moves anyone may pick.
  { from: 'PENDING_APPROVAL', to: ['CANCELLED'], by: [CREATOR] },
];

/**
 * A reason is required when blocking, cancelling (D-36) and reopening a completed task — not when withdrawing a task
 * that is still waiting for approval (nobody has started it).
 */
export function reasonRequired(from, to) {
  if (from === 'PENDING_APPROVAL') return false;
  return to === 'BLOCKED' || to === 'CANCELLED' || (from === 'COMPLETED' && to === 'IN_PROGRESS');
}

/**
 * The statuses this person may move the task to.
 * @param {string} from  current status
 * @param {{ admin: boolean, assignee: boolean, creator: boolean, manager: boolean }} relation
 * @returns {string[]}
 */
export function allowedMoves(from, relation) {
  return MOVES.filter((rule) => rule.from === from && (relation.admin || rule.by.some((who) => relation[who])))
    .flatMap((rule) => rule.to)
    .filter((to, index, list) => list.indexOf(to) === index);
}

/** True when `from → to` is a move the workflow knows about at all (for anyone). */
export function isKnownMove(from, to) {
  return MOVES.some((rule) => rule.from === from && rule.to.includes(to));
}
