import { ChevronLeft, ChevronRight } from './symbols.jsx';
import { Button } from './Button.jsx';

/** The page numbers to show: always the first and last, the current one with a neighbour on each side, and "…". */
function pageWindow(page, lastPage) {
  const pages = new Set([1, lastPage, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= lastPage).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(p - sorted[i - 1] === 2 ? p - 1 : `gap-${p}`);
    out.push(p);
  });
  return out;
}

/**
 * "1–20 of 134", the page numbers and previous/next buttons. When everything fits on one page only the count is
 * shown (disabled arrows would just be noise). On phones only "Page 3 of 7" and the arrows are shown.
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
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-small text-ink-muted"
    >
      <p aria-live="polite" className="text-caption tabular-nums">
        <span className="text-ink">
          {first}–{last}
        </span>{' '}
        of {total}
      </p>
      {lastPage > 1 && (
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            icon={ChevronLeft}
            iconOnly
            label="Previous page"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          />
          <span className="mx-1 font-mono text-caption sm:hidden">
            Page {page} of {lastPage}
          </span>
          <ol className="hidden items-center gap-0.5 sm:flex">
            {pageWindow(page, lastPage).map((p) =>
              typeof p === 'string' ? (
                <li key={p} className="w-6 text-center font-mono text-caption" aria-hidden="true">
                  …
                </li>
              ) : (
                <li key={p}>
                  <button
                    type="button"
                    onClick={() => onPageChange(p)}
                    aria-current={p === page ? 'page' : undefined}
                    aria-label={`Page ${p}`}
                    className={`flex h-[30px] min-w-[30px] items-center justify-center rounded-lg px-2 text-caption font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                      p === page
                        ? 'bg-fill text-on-fill shadow-[0_4px_10px_color-mix(in_srgb,var(--color-fill)_28%,transparent)]'
                        : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
                    }`}
                  >
                    {p}
                  </button>
                </li>
              ),
            )}
          </ol>
          <Button
            variant="ghost"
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
