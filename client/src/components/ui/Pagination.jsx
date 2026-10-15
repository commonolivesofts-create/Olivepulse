import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * "1–20 of 134" with previous/next buttons.
 * @param {{ page: number, limit: number, total: number, onPageChange: (page: number) => void }} props
 */
export function Pagination({ page, limit, total, onPageChange }) {
  if (total === 0) return null;
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  const lastPage = Math.max(1, Math.ceil(total / limit));
  const buttonClass =
    'flex size-9 items-center justify-center rounded-md border border-line-strong text-ink hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 px-4 py-3 text-[13px] text-ink-muted"
    >
      <p aria-live="polite">
        {first}–{last} of {total}
      </p>
      <div className="flex gap-1.5">
        <button
          type="button"
          className={buttonClass}
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={buttonClass}
          onClick={() => onPageChange(page + 1)}
          disabled={page >= lastPage}
          aria-label="Next page"
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
