import { Link } from 'react-router';

/**
 * A small bar chart for trends (D-86), e.g. 8 weeks of compliance. No chart library: plain bars with the
 * value written above each one, so the numbers can be read without the bars (and by screen readers). Each bar
 * opens the report it comes from. Empty values (null) show "—" and no bar.
 * @param {{ label: string, items: { key: string, label: string, value: number | null, display?: string,
 *           to?: string, description?: string }[], max?: number }} props
 *   `label` names the chart for screen readers; `description` is read out for each bar ("Week of 12 Oct").
 *   `max` fixes the top of the scale (100 for percentages); otherwise the largest value is the top.
 */
export function TrendBars({ label, items, max }) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value ?? 0));
  return (
    <ul aria-label={label} className="grid h-36 auto-cols-fr grid-flow-col items-end gap-1.5 sm:gap-2">
      {items.map((item) => {
        const shown = item.display ?? (item.value === null ? '—' : String(item.value));
        const height = item.value ? Math.max(4, Math.round((item.value / top) * 100)) : 0;
        const bar = (
          <span className="flex h-full flex-col items-center justify-end gap-1">
            <span className="text-[12px] text-ink tabular-nums">{shown}</span>
            <span className="flex h-24 w-full items-end rounded-md border border-line bg-surface-alt">
              {height > 0 && (
                <span
                  className="block w-full rounded-md bg-primary/75 transition-colors group-hover:bg-primary"
                  style={{ height: `${height}%` }}
                />
              )}
            </span>
            <span className="text-[11px] whitespace-nowrap text-ink-muted">{item.label}</span>
          </span>
        );
        const name = `${item.description ?? item.label}: ${shown}`;
        return (
          <li key={item.key} className="h-full min-w-0">
            {item.to && item.value !== null ? (
              <Link
                to={item.to}
                aria-label={name}
                className="group block h-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {bar}
              </Link>
            ) : (
              // Not a link: the visible value and label are the text alternative.
              <span className="block h-full">{bar}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
