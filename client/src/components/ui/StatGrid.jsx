import { Link } from 'react-router';

const VALUE_TONES = { default: 'text-ink', danger: 'text-danger-text', warning: 'text-warning-text' };

/**
 * Grid of numbers with labels (home widgets, project counts). Each number links to the list it counts,
 * so it can be checked against the records (decision D-11). Tiles have 12px corners and the numbers are in
 * monospace (Stage 5G). The whole tile is the click target (the link
 * stretches over it), with a hover tint and the focus ring around the tile.
 * @param {{ items: { label: string, value: number, to?: string, tone?: 'default'|'danger'|'warning' }[],
 *           columns?: 2|3|4 }} props  `tone` highlights a non-zero value (e.g. overdue in red).
 */
export function StatGrid({ items, columns = 2 }) {
  const cols = { 2: 'grid-cols-2', 3: 'grid-cols-2 sm:grid-cols-3', 4: 'grid-cols-2 sm:grid-cols-4' }[columns];
  return (
    <dl className={`grid ${cols} gap-px overflow-hidden rounded-xl border border-line bg-line`}>
      {items.map(({ label, value, to, tone = 'default' }) => {
        const valueClass = `font-mono text-figure font-semibold tracking-tight ${
          value > 0 ? VALUE_TONES[tone] : 'text-ink'
        }`;
        return (
          <div
            key={label}
            className={`relative bg-surface px-3.5 py-3 transition-colors ${
              to
                ? 'has-[a:hover]:bg-surface-alt has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-primary'
                : ''
            }`}
          >
            <dt className="text-small text-ink-muted">{label}</dt>
            <dd className="mt-0.5">
              {to ? (
                <Link
                  to={to}
                  className={`${valueClass} after:absolute after:inset-0 hover:text-primary focus-visible:outline-none`}
                >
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
