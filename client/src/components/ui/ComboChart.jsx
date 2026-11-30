import { Link } from 'react-router';

/**
 * Two measures per week in one chart (Home): `bar` values as rounded columns and `line` percentages as a smooth
 * line with dots drawn over them. Bars grow in, the line draws itself, the dots pop in. Each column links to its
 * bar report and each week label (with its percentage) to its line report, so every number can be checked.
 * Bars and labels are named links, so keyboards and screen readers reach every number.
 * @param {{ items: { key: string, label: string, bar: number | null, line: number | null, barTo: string,
 *           lineTo: string }[], barName: string, lineName: string }} props
 */
export function ComboChart({ items, barName, lineName }) {
  const n = items.length;
  const topBar = Math.max(1, ...items.map((i) => i.bar ?? 0));
  // Bars use the lower 75% of the height so the line (0–100%) reads above them.
  const barH = (v) => ((v ?? 0) / topBar) * 75;
  const lineY = (v) => 100 - 8 - (v / 100) * 84;
  const pts = items.map((it, i) =>
    it.line === null || it.line === undefined ? null : [((i + 0.5) / n) * 100, lineY(it.line)],
  );
  const known = pts.filter(Boolean);
  let d = '';
  known.forEach(([x, y], k) => {
    if (k === 0) d = `M${x},${y}`;
    else {
      const [px, py] = known[k - 1];
      const mx = (px + x) / 2;
      d += ` C${mx},${py} ${mx},${y} ${x},${y}`;
    }
  });

  return (
    <figure className="m-0">
      <div className="relative h-52">
        {/* Guide lines at 0, 50 and 100% */}
        {[8, 50, 92].map((y) => (
          <span
            key={y}
            aria-hidden="true"
            className="absolute inset-x-0 border-t border-dashed border-line"
            style={{ top: `${y}%` }}
          />
        ))}
        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
          {items.map((it, i) => (
            <Link
              key={it.key}
              to={it.barTo}
              aria-label={`${barName}, week of ${it.label}: ${it.bar ?? 0}`}
              className="group flex h-full items-end justify-center rounded-md px-[18%] focus-visible:outline-2 focus-visible:outline-primary"
              title={`${barName}: ${it.bar ?? 0}`}
            >
              <span
                className={`op-combo-bar relative w-full max-w-9 rounded-t-lg ${i === n - 1 ? 'op-combo-bar-now' : ''}`}
                style={{ height: `${Math.max(2, barH(it.bar))}%`, animationDelay: `${i * 50}ms` }}
              >
                <span className="absolute -top-5 left-1/2 -translate-x-1/2 font-mono text-[11px] text-ink-muted opacity-0 transition-opacity group-hover:opacity-100">
                  {it.bar ?? 0}
                </span>
              </span>
            </Link>
          ))}
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="op-combo-svg pointer-events-none absolute inset-0 size-full overflow-visible"
        >
          <path d={d} fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" className="op-combo-line" />
        </svg>
        {pts.map(
          (p, i) =>
            p && (
              <span
                key={items[i].key}
                aria-hidden="true"
                className={`op-combo-dot pointer-events-none absolute ${i === n - 1 ? 'op-combo-dot-now' : ''}`}
                style={{ left: `${p[0]}%`, top: `${p[1]}%`, animationDelay: `${900 + i * 60}ms` }}
              />
            ),
        )}
      </div>
      <ol className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0,1fr))` }}>
        {items.map((it, i) => (
          <li key={it.key} className="min-w-0 text-center">
            <Link
              to={it.lineTo}
              aria-label={`${lineName}, week of ${it.label}: ${it.line === null || it.line === undefined ? 'no data' : `${it.line}%`}`}
              className={`inline-flex flex-col items-center rounded-md px-1 py-0.5 hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary ${
                i !== 0 && i !== n - 1 ? 'max-sm:[&>span:first-child]:invisible' : ''
              }`}
            >
              <span className="text-overline whitespace-nowrap text-ink-muted">{it.label}</span>{' '}
              {/* The space keeps "16 Nov 0%" as two words, so the visible text matches the name (WCAG 2.5.3). */}
              <span className={`font-mono text-caption font-semibold ${i === n - 1 ? 'text-primary' : 'text-ink'}`}>
                {it.line === null || it.line === undefined ? '—' : `${it.line}%`}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </figure>
  );
}
