/**
 * A thin progress bar in slate-teal on a light track (Stage 5G), e.g. a project's completion. Decorative: the
 * number is always written next to it, so it is hidden from screen readers.
 * @param {{ value: number | null, className?: string }} props  value in percent (0–100); null draws an empty track
 */
export function ProgressBar({ value, className = 'w-24 sm:w-32' }) {
  const width = Math.max(0, Math.min(100, value ?? 0));
  return (
    <span
      aria-hidden="true"
      className={`block h-1.5 shrink-0 overflow-hidden rounded-full bg-surface-alt ${className}`}
    >
      <span
        className="op-grow-x block h-full rounded-full bg-linear-to-r from-teal to-fill"
        style={{ width: `${width}%` }}
      />
    </span>
  );
}
