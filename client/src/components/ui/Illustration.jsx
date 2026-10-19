/** One "record" node: a rounded box with two text lines and a status dot. */
function Node({ x, y, dot = 'fill-success' }) {
  return (
    <g>
      <rect x={x} y={y} width="78" height="42" rx="10" className="fill-surface-alt stroke-line-strong" />
      <rect x={x + 12} y={y + 13} width="34" height="5" rx="2.5" className="fill-line-strong" />
      <rect x={x + 12} y={y + 24} width="22" height="4" rx="2" className="fill-line" />
      <circle cx={x + 64} cy={y + 21} r="3.5" className={dot} />
    </g>
  );
}

const NODES = [
  [18, 41],
  [264, 41],
  [18, 137],
  [264, 137],
];

/**
 * Line-and-node illustration in the reference style (Stage 5G, Amendment 7.2-B): four record nodes joined by dashed
 * lines to an amber ring with the page's icon in the middle. For empty states, error pages and the sign-in pages.
 * Decorative (hidden from screen readers): the text next to it always says what it means.
 * @param {{ icon?: import('react').ElementType, iconSize?: number, className?: string }} props
 *   className sets the width (default w-56); iconSize suits it (20px at w-56, about 26px at w-80).
 */
export function Illustration({ icon: Icon, iconSize = 20, className = 'w-56' }) {
  return (
    <div className={`relative shrink-0 ${className}`} aria-hidden="true">
      <svg viewBox="0 0 360 220" className="block h-auto w-full" fill="none">
        <circle cx="180" cy="110" r="64" className="stroke-line" />
        {NODES.map(([x, y]) => (
          <line
            key={`${x}-${y}`}
            x1="180"
            y1="110"
            x2={x < 180 ? x + 78 : x}
            y2={y + 21}
            className="stroke-line-strong"
            strokeDasharray="3 5"
            strokeWidth="1.25"
          />
        ))}
        {NODES.map(([x, y], i) => (
          <Node key={`${x}-${y}`} x={x} y={y} dot={i === 2 ? 'fill-ink-muted' : 'fill-success'} />
        ))}
        <circle cx="128" cy="80" r="4.5" className="fill-fill" />
        <circle cx="180" cy="110" r="34" className="fill-surface stroke-fill" strokeWidth="1.5" />
      </svg>
      {Icon && (
        <span className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 text-primary">
          <Icon size={iconSize} />
        </span>
      )}
    </div>
  );
}
