/**
 * Shift time arithmetic. Shift times are wall-clock times of the entity's time zone ('HH:MM'); a shift that ends at
 * or before its start time ends on the next day (overnight, spreadsheet row 54). Real instants are only made with a
 * date and the entity time zone (zonedToUtc), never from 'HH:MM' alone.
 */

/** 'HH:MM' or 'HH:MM:SS' → minutes after midnight. */
export const toMinutes = (time) => {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
};

/** 'HH:MM:SS' (database) → 'HH:MM'. */
export const shortTime = (time) => (time == null ? null : String(time).slice(0, 5));

/** Length of a shift in minutes, from start to end (crossing midnight when overnight). */
export const spanMinutes = (start, end, overnight) => {
  const s = toMinutes(start);
  const e = toMinutes(end);
  return overnight ? e + 1440 - s : e - s;
};

/**
 * Checks one timing: an overnight shift must end at or before its start time (next day), a day shift after it,
 * and there must be working time left after the break.
 * @returns {string|null} the problem, or null when fine
 */
export function timingProblem(start, end, breakMinutes, overnight) {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (overnight && e > s) return 'An overnight shift must end at or before its start time (on the next day).';
  if (!overnight && e <= s)
    return 'The end time must be after the start time. Tick "Overnight" if it ends the next day.';
  if (spanMinutes(start, end, overnight) - (breakMinutes ?? 0) <= 0) return 'The break leaves no working time.';
  return null;
}
