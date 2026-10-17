import { Link } from 'react-router';

/**
 * A small bar chart for trends (D-86), e.g. 8 weeks of compliance. No chart library: plain bars with the
 * value written above each one, so the numbers can be read without the bars (and by screen readers). Each bar
 * opens the report it comes from. Empty values (null) show "—" and no bar.
 * @param {{ label: string, items: { key: string, label: string, value: number | null, display?: string,
 *           to?: string }[], max?: number, labelPrefix?: string }} props
 *   `label` names the chart for screen readers. `labelPrefix` is read out before each bar's label, but not
 *   shown ("Week of" → "85%, week of 12 Oct"). Each bar's name is made from its visible text, so what people
 *   see is what voice control and screen readers use (WCAG 2.5.3, 5D-2).
 *   `max` fixes the top of the scale (100 for percentages); otherwise the largest value is the top.
 */
export function TrendBars({ label, items, max, labelPrefix }) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value ?? 0));
  return (
    <ul aria-label={label} className="grid h-36 auto-cols-fr grid-flow-col items-end gap-1.5 sm:gap-2">
      {items.map((item) => {
        const shown = item.display ?? (item.value === null ? '—' : String(item.value));
        const height = item.value ? Math.max(4, Math.round((item.value / top) * 100)) : 0;
        const bar = (
          <span className="flex h-full flex-col items-center justify-end gap-1">
            <span className="text-caption text-ink tabular-nums">{shown}</span>
            <span
              className="flex h-24 w-full items-end rounded-md border border-line bg-surface-alt"
              aria-hidden="true"
            >
              {height > 0 && (
                <span
                  className="block w-full rounded-md bg-primary/75 transition-colors group-hover:bg-primary"
                  style={{ height: `${height}%` }}
                />
              )}
            </span>
            <span className="text-overline whitespace-nowrap text-ink-muted">
              {labelPrefix && <span className="sr-only">, {labelPrefix}</span>}
              {labelPrefix && ' '}
              {item.label}
            </span>
          </span>
        );
        return (
          <li key={item.key} className="h-full min-w-0">
            {item.to && item.value !== null ? (
              <Link
                to={item.to}
                className="group block h-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {bar}
              </Link>
            ) : (
              <span className="block h-full">{bar}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
