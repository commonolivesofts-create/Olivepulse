import { AttendanceMonthLock } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';

/**
 * Row 98: an approved or locked month accepts no corrections, imports or recalculation until it is reopened.
 * Called inside the transaction of every change to an attendance day (recalcWithRevision), so no path can skip it.
 * Reads with a shared lock, so approving waits for changes in progress and changes wait for an approval in progress.
 */
export async function assertMonthOpen(entityId, date, transaction) {
  const lock = await AttendanceMonthLock.findOne({
    where: { entityId, periodMonth: date.slice(0, 7) },
    transaction,
    lock: transaction ? transaction.LOCK.SHARE : undefined,
  });
  if (lock && lock.status !== 'OPEN') {
    throw new AppError(
      409,
      'MONTH_LOCKED',
      `${date.slice(0, 7)} is ${lock.status === 'LOCKED' ? 'locked' : 'approved'}. Reopen the month to change its attendance.`,
    );
  }
}
