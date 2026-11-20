import { Link } from 'react-router';

const FILLS = {
  neutral: 'bg-teal',
  info: 'bg-fill',
  danger: 'bg-danger',
  warning: 'bg-warning',
  violet: 'bg-grad-violet',
};

/**
 * How a total splits into parts, as one rounded bar with a legend (e.g. open tasks by status). The bar grows in;
 * each legend item has its count and links to the list it counts, so the bar itself is decorative.
 * @param {{ items: { key: string, label: string, value: number, tone: keyof FILLS, to?: string }[], label: string }} props
 */
export function StackedBar({ items, label }) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return (
    <div>
      <div className="op-stack flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
        {total > 0 &&
          items
            .filter((item) => item.value > 0)
            .map((item, i) => (
              <span
                key={item.key}
                className={`op-stack-part h-full first:rounded-l-full last:rounded-r-full ${FILLS[item.tone]}`}
                style={{ flexGrow: item.value, animationDelay: `${i * 90}ms` }}
              />
            ))}
      </div>
      <ul aria-label={label} className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1">
        {items.map((item) => {
          const content = (
            <>
              <span className={`size-2 rounded-full ${FILLS[item.tone]}`} aria-hidden="true" />
              <span className="text-ink-muted">{item.label}</span>
              <span className="font-mono font-semibold text-ink tabular-nums">{item.value}</span>
            </>
          );
          return (
            <li key={item.key}>
              {item.to ? (
                <Link
                  to={item.to}
                  className="inline-flex items-center gap-1.5 rounded-full text-caption transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {content}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-caption">{content}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
