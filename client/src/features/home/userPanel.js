import { CircleCheck, Play } from '../../components/ui/symbols.jsx';

/** Logic of the unified user panel (Stage 18G), kept apart from the components so it can be tested on its own. */

/** Working days in a row (newest first, this month) that were attended and not late. */
export function onTimeStreak(month) {
  if (!month) return null;
  let streak = 0;
  const rows = month.rows.filter((r) => r.date <= month.today).reverse();
  for (const r of rows) {
    if (!r.day) continue; // not calculated yet (today) or a non-working day
    if (!['PRESENT', 'HALF_DAY'].includes(r.day.statusCode)) {
      if (['ABSENT', 'MISSING_PUNCH'].includes(r.day.statusCode)) break;
      continue; // leave, holiday: neither breaks nor extends the streak
    }
    if (r.day.lateApplicableMinutes > 0) break;
    streak += 1;
  }
  return streak;
}

/** The next move the assignee can make with one click: Start (to do, blocked) or Complete (in progress). */
export function quickMove(task) {
  if (task.status === 'TODO' || task.status === 'BLOCKED') return { to: 'IN_PROGRESS', label: 'Start', icon: Play };
  if (task.status === 'IN_PROGRESS') return { to: 'COMPLETED', label: 'Complete', icon: CircleCheck };
  return null;
}
