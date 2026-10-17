import { Link } from 'react-router';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';

/**
 * Table building blocks with the shared look: tinted micro-header, hairline rows, 44px row height, hover tint.
 * Wrap in <Table> so wide tables scroll sideways on phones instead of breaking the page.
 */
export function Table({ children, minWidth = 'min-w-160', busy = false }) {
  return (
    // `relative` keeps hidden screen-reader labels inside the scroll area (otherwise they widen the page on phones).
    <div className={`relative overflow-x-auto ${busy ? 'opacity-60' : ''}`} aria-busy={busy || undefined}>
      <table className={`w-full ${minWidth} text-left`}>{children}</table>
    </div>
  );
}

export function TableHead({ children }) {
  return (
    <thead className="bg-surface-alt text-overline tracking-wider text-ink-muted uppercase">
      <tr>{children}</tr>
    </thead>
  );
}

export function Th({ children, className = '' }) {
  return (
    <th scope="col" className={`border-b border-line px-4 py-2 font-semibold ${className}`}>
      {children}
    </th>
  );
}

export function TableBody({ children }) {
  return <tbody className="divide-y divide-line">{children}</tbody>;
}

export function Tr({ children }) {
  return <tr className="h-11 transition-colors hover:bg-surface-alt/70">{children}</tr>;
}

export function Td({ children, className = '' }) {
  return <td className={`px-4 py-2 ${className}`}>{children}</td>;
}

/** A heading row that groups the rows below it (e.g. a module in the permission matrix). */
export function TableGroupRow({ colSpan, children }) {
  return (
    <tr className="bg-surface-alt/70">
      <td colSpan={colSpan} className="px-4 py-2 font-heading font-semibold text-ink">
        {children}
      </td>
    </tr>
  );
}

/** Small bordered chip for codes such as EMP-0001. */
export function CodeChip({ children }) {
  return (
    <span className="inline-flex rounded-md border border-line-strong bg-surface-alt px-1.5 text-caption whitespace-nowrap text-ink-muted tabular-nums">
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
    <th
      scope="col"
      aria-sort={ariaSort}
      className={`border-b border-line px-4 py-2 font-semibold ${align === 'right' ? 'text-right' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSort(column, active ? flipped : firstOrder)}
        className={`inline-flex items-center gap-1 rounded-md uppercase hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
          active ? 'text-ink' : ''
        }`}
      >
        {children}
        <Icon className={`size-3.5 ${active ? '' : 'opacity-50'}`} aria-hidden="true" />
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
      className={`font-medium tabular-nums underline-offset-2 hover:text-primary hover:underline ${COUNT_TONES[tone]}`}
    >
      {value}
    </Link>
  );
}
