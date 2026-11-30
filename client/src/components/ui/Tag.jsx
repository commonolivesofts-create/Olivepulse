/**
 * A neutral pill in monospace for a short label such as a project code (PRJ-0001), like "Oracle SQL" in the
 * reference. For a status use Badge (it has colours); for a record number use CodeChip.
 */
export function Tag({ children }) {
  return (
    <span className="inline-flex items-center rounded-full border border-line bg-surface-alt px-2 py-px font-mono text-overline leading-4 whitespace-nowrap text-ink-muted">
      {children}
    </span>
  );
}
