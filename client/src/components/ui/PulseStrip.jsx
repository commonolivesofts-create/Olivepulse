/**
 * The pulse strip (Grove signature, Stage 16C): one person's day drawn on a time line. A grey band is the shift,
 * the navy bar is the time worked (amber when late), and a dot marks each punch (red when a punch is missing).
 * The same facts are given as text for screen readers, and as a tooltip.
 *
 * Times are minutes after midnight. The line runs from `dayStart` to `dayEnd` (default 06:00–24:00); an overnight
 * shift can pass `dayEnd` above 1440.
 * @param {{ shiftStart: number, shiftEnd: number, inAt?: number | null, outAt?: number | null, now?: number,
 *           late?: boolean, missingPunch?: boolean, dayStart?: number, dayEnd?: number, className?: string }} props
 *   `now` ends the worked bar while someone is still in (no `outAt`).
 */
export function PulseStrip({
  shiftStart,
  shiftEnd,
  inAt = null,
  outAt = null,
  now,
  late = false,
  missingPunch = false,
  dayStart = 360,
  dayEnd = 1440,
  className = '',
}) {
  const span = dayEnd - dayStart;
  const pct = (m) => `${(Math.min(Math.max(m, dayStart), dayEnd) - dayStart) / (span / 100)}%`;
  const width = (from, to) => `${(Math.max(0, Math.min(to, dayEnd) - Math.max(from, dayStart)) / span) * 100}%`;
  const end = outAt ?? now ?? null;

  const description = [
    `Shift ${clock(shiftStart)} to ${clock(shiftEnd)}`,
    inAt === null ? 'not in' : `in at ${clock(inAt)}${late ? ' (late)' : ''}`,
    outAt !== null ? `out at ${clock(outAt)}` : inAt !== null && 'still in',
    missingPunch && 'a punch is missing',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <span
      className={`relative block h-[18px] min-w-40 ${className}`}
      title={description}
      role="img"
      aria-label={description}
    >
      <span
        className="absolute top-[7px] h-1 rounded-full bg-line-strong"
        style={{ left: pct(shiftStart), width: width(shiftStart, shiftEnd) }}
      />
      {inAt !== null && end !== null && (
        <span
          className={`absolute top-[6px] h-1.5 rounded-full ${late ? 'bg-warning' : 'bg-primary'}`}
          style={{ left: pct(inAt), width: width(inAt, end) }}
        />
      )}
      {[inAt, outAt]
        .filter((m) => m !== null)
        .map((m, i) => (
          <span
            key={i}
            className={`absolute top-[4px] size-2.5 -translate-x-1/2 rounded-full border-2 border-surface ${
              missingPunch ? 'bg-danger' : 'bg-primary'
            }`}
            style={{ left: pct(m) }}
          />
        ))}
    </span>
  );
}

/** 545 → "09:05" */
function clock(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
