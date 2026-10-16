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
    <thead className="bg-surface-alt text-[11px] tracking-wider text-ink-muted uppercase">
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
    <span className="inline-flex rounded-md border border-line-strong bg-surface-alt px-1.5 text-[12px] whitespace-nowrap text-ink-muted tabular-nums">
      {children}
    </span>
  );
}
