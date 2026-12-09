import { Children, cloneElement, createContext, isValidElement, useContext } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ArrowUpDown } from './symbols.jsx';
import { useTableDensity } from './tableDensity.js';

/**
 * Table building blocks (Stage 19 modern look): the header is a soft rounded band with sentence-case labels, rows are
 * split by faint lines with no outer borders, and a row takes a light accent tint on hover;
 * codes in monospace, numbers with even-width digits. Rows are 40px (comfortable) or 32px (compact), the reader's
 * choice from <DensityToggle>; 44px on phones. `maxHeight` (e.g. 'max-h-[560px]') scrolls the table inside itself
 * with the header kept in view.
 * Wrap in <Table> so wide tables scroll sideways on phones instead of breaking the page.
 *
 * `stack` (Stage 5F): on phones each row becomes a small card — the first column is its title, the others are
 * "Label  value" lines with the column names from the header. It stays a real table for screen readers (the
 * roles are set explicitly because a table drawn as blocks loses them in some browsers). Use it for lists whose
 * first column names the row (tasks, people, projects); keep wide number grids (reports) scrolling sideways.
 * Do not stack a table with SortTh: on phones the header row is hidden, so its sort buttons would be too.
 */
const TableContext = createContext({ stack: false, columns: [], density: 'comfortable', sticky: false });

/** Header cells: a soft band (rounded at both ends) with sentence-case labels. */
// Stage 20: small mono uppercase labels on a hairline, no band (mockup eyebrow style).
const HEAD_CELL =
  'border-b border-line px-3 py-2.5 font-mono text-[10.5px] font-medium tracking-[0.1em] whitespace-nowrap uppercase';

// Stage 21H: comfortable rows have the mockup's room for an avatar and a second line.
const ROW_HEIGHT = { comfortable: 'h-[48px]', compact: 'h-[32px]' };
const CELL_PADDING = { comfortable: 'py-1.5', compact: 'py-0.5' };

/** The column names, read from the <TableHead> among the table's children (for the phone card labels). */
function columnLabels(children) {
  const head = Children.toArray(children).find((child) => isValidElement(child) && child.type === TableHead);
  if (!head) return [];
  return Children.toArray(head.props.children).map((th) =>
    isValidElement(th) ? (th.props.label ?? th.props.children) : null,
  );
}

export function Table({ children, minWidth = 'min-w-160', busy = false, stack = false, maxHeight = '' }) {
  const columns = stack ? columnLabels(children) : [];
  const density = useTableDensity();
  const sticky = Boolean(maxHeight);
  return (
    // `relative` keeps hidden screen-reader labels inside the scroll area (otherwise they widen the page on phones).
    <div
      className={`relative overflow-x-auto transition-opacity ${sticky ? `${maxHeight} overflow-y-auto` : ''} ${busy ? 'opacity-60' : ''}`}
      aria-busy={busy || undefined}
    >
      <TableContext.Provider value={{ stack, columns, density, sticky }}>
        <table
          role={stack ? 'table' : undefined}
          className={`w-full border-separate border-spacing-0 ${minWidth} text-left ${stack ? 'max-sm:block max-sm:min-w-0' : ''}`}
        >
          {children}
        </table>
      </TableContext.Provider>
    </div>
  );
}

export function TableHead({ children }) {
  const { stack, sticky } = useContext(TableContext);
  return (
    <thead
      role={stack ? 'rowgroup' : undefined}
      className={`text-ink-faint ${sticky ? 'sticky top-0 z-10 bg-surface' : ''} ${stack ? 'max-sm:sr-only' : ''}`}
    >
      <tr role={stack ? 'row' : undefined}>{children}</tr>
    </thead>
  );
}

/** Column header. `label` replaces the header text as the phone card label (when the header is not plain text). */
export function Th({ children, className = '' }) {
  const { stack } = useContext(TableContext);
  return (
    <th scope="col" role={stack ? 'columnheader' : undefined} className={`${HEAD_CELL} ${className}`}>
      {children}
    </th>
  );
}

export function TableBody({ children }) {
  const { stack } = useContext(TableContext);
  return (
    <tbody role={stack ? 'rowgroup' : undefined} className={stack ? 'max-sm:block' : ''}>
      {children}
    </tbody>
  );
}

export function Tr({ children }) {
  const { stack, density } = useContext(TableContext);
  // Each cell learns its column number, so on phones it can show that column's name.
  let column = 0;
  const cells = stack
    ? Children.map(children, (child) => {
        if (!isValidElement(child)) return child;
        const index = column++;
        // Only <Td> shows a label; a cell made by another component still counts, so the next labels stay right.
        return child.type === Td ? cloneElement(child, { column: index }) : child;
      })
    : children;
  return (
    <tr
      role={stack ? 'row' : undefined}
      className={`op-row group/row ${ROW_HEIGHT[density]} transition-colors duration-150 hover:bg-surface-alt max-sm:h-touch ${
        stack
          ? 'max-sm:flex max-sm:h-auto max-sm:flex-col max-sm:gap-1.5 max-sm:border-b max-sm:border-line/70 max-sm:px-4 max-sm:py-3'
          : ''
      }`}
    >
      {cells}
    </tr>
  );
}

