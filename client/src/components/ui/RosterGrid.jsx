import { Link } from 'react-router';
import { Avatar } from './Avatar.jsx';
import { Button } from './Button.jsx';
import { ROSTER_KINDS } from './rosterKinds.js';

/*
 * Stage 21D — the roster grid of the v2 mockup ("Roster & attendance"): people × days, cells coloured by kind, a
 * Coverage row, a legend and ‹ › navigation in the title. Used by the attendance month, leave calendar and team
 * schedule. A real <table> (row and column headers) that scrolls sideways inside its card; the person column stays.
 * Docs: docs/architecture/design-system.md.
 */

const WEEKDAY = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const weekdayOf = (date) => {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};
const COLS = (n) => ({ gridTemplateColumns: `190px repeat(${n}, minmax(46px, 1fr))` });

/**
 * @param {{
 *   title: string, subtitle?: string, onPrev?: () => void, onNext?: () => void, prevLabel?: string, nextLabel?: string,
 *   legend?: (keyof ROSTER_KINDS)[], dates: string[], today?: string,
 *   rows: { id: number|string, name: string, sub?: string, cells: { date: string, kind: keyof ROSTER_KINDS,
 *     text?: string, label: string, to?: string, flag?: boolean }[] }[],
 *   coverage?: { date: string, text: string, tone?: 'ok'|'warning'|'danger'|'muted' }[], coverageLabel?: string,
 *   caption: string, footer?: import('react').ReactNode, actions?: import('react').ReactNode
 * }} props
 */
export function RosterGrid({
  title,
  subtitle,
  onPrev,
  onNext,
  prevLabel = 'Previous month',
  nextLabel = 'Next month',
  legend = [],
  dates,
  today,
  rows,
  coverage,
  coverageLabel = 'Coverage',
  caption,
  footer,
  actions,
}) {
  const toneClass = {
    ok: 'text-ink-muted',
    muted: 'text-ink-faint',
    warning: 'text-warning-text',
    danger: 'text-danger-text',
  };
  return (
    <section className="op-up rounded-[20px] border border-line bg-surface px-[22px] pt-5 pb-5 shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]">
      <div className="mb-[18px] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {onPrev && <Button variant="secondary" icon="chevron_left" iconOnly label={prevLabel} onClick={onPrev} />}
          <div>
            <h2 className="font-sans text-[15px] font-semibold tracking-normal text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[12.5px] text-ink-muted">{subtitle}</p>}
          </div>
          {onNext && <Button variant="secondary" icon="chevron_right" iconOnly label={nextLabel} onClick={onNext} />}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {legend.length > 0 && (
            <ul className="flex flex-wrap gap-3" aria-label="Legend">
              {legend.map((k) => (
                <li key={k} className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-muted">
                  <span aria-hidden="true" className={`size-3 rounded-[4px] border-[1.5px] ${ROSTER_KINDS[k].cell}`} />
                  {ROSTER_KINDS[k].label}
                </li>
              ))}
            </ul>
          )}
          {actions}
        </div>
      </div>
      {/* Focusable, so the grid can be scrolled sideways with the keyboard when it has no links (WCAG 2.1.1). */}
      <div
        className="overflow-x-auto pb-1 focus-visible:outline-2 focus-visible:outline-primary"
        tabIndex={0}
        role="region"
        aria-label={caption}
      >
        <table className="w-full min-w-max border-separate border-spacing-[5px] [&_td]:p-0 [&_th]:p-0">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-[190px] min-w-[190px] bg-surface text-left">
                <span className="sr-only">Person</span>
              </th>
              {dates.map((date) => {
                const wd = weekdayOf(date);
                const isToday = date === today;
                return (
                  <th key={date} scope="col" className="min-w-[46px]">
                    <span
                      className={`flex flex-col items-center rounded-[10px] py-[7px] ${
                        isToday ? 'bg-fill text-on-fill' : wd >= 6 ? 'text-ink-faint' : 'text-ink'
                      }`}
                    >
                      <span className="font-mono text-[9.5px] leading-none font-medium tracking-[0.08em]">
                        {WEEKDAY[wd - 1]}
                      </span>
                      <span className="mt-[5px] text-[14px] leading-none font-semibold tabular-nums">
                        {Number(date.slice(8))}
                      </span>
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={row.id} className="op-up" style={{ animationDelay: `${120 + Math.min(r, 20) * 45}ms` }}>
                <th scope="row" className="sticky left-0 z-10 bg-surface pr-2 text-left font-normal">
                  <span className="flex min-w-0 items-center gap-[9px]">
                    <Avatar name={row.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{row.name}</span>
                      {row.sub && (
                        <span className="block truncate font-mono text-[10.5px] text-ink-faint">{row.sub}</span>
                      )}
                    </span>
                  </span>
                </th>
                {row.cells.map((cell) => (
                  <td key={cell.date}>
                    <Cell cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {coverage && (
            <tfoot>
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-t border-line bg-surface pt-2 text-left text-[12px] font-medium text-ink-muted"
                >
                  {coverageLabel}
                </th>
                {coverage.map((c) => (
                  <td
                    key={c.date}
                    className={`border-t border-line pt-2 text-center font-mono text-[11px] font-medium tabular-nums ${toneClass[c.tone ?? 'ok']}`}
                  >
                    {c.text}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {footer && <div className="mt-3 text-small text-ink-muted">{footer}</div>}
    </section>
  );
}

function Cell({ cell }) {
  const look = ROSTER_KINDS[cell.kind] ?? ROSTER_KINDS.none;
  const className = `flex h-[34px] items-center justify-center rounded-[8px] border-[1.5px] font-mono text-[10px] leading-none font-medium whitespace-nowrap transition-transform duration-200 ${look.cell} ${
    cell.flag ? 'underline decoration-2 underline-offset-2' : ''
  }`;
  if (cell.to) {
    return (
      <Link
        to={cell.to}
        aria-label={cell.label}
        title={cell.label}
        className={`${className} hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary motion-reduce:hover:scale-100`}
      >
        <span aria-hidden="true">{cell.text}</span>
      </Link>
    );
  }
  return (
    <span className={className} title={cell.label}>
      <span aria-hidden="true">{cell.text}</span>
      <span className="sr-only">{cell.label}</span>
    </span>
  );
}
