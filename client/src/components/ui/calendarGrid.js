const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' from a year, month (1–12) and day. */
export const isoDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * The 6×7 grid of a month, Monday first: each cell { date, day, inMonth }. Pure, so it is tested on its own.
 * @param {number} year
 * @param {number} month  1–12
 */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(Date.UTC(year, month - 1, 1 - lead + i));
    cells.push({
      date: isoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === month - 1,
    });
  }
  // Drop a last week that is entirely in the next month.
  return cells.slice(35).every((c) => !c.inMonth) ? cells.slice(0, 35) : cells;
}
