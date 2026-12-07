import { Activity, CalendarClock, Clock3 } from '../../components/ui/symbols.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Pane } from './Board.jsx';

/**
 * Extra widgets of the HR command centre (dashboard redesign, 2026-12-01): the attendance health score, who is away
 * in the next 14 days, and when people arrive. Real data from /hrms/dashboard/month only; the score is a plain,
 * explained formula (no hidden model).
 */

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const shortDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });

/* ---------------- Attendance health score ---------------- */

/**
 * 0–100: 60% attendance rate + 30% punctuality (present days without coming in late) + 10% review backlog cleared
 * (working days not waiting for review). Shown with its three parts so the number is explained.
 */
function healthScore(data) {
  const t = data.totals;
  if (!t.workingDays) return null;
  const attendance = (t.present / t.workingDays) * 100;
  const punctuality = t.present ? Math.max(0, (1 - t.lateDays / t.present) * 100) : 0;
  const cleared = Math.max(0, (1 - t.review / t.workingDays) * 100);
  return {
    score: Math.round(attendance * 0.6 + punctuality * 0.3 + cleared * 0.1),
    parts: [
      { label: 'Attendance', weight: '60%', value: Math.round(attendance) },
      { label: 'Punctuality', weight: '30%', value: Math.round(punctuality) },
      { label: 'Reviews cleared', weight: '10%', value: Math.round(cleared) },
    ],
  };
}