export function Td({ children, className = '', column }) {
  const { stack, columns, density } = useContext(TableContext);
  const label = stack && column > 0 ? columns[column] : null;
  return (
    <td
      role={stack ? 'cell' : undefined}
      className={`border-b border-line px-3 group-last/row:border-b-0 ${CELL_PADDING[density]} ${className} ${stack ? 'max-sm:flex max-sm:items-center max-sm:gap-3 max-sm:border-0 max-sm:p-0 max-sm:[&:has(>div:empty)]:hidden' : ''}`}
    >
      {label && (
        // Screen readers already hear the column header; this copy is for sighted phone users only.
        // A cell with nothing in it is left out on phones (a label without a value is noise).
        <span
          aria-hidden="true"
          className="w-24 shrink-0 font-mono text-overline tracking-wider text-ink-muted uppercase sm:hidden"
        >
          {label}
        </span>
      )}
      {stack ? <div className="min-w-0 max-sm:flex-1">{children}</div> : children}
    </td>
  );
}

/** A heading row that groups the rows below it (e.g. a module in the permission matrix). */
export function TableGroupRow({ colSpan, children }) {
  const { stack } = useContext(TableContext);
  return (
    <tr role={stack ? 'row' : undefined} className={stack ? 'max-sm:block' : ''}>
      <td
        colSpan={colSpan}
        role={stack ? 'cell' : undefined}
        className={`border-b border-line/70 bg-surface-alt/60 px-3 py-1.5 font-heading font-bold text-ink ${stack ? 'max-sm:block' : ''}`}
      >
        {children}
      </td>
    </tr>
  );
}

/** A record number such as TSK-0001 or EMP-0001: a pill in monospace. */
export function CodeChip({ children }) {
  return (
    <span className="inline-flex items-center rounded-full border border-line-strong bg-surface-alt px-2 font-mono text-overline leading-4.5 whitespace-nowrap text-ink-muted">
      {children}
    </span>
  );
}

/**
 * Column header that sorts the table (RPT-002). The current column shows an arrow and tells screen readers
 * the direction (aria-sort). Clicking the current column flips the direction.
 * @param {{ column: string, sort: string, order: 'asc'|'desc', onSort: (column: string, order: 'asc'|'desc') => void,
 *           firstOrder?: 'asc'|'desc', align?: 'left'|'right', children: import('react').ReactNode }} props
 *   `firstOrder` is the direction of the first click (counts usually start with the largest).
 */
export function SortTh({ column, sort, order, onSort, firstOrder = 'asc', align = 'left', children }) {
  const active = sort === column;
  let Icon = ArrowUpDown;
  if (active) Icon = order === 'asc' ? ArrowUp : ArrowDown;
  const flipped = order === 'asc' ? 'desc' : 'asc';
  let ariaSort;
  if (active) ariaSort = order === 'asc' ? 'ascending' : 'descending';
  return (
    <th scope="col" aria-sort={ariaSort} className={`${HEAD_CELL} ${align === 'right' ? 'text-right' : ''}`}>
      <button
        type="button"
        onClick={() => onSort(column, active ? flipped : firstOrder)}
        className={`group inline-flex items-center gap-1 rounded-sm transition-colors max-sm:min-h-touch hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
          active ? 'text-ink' : ''
        }`}
      >
        {children}
        <Icon
          className={`size-3.5 transition-opacity ${active ? '' : 'opacity-50 group-hover:opacity-100'}`}
          aria-hidden="true"
        />
      </button>
    </th>
  );
}

const COUNT_TONES = { default: '', danger: 'text-danger-text', warning: 'text-warning-text' };

/**
 * A number in a table that opens the records it counts (drill-down, D-80). Zero is plain text: there is
 * nothing to open. Empty values (null) show `empty`. `tone` highlights non-zero values (e.g. missing in red).
 * @param {{ value: number | null, to: string, tone?: 'default'|'danger'|'warning', label: string, empty?: string }} props
 *   `label` says what opens, for screen readers ("3 missing days for Ali Khan").
 */
export function CountLink({ value, to, tone = 'default', label, empty = '—' }) {
  if (value === null || value === undefined) return <span className="text-ink-muted">{empty}</span>;
  if (value === 0) return <span className="text-ink-muted tabular-nums">0</span>;
  return (
    <Link
      to={to}
      aria-label={label}
      className={`font-medium tabular-nums underline-offset-2 transition-colors hover:text-primary hover:underline ${COUNT_TONES[tone]}`}
    >
      {value}
    </Link>
  );
}
