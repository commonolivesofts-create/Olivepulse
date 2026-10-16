import { Link } from 'react-router';

const VALUE_TONES = { default: 'text-ink', danger: 'text-danger-text', warning: 'text-warning-text' };

/**
 * Grid of numbers with labels (home widgets, project counts). Each number links to the list it counts,
 * so it can be checked against the records (decision D-11).
 * @param {{ items: { label: string, value: number, to?: string, tone?: 'default'|'danger'|'warning' }[],
 *           columns?: 2|3|4 }} props  `tone` highlights a non-zero value (e.g. overdue in red).
 */
export function StatGrid({ items, columns = 2 }) {
  const cols = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4' }[columns];
  return (
    <dl className={`grid ${cols} gap-px overflow-hidden rounded-lg border border-line bg-line`}>
      {items.map(({ label, value, to, tone = 'default' }) => {
        const valueClass = `font-heading text-[22px] leading-tight font-semibold tabular-nums ${
          value > 0 ? VALUE_TONES[tone] : 'text-ink'
        }`;
        return (
          <div key={label} className="bg-surface px-3 py-3">
            <dt className="text-[13px] text-ink-muted">{label}</dt>
            <dd>
              {to ? (
                <Link to={to} className={`${valueClass} hover:text-primary hover:underline`}>
                  {value}
                </Link>
              ) : (
                <span className={valueClass}>{value}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
