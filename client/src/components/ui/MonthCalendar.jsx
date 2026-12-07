import { ChevronLeft, ChevronRight } from './symbols.jsx';
import { monthGrid } from './calendarGrid.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthTitle = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayTitle = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/**
 * Compact month calendar (Stage 19): month navigation, today ringed, the chosen date filled with the accent, and up
 * to four coloured dots per date for what happens that day. Each date is a button with its full date and what is
 * marked as its name.
 * @param {{ year: number, month: number, today: string, selected: string, onSelect: (date: string) => void,
 *           onMonthChange: (delta: -1 | 1) => void, markers?: Map<string, { color: string, label: string }[]>,
 *           busy?: boolean }} props
 */
export function MonthCalendar({ year, month, today, selected, onSelect, onMonthChange, markers = new Map(), busy }) {
  const cells = monthGrid(year, month);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button type="button" onClick={() => onMonthChange(-1)} aria-label="Previous month" className={navButton}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <span aria-live="polite" className="text-small font-bold text-ink tabular-nums">
          {monthTitle.format(new Date(Date.UTC(year, month - 1, 1)))}
        </span>
        <button type="button" onClick={() => onMonthChange(1)} aria-label="Next month" className={navButton}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className={`grid grid-cols-7 gap-0.5 text-center ${busy ? 'opacity-60' : ''}`} aria-busy={busy || undefined}>
        {WEEKDAYS.map((d) => (
          <span key={d} aria-hidden="true" className="pb-1 text-overline font-semibold text-ink-muted">
            {d}
          </span>
        ))}
        {cells.map((cell) => {
          const marks = markers.get(cell.date) ?? [];
          const isSelected = cell.date === selected;
          const isToday = cell.date === today;
          return (
            <button
              key={cell.date}
              type="button"
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${dayTitle.format(new Date(`${cell.date}T00:00:00Z`))}${marks.length ? `: ${marks.map((m) => m.label).join(', ')}` : ''}`}
              onClick={() => onSelect(cell.date)}
              className={`relative h-[32px] rounded-lg text-caption font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                isSelected
                  ? 'bg-fill text-on-fill'
                  : `${cell.inMonth ? 'text-ink' : 'text-ink-faint'} hover:bg-primary-soft ${
                      isToday ? 'ring-[1.5px] ring-primary ring-inset' : ''
                    }`
              }`}
            >
              {cell.day}
              {marks.length > 0 && (
                <span aria-hidden="true" className="absolute bottom-[3px] left-1/2 flex -translate-x-1/2 gap-0.5">
                  {marks.slice(0, 4).map((m) => (
                    <span
                      key={m.label}
                      className={`size-1 rounded-full ${isSelected ? 'ring-1 ring-surface' : ''}`}
                      style={{ background: m.color }}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const navButton =
  'flex size-[28px] items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors ' +
  'hover:text-ink hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:size-touch';
