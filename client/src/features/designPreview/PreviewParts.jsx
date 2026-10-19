import { useId } from 'react';
import { Link } from 'react-router';
import { Moon, Search, Sun } from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { OverdueBadge, TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { formatDue } from '../tasks/taskLabels.js';

/*
 * TEMPORARY — Stage 5G step 1 preview. New pieces in the reference style; in step 2 they become shared
 * components in components/ui (charts, task cards, tags, the Cards/Table switch, illustrations).
 */

/** Pill tag in monospace, like "Oracle SQL" in the reference. */
export function Tag({ children }) {
  return (
    <span className="inline-flex items-center rounded-full border border-line bg-surface-alt px-2.5 py-0.5 font-mono text-[11.5px] whitespace-nowrap text-ink-muted">
      {children}
    </span>
  );
}

/** A few choices as a pill row, e.g. Cards / Table. Real buttons with aria-pressed. */
export function Segmented({ label, options, value, onChange, size = 'md' }) {
  const height = size === 'sm' ? 'h-7 max-sm:h-touch' : 'h-8 max-sm:h-touch';
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-line bg-surface p-1">
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`flex ${height} items-center gap-1.5 rounded-full px-3 text-small font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active ? 'bg-primary-soft text-primary' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {Icon && <Icon size={14} aria-hidden="true" />}
            {optionLabel}
          </button>
        );
      })}
    </div>
  );
}

/** Sun/moon switch in the top bar. */
export function ThemeToggle({ theme, onToggle }) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <Button
      variant="ghost"
      iconOnly
      icon={theme === 'dark' ? Sun : Moon}
      label={`Switch to ${next} theme`}
      onClick={onToggle}
    />
  );
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** Search box in the top bar; opens the command palette. Shows the Ctrl K shortcut. */
export function SearchTrigger({ onOpen, wide = false }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}
      className={`flex h-control items-center gap-2 rounded-full border border-line bg-surface pr-1.5 pl-3 text-ink-muted transition-colors hover:border-line-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:size-touch max-sm:justify-center max-sm:p-0 ${
        wide ? 'sm:w-56' : ''
      }`}
    >
      <Search size={15} aria-hidden="true" />
      <span className="max-sm:sr-only">Search</span>
      <kbd className="ml-auto rounded-full border border-line bg-surface-alt px-1.5 py-0.5 font-mono text-[11px] leading-none text-ink-muted max-sm:hidden">
        {isMac ? '⌘ K' : 'Ctrl K'}
      </kbd>
    </button>
  );
}

/**
 * Bar chart in the reference style: rounded teal bars, the highlighted one in amber, values written above (in
 * monospace) so the numbers can be read without the bars. Each bar links to its report, as TrendBars does today.
 */
export function BarChart({ label, items, highlightKey, max, labelPrefix }) {
  const top = max ?? Math.max(1, ...items.map((item) => item.value ?? 0));
  return (
    <ul aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1.5 sm:gap-2.5">
      {items.map((item, i) => {
        // Only the first and last week are written under the bars (eight dates do not fit); all are read out.
        const edge = i === 0 || i === items.length - 1;
        const highlighted = item.key === highlightKey;
        const shown = item.display ?? (item.value === null ? '—' : String(item.value));
        const height = item.value ? Math.max(4, Math.round((item.value / top) * 100)) : 0;
        const body = (
          <span className="flex flex-col items-center gap-1.5">
            <span
              className={`font-mono text-caption tabular-nums ${highlighted ? 'font-semibold text-primary' : 'text-ink-muted'}`}
            >
              {shown}
            </span>
            <span className="flex h-28 w-full items-end justify-center border-b border-line-strong" aria-hidden="true">
              {height > 0 && (
                <span
                  className={`block w-full max-w-9 rounded-t-md rounded-b-xs transition-[filter] group-hover:brightness-110 ${
                    highlighted ? 'bg-(--color-fill)' : 'bg-(--color-teal)'
                  }`}
                  style={{ height: `${height}%` }}
                />
              )}
              {item.value === 0 && <span className="block h-1 w-full max-w-9 rounded-full bg-line-strong" />}
            </span>
            <span className={edge ? 'font-mono text-[10.5px] whitespace-nowrap text-ink-muted' : 'sr-only'}>
              {labelPrefix && <span className="sr-only">, {labelPrefix} </span>}
              {item.label}
            </span>
          </span>
        );
        return (
          <li key={item.key} className="min-w-0">
            {item.to && item.value !== null ? (
              <Link
                to={item.to}
                className="group block rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Trend line in the reference style: a thin amber line with a soft fill under it. Weeks without data (null)
 * break the line. The numbers are listed for screen readers; the first and last values are shown.
 */
export function TrendLine({ label, items, max = 100 }) {
  const gradientId = useId();
  const width = 300;
  const height = 110;
  const step = items.length > 1 ? width / (items.length - 1) : width;
  const points = items.map((item, i) =>
    item.value === null ? null : [i * step, height - (item.value / max) * (height - 6) - 3],
  );
  const runs = [];
  let run = [];
  for (const point of points) {
    if (point) run.push(point);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  const line = (r) => r.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const known = items.filter((item) => item.value !== null);
  const last = known.at(-1);

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="sr-only">{label}</figcaption>
      <ul className="sr-only">
        {items.map((item) => (
          <li key={item.key}>
            {item.display ?? '—'}, week of {item.label}
          </li>
        ))}
      </ul>
      <div className="relative h-28" aria-hidden="true">
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="size-full overflow-visible">
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: 'var(--color-fill)', stopOpacity: 0.28 }} />
              <stop offset="100%" style={{ stopColor: 'var(--color-fill)', stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {runs.map((r) => (
            <g key={r[0][0]}>
              {r.length > 1 && (
                <path
                  d={`${line(r)} L${r.at(-1)[0].toFixed(1)},${height} L${r[0][0].toFixed(1)},${height} Z`}
                  fill={`url(#${gradientId})`}
                />
              )}
              <path
                d={line(r)}
                fill="none"
                style={{ stroke: 'var(--color-fill)' }}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
          <line
            x1="0"
            x2={width}
            y1={height}
            y2={height}
            style={{ stroke: 'var(--color-line-strong)' }}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div className="flex justify-between font-mono text-[10.5px] text-ink-muted" aria-hidden="true">
        <span>{items[0]?.label}</span>
        {last && (
          <span>
            {last.label} · <span className="font-semibold text-primary">{last.display}</span>
          </span>
        )}
      </div>
    </figure>
  );
}

