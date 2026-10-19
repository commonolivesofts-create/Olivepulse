import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button.jsx';

/**
 * "1–20 of 134" with previous/next buttons. When everything fits on one page only the count is shown
 * (two disabled arrows would just be noise).
 * @param {{ page: number, limit: number, total: number, onPageChange: (page: number) => void }} props
 */
export function Pagination({ page, limit, total, onPageChange }) {
  if (total === 0) return null;
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  const lastPage = Math.max(1, Math.ceil(total / limit));

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between gap-3 px-4 py-2.5 text-small text-ink-muted"
    >
      <p aria-live="polite" className="font-mono text-caption">
        {first}–{last} of {total}
      </p>
      {lastPage > 1 && (
        <div className="flex items-center gap-1.5">
          <span className="mr-1 font-mono text-caption max-sm:sr-only">
            Page {page} of {lastPage}
          </span>
          <Button
            variant="secondary"
            icon={ChevronLeft}
            iconOnly
            label="Previous page"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          />
          <Button
            variant="secondary"
            icon={ChevronRight}
            iconOnly
            label="Next page"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= lastPage}
          />
        </div>
      )}
    </nav>
  );
}