function Gauge({ value }) {
  // A half circle: 0 on the left, 100 on the right. Colours are theme tokens.
  const r = 70;
  const length = Math.PI * r;
  const filled = value == null ? 0 : (Math.max(0, Math.min(100, value)) / 100) * length;
  const tone =
    value == null ? 'stroke-line' : value >= 85 ? 'stroke-success' : value >= 70 ? 'stroke-warning' : 'stroke-danger';
  return (
    <svg
      viewBox="0 0 180 100"
      className="w-full max-w-[220px]"
      role="img"
      aria-label={`Health score ${value ?? 'not available'} of 100`}
    >
      <path
        d="M 20 90 A 70 70 0 0 1 160 90"
        fill="none"
        className="stroke-line"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <path
        d="M 20 90 A 70 70 0 0 1 160 90"
        fill="none"
        className={`${tone} transition-[stroke-dasharray] duration-700 motion-reduce:transition-none`}
        strokeWidth="14"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${length}`}
      />
      <text x="90" y="78" textAnchor="middle" className="fill-ink font-mono text-[30px] font-semibold">
        {value ?? '—'}
      </text>
      <text x="90" y="96" textAnchor="middle" className="fill-ink-muted text-[10px]">
        of 100
      </text>
    </svg>
  );
}

export function HealthPane({ data }) {
  const h = healthScore(data);
  const label =
    h == null ? 'No working days yet' : h.score >= 85 ? 'Healthy' : h.score >= 70 ? 'Needs attention' : 'At risk';
  const tone = h == null ? 'neutral' : h.score >= 85 ? 'success' : h.score >= 70 ? 'warning' : 'danger';
  return (
    <Pane title="Attendance health" description="One score for the month" icon={Activity}>
      <div className="flex flex-col items-center">
        <Gauge value={h?.score ?? null} />
        <Badge tone={tone}>{label}</Badge>
      </div>
      {h && (
        <ul className="mt-3 flex flex-col gap-1.5 text-small">
          {h.parts.map((p) => (
            <li key={p.label} className="flex items-center gap-2">
              <span className="w-28 text-ink-muted">
                {p.label} <span className="text-overline">({p.weight})</span>
              </span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
                <span className="block h-full rounded-full bg-fill" style={{ width: `${p.value}%` }} />
              </span>
              <span className="w-10 text-right font-mono font-semibold text-ink tabular-nums">{p.value}%</span>
            </li>
          ))}
        </ul>
      )}
    </Pane>
  );
}

/* ---------------- Who is away (next 14 days) ---------------- */

export function AwayPane({ data, onDay }) {
  const max = Math.max(1, ...data.upcoming.map((u) => u.leave.length));
  const total = new Set(data.upcoming.flatMap((u) => u.leave)).size;
  return (
    <Pane
      title="Who's away"
      description={`Next 14 days · ${total} ${total === 1 ? 'person' : 'people'} on approved leave`}
      icon={CalendarClock}
    >
      <div className="grid grid-cols-7 gap-1">
        {data.upcoming.map((u) => {
          const weekend = [0, 6].includes(new Date(`${u.date}T00:00:00Z`).getUTCDay());
          return (
            <button
              key={u.date}
              type="button"
              disabled={u.leave.length === 0}
              onClick={() => onDay(u.date, u.leave, u.holiday)}
              aria-label={`${u.date}: ${u.leave.length} on leave${u.holiday ? `, holiday ${u.holiday}` : ''}`}
              title={u.holiday ?? undefined}
              className={`flex h-[72px] flex-col items-center justify-between rounded-lg border px-0.5 py-1 text-caption transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default ${
                u.holiday
                  ? 'border-success-line bg-success-soft'
                  : weekend
                    ? 'border-line bg-surface-alt'
                    : 'border-line'
              }`}
            >
              <span className="text-ink-muted">{shortDay.format(new Date(`${u.date}T00:00:00Z`))}</span>
              <span className="font-semibold text-ink tabular-nums">{Number(u.date.slice(8, 10))}</span>
              <span className="flex h-3 w-full items-end justify-center" aria-hidden="true">
                {u.leave.length > 0 && (
                  <span
                    className="w-3/5 rounded-sm bg-grad-violet"
                    style={{ height: `${Math.max(25, (u.leave.length / max) * 100)}%` }}
                  />
                )}
              </span>
              <span className="font-mono text-overline text-ink-muted tabular-nums">{u.leave.length || '·'}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Badge tone="success">Holiday</Badge>
        <Badge>Weekend</Badge>
        <span className="text-caption text-ink-muted">Bars = people on leave · click a day for names</span>
      </div>
    </Pane>
  );
}

/* ---------------- Arrival times ---------------- */

const LEVELS = [
  'bg-fill/10 text-ink',
  'bg-fill/25 text-ink',
  'bg-fill/45 text-ink',
  'bg-fill/70 text-on-fill',
  'bg-fill/90 text-on-fill',
];

/** Weekday × hour of the first punch-in this month: when people actually arrive. */
export function ArrivalsPane({ arrivals }) {
  const entries = Object.entries(arrivals).map(([k, n]) => {
    const [w, h] = k.split('|').map(Number);
    return { w, h, n };
  });
  const hours = entries.length
    ? Array.from(
        { length: Math.min(8, Math.max(...entries.map((e) => e.h)) - Math.min(...entries.map((e) => e.h)) + 1) },
        (_, i) => Math.min(...entries.map((e) => e.h)) + i,
      )
    : [];
  const max = Math.max(1, ...entries.map((e) => e.n));
  const count = (w, h) => entries.find((e) => e.w === w && e.h === h)?.n ?? 0;
  const busiest = entries.sort((a, b) => b.n - a.n)[0];
  return (
    <Pane
      title="Arrival times"
      description={
        busiest ? `Busiest: ${WEEKDAYS[busiest.w]} ${String(busiest.h).padStart(2, '0')}:00` : 'First punch-in per day'
      }
      icon={Clock3}
    >
      {hours.length === 0 ? (
        <p className="text-small text-ink-muted">No punch-ins this month yet.</p>
      ) : (
        <>
          <div
            className="grid gap-1 text-center"
            style={{ gridTemplateColumns: `2.5rem repeat(${hours.length}, minmax(0, 1fr))` }}
          >
            <span />
            {hours.map((h) => (
              <span key={h} className="font-mono text-overline text-ink-muted tabular-nums">
                {String(h).padStart(2, '0')}
              </span>
            ))}
            {WEEKDAYS.map((name, w) => (
              <Row key={name} name={name} hours={hours} value={(h) => count(w, h)} max={max} />
            ))}
          </div>
          <p className="mt-2 text-caption text-ink-muted">Darker = more people arrived in that hour.</p>
        </>
      )}
    </Pane>
  );
}

function Row({ name, hours, value, max }) {
  return (
    <>
      <span className="text-left text-caption text-ink-muted">{name}</span>
      {hours.map((h) => {
        const n = value(h);
        const level = n === 0 ? null : LEVELS[Math.min(LEVELS.length - 1, Math.floor((n / max) * LEVELS.length))];
        return (
          <span
            key={h}
            title={`${name} ${String(h).padStart(2, '0')}:00 – ${n} arrival${n === 1 ? '' : 's'}`}
            className={`flex h-6 items-center justify-center rounded font-mono text-overline tabular-nums ${level ?? 'bg-surface-alt text-ink-muted'}`}
          >
            {n || ''}
          </span>
        );
      })}
    </>
  );
}