/** A progress bar: teal fill on a light track, the value in monospace. */
export function ProgressBar({ value, label }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        role="img"
        aria-label={label}
        className="block h-1.5 w-24 overflow-hidden rounded-full bg-surface-alt sm:w-32"
      >
        <span className="block h-full rounded-full bg-(--color-teal)" style={{ width: `${value ?? 0}%` }} />
      </span>
      <span className="w-10 text-right font-mono text-caption text-ink-muted tabular-nums" aria-hidden="true">
        {value === null ? '—' : `${value}%`}
      </span>
    </span>
  );
}

/** Tasks as cards: the same rows and links as the table, for the Cards / Table switch. */
export function TaskCards({ rows }) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((task) => (
        <li key={task.id}>
          <article className="relative flex h-full flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 transition-colors hover:border-line-strong has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-primary">
            <div className="flex items-center justify-between gap-2">
              <CodeChip>{task.taskNo}</CodeChip>
              {task.project && <Tag>{task.project.projectCode}</Tag>}
            </div>
            <h3 className="text-heading leading-snug font-semibold text-ink">
              <Link
                to={`/tasks/${task.id}`}
                className="after:absolute after:inset-0 after:rounded-[14px] hover:text-primary focus-visible:outline-none"
              >
                {task.title}
              </Link>
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <TaskStatusBadge status={task.status} />
              <PriorityBadge value={task.priority} />
              {task.overdue && <OverdueBadge />}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-small">
              <span className="flex min-w-0 items-center gap-2">
                <Avatar name={task.assignee?.displayName} muted={task.assignee?.status === 'INACTIVE'} />
                <span className="truncate text-ink">{task.assignee?.displayName ?? 'Unassigned'}</span>
              </span>
              <span className="shrink-0 font-mono text-caption text-ink-muted">{formatDue(task.dueAt)}</span>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}

const fill = (name) => ({ fill: `var(--color-${name})` });
const stroke = (name) => ({ stroke: `var(--color-${name})` });

/** One "server" node of the illustrations: a rounded box with two text lines and a status dot. */
function Node({ x, y, dot = 'success-text' }) {
  return (
    <g>
      <rect x={x} y={y} width="78" height="42" rx="9" style={{ ...fill('surface-alt'), ...stroke('line-strong') }} />
      <rect x={x + 12} y={y + 13} width="34" height="5" rx="2.5" style={fill('line-strong')} />
      <rect x={x + 12} y={y + 24} width="22" height="4" rx="2" style={fill('line')} />
      <circle cx={x + 64} cy={y + 21} r="3.5" style={fill(dot)} />
    </g>
  );
}

/**
 * Line-and-node illustration for empty states and the sign-in page: four nodes joined by dashed lines to an
 * amber ring in the middle. Decorative (aria-hidden); the text next to it says what it means.
 * @param {{ centre?: 'check' | 'lock', className?: string }} props
 */
export function NodesIllustration({ centre = 'check', className = '' }) {
  return (
    <svg viewBox="0 0 360 220" className={className} aria-hidden="true" fill="none">
      <circle cx="180" cy="110" r="62" style={stroke('line')} strokeWidth="1" />
      {[
        [96, 62],
        [264, 62],
        [96, 158],
        [264, 158],
      ].map(([x2, y2]) => (
        <line
          key={`${x2}-${y2}`}
          x1="180"
          y1="110"
          x2={x2}
          y2={y2}
          style={stroke('line-strong')}
          strokeDasharray="3 5"
          strokeWidth="1.25"
        />
      ))}
      <Node x={18} y={41} />
      <Node x={264} y={41} />
      <Node x={18} y={137} dot="ink-muted" />
      <Node x={264} y={137} />
      <circle cx="121" cy="76" r="4.5" style={fill('fill')} />
      <circle cx="180" cy="110" r="34" style={{ ...fill('surface'), ...stroke('fill') }} strokeWidth="1.5" />
      {centre === 'lock' ? (
        <g style={fill('fill')}>
          <path
            d="M171 107v-6a9 9 0 0 1 18 0v6"
            fill="none"
            style={stroke('fill')}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <rect x="166" y="106" width="28" height="21" rx="4" />
        </g>
      ) : (
        <path
          d="M167 110l9 9 17-18"
          style={stroke('fill')}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
