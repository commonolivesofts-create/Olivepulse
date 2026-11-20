import { Link } from 'react-router';

const PLOT = 100; // SVG units of the plot area (stretched to the column)

/** The y position (0 = top) of a value in the plot, leaving room for the dot at the top and bottom. */
const yOf = (value, top) => PLOT - 6 - (value / top) * (PLOT - 12);

/**
 * One week's piece of the trend line: from halfway to the previous week, through this week, to halfway to the
 * next week. Side by side (no gap between the columns) the pieces join into one line with a soft fill under it.
 * A week without a value (null) has no piece, so the line breaks there.
 */
function LinePiece({ prev, value, next, top }) {
  const y = yOf(value, top);
  const left = prev === null || prev === undefined ? null : (yOf(prev, top) + y) / 2;
  const right = next === null || next === undefined ? null : (yOf(next, top) + y) / 2;
  const points = [left !== null && `0,${left}`, `50,${y}`, right !== null && `100,${right}`].filter(Boolean);
  const startX = left !== null ? 0 : 50;
  const endX = right !== null ? 100 : 50;
  return (
    <svg
      viewBox={`0 0 100 ${PLOT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="op-fade absolute inset-0 size-full overflow-visible"
    >
      {points.length > 1 && (
        <polygon points={`${startX},${PLOT} ${points.join(' ')} ${endX},${PLOT}`} className="fill-fill/15" />
      )}
      {points.length > 1 && (
        <polyline
          points={points.join(' ')}
          fill="none"
          className="stroke-fill"
          strokeWidth="2"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

/**
 * A small chart for trends (D-86, Stage 5G), e.g. 8 weeks of compliance. No chart library. In the reference style:
 * `bars` — rounded slate-teal bars with the highlighted week (by default the last one) in blue;
 * `line` — a thin blue line with a soft fill and a dot for each week.
 * Both write the value above each week (so the numbers can be read without the drawing, also by screen readers)
 * and each week opens the report it comes from. Empty values (null) show "—" and no bar or dot; 0 gets a small mark.
 * @param {{ label: string, items: { key: string, label: string, value: number | null, display?: string,
 *           to?: string }[], max?: number, labelPrefix?: string, variant?: 'bars'|'line', highlightKey?: string }} props
 *   `label` names the chart for screen readers. `labelPrefix` is read out before each week's label, but not
 *   shown ("Week of" → "85%, week of 12 Oct"). Each week's name is made from its visible text, so what people
 *   see is what voice control and screen readers use (WCAG 2.5.3, 5D-2).
 *   `max` fixes the top of the scale (100 for percentages); otherwise the largest value is the top.
 *   `highlightKey` picks the blue week; by default the last week with a value.
 */
export function TrendBars({ label, items, max, labelPrefix, variant = 'bars', highlightKey }) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value ?? 0));
  const highlight = highlightKey ?? items.findLast((item) => item.value !== null)?.key;
  const line = variant === 'line';
  return (
    <ul
      aria-label={label}
      className={`grid h-40 auto-cols-fr grid-flow-col items-end ${line ? '' : 'gap-1.5 sm:gap-2.5'}`}
    >
      {items.map((item, i) => {
        const shown = item.display ?? (item.value === null ? '—' : String(item.value));
        const highlighted = item.key === highlight;
        const height = item.value ? Math.max(4, Math.round((item.value / top) * 100)) : 0;
        const plot = line ? (
          <span className="relative block h-24 w-full border-b border-line-strong" aria-hidden="true">
            {item.value !== null && (
              <>
                <LinePiece prev={items[i - 1]?.value} value={item.value} next={items[i + 1]?.value} top={top} />
                <span
                  className={`op-pop absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fill transition-transform group-hover:scale-125 ${
                    highlighted ? 'size-3 bg-fill' : 'size-2.5 bg-surface'
                  }`}
                  style={{ top: `${yOf(item.value, top)}%` }}
                />
              </>
            )}
          </span>
        ) : (
          <span className="flex h-24 w-full items-end justify-center border-b border-line-strong" aria-hidden="true">
            {height > 0 && (
              <span
                className={`op-grow-y block w-full max-w-10 rounded-t-md transition-[filter] group-hover:brightness-110 ${
                  highlighted ? 'bg-fill' : 'bg-teal'
                }`}
                style={{ height: `${height}%` }}
              />
            )}
            {/* A zero gets a small mark, so a zero week does not look like a week without data. */}
            {item.value === 0 && <span className="block h-1 w-full max-w-10 rounded-full bg-line-strong" />}
          </span>
        );
        const week = (
          <span className="flex h-full flex-col items-center justify-end gap-1.5">
            <span
              className={`font-mono text-caption tabular-nums ${highlighted ? 'font-semibold text-primary' : 'text-ink-muted'}`}
            >
              {shown}
            </span>
            {plot}
            {/* On phones eight dates do not fit: only the first and last are shown; all are read out. The outer
                line keeps its height, so every week's value and drawing stay level. */}
            <span className="block h-4 text-overline leading-4 whitespace-nowrap text-ink-muted">
              <span className={i === 0 || i === items.length - 1 ? '' : 'max-sm:sr-only'}>
                {labelPrefix && <span className="sr-only">, {labelPrefix}</span>}
                {labelPrefix && ' '}
                {item.label}
              </span>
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
                {week}
              </Link>
            ) : (
              <span className="block h-full">{week}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
