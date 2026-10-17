/**
 * Sorting and paging of report rows (RPT-002, D-80). Rows are built once by the report; the screen gets one
 * page, the CSV gets all rows, and the totals always cover all rows — so they can never disagree (AC-12).
 */

/**
 * Stable sort: by the chosen column, then by name, then by id. Empty values (null) always go last.
 * @param {object[]} rows
 * @param {Record<string, (row: object) => string | number | null>} columns  sortable values by key
 */
export function sortRows(rows, columns, sort, order = 'asc') {
  const value = columns[sort] ?? columns.name;
  const dir = order === 'desc' ? -1 : 1;
  const compare = (a, b) => {
    if (a === b) return 0;
    if (a === null || a === undefined) return 1;
    if (b === null || b === undefined) return -1;
    if (typeof a === 'string') return a.localeCompare(b) * dir;
    return (a < b ? -1 : 1) * dir;
  };
  return [...rows].sort(
    (x, y) =>
      compare(value(x), value(y)) || columns.name(x).localeCompare(columns.name(y)) || columns.id(x) - columns.id(y),
  );
}

export function pageOf(rows, { page = 1, limit = 25 }) {
  return { items: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total: rows.length } };
}
