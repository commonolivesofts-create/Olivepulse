import { Avatar } from './Avatar.jsx';
import { Button } from './Button.jsx';
import { Icon } from './Icon.jsx';

/*
 * Stage 21C — the master-detail pattern of the v2 mockup ("Leave & approvals"): tabs with counts, a list on the left
 * and the chosen item's detail on the right (stacked on narrow screens). Used by the approval pages; every list
 * that has a "look at one, act on it" flow should use it. Docs: docs/architecture/design-system.md.
 */

/** Two panes: the list (narrower) and the detail. */
export function MasterDetail({ list, detail }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <section
        aria-label="List"
        className="op-up flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-line bg-surface shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]"
      >
        {list}
      </section>
      <section
        aria-label="Details"
        aria-live="polite"
        className="op-up min-w-0 rounded-[20px] border border-line bg-surface shadow-[0_14px_34px_-22px_var(--color-glass-shadow)] xl:sticky xl:top-[120px]"
        style={{ animationDelay: '70ms' }}
      >
        {detail}
      </section>
    </div>
  );
}

/**
 * Tabs with counts at the top of the list (buttons with aria-pressed; the list below changes).
 * @param {{ label: string, tabs: { value: string, label: string, count?: number }[], value: string,
 *           onChange: (value: string) => void, actions?: import('react').ReactNode }} props
 */
export function MasterTabs({ label, tabs, value, onChange, actions }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5">
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {tabs.map((t) => {
          const on = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(t.value)}
              className={`flex h-[30px] items-center gap-1.5 rounded-[9px] px-2.5 text-[12.5px] font-semibold transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
                on ? 'bg-ink text-app' : 'text-ink-muted hover:bg-surface-alt hover:text-ink'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span
                  className={`rounded-[5px] px-1.5 py-px font-mono text-[10.5px] tabular-nums ${on ? 'bg-app/15' : 'bg-surface-alt'}`}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * One row of the list: avatar, name, a secondary line and a status on the right. The chosen row has an accent edge
 * and tint. A real button (aria-current marks the chosen one).
 */
export function MasterRow({ name, line, status, statusTone = 'neutral', selected, onSelect, index = 0, avatarName }) {
  const tones = {
    neutral: 'border-neutral-line bg-neutral-soft text-neutral-text',
    warning: 'border-warning-line bg-warning-soft text-warning-text',
    success: 'border-success-line bg-success-soft text-success-text',
    danger: 'border-danger-line bg-danger-soft text-danger-text',
  };
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected || undefined}
        className={`op-up relative flex w-full items-center gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${
          selected ? 'bg-primary-soft' : 'hover:bg-surface-alt'
        }`}
        style={{ animationDelay: `${120 + index * 40}ms` }}
      >
        {selected && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-fill" />}
        <Avatar name={avatarName ?? name} size="md" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-ink">{name}</span>
          <span className="block truncate text-[12px] text-ink-muted">{line}</span>
        </span>
        {status && (
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${tones[statusTone]}`}
          >
            {status}
          </span>
        )}
      </button>
    </li>
  );
}

/** The top of the detail pane: a large avatar, the name (any node, e.g. a link), a secondary line and a pill. */
export function DetailHead({ avatarName, title, line, pill }) {
  return (
    <div className="flex items-start gap-3.5 border-b border-line px-[22px] pt-5 pb-4">
      {avatarName && <Avatar name={avatarName} size="lg" />}
      <div className="min-w-0 flex-1">
        <h2 className="font-heading text-[22px] leading-tight font-bold tracking-[-0.03em] break-words text-ink">
          {title}
        </h2>
        {line && <p className="mt-1 text-[12.5px] text-ink-muted">{line}</p>}
      </div>
      {pill && (
        <span className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[12px] font-medium text-ink-muted">
          {pill}
        </span>
      )}
    </div>
  );
}

/** A row of small stat tiles: label (mono, uppercase) above value. */
export function DetailStats({ items }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map((s) => (
        <div key={s.label} className="rounded-[12px] bg-surface-alt px-3 py-2.5">
          <dt className="font-mono text-[10px] tracking-[0.1em] text-ink-faint uppercase">{s.label}</dt>
          <dd className="mt-1 text-[14px] font-semibold text-ink tabular-nums">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A labelled block in the detail pane (label in mono uppercase, like the mockup's "REASON"). */
export function DetailSection({ label, children }) {
  return (
    <section>
      <h3 className="mb-1.5 font-mono text-[10.5px] font-medium tracking-[0.1em] text-ink-faint uppercase">{label}</h3>
      {children}
    </section>
  );
}

/** "Team in if approved": one bar per day, the share of people still in. Real numbers only. */
export function CoverageBars({ days }) {
  return (
    <ul className="flex flex-col gap-2">
      {days.map((d, i) => (
        <li key={d.label} className="flex items-center gap-3 text-[12.5px]">
          <span className="w-24 shrink-0 font-mono text-ink-muted">{d.label}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
            <span
              className={`op-grow-x block h-full rounded-full ${d.pct < 70 ? 'bg-warning' : 'bg-fill'}`}
              style={{ width: `${d.pct}%`, animationDelay: `${200 + i * 50}ms` }}
            />
          </span>
          <span className="w-11 shrink-0 text-right font-mono text-ink tabular-nums">{d.pct}%</span>
        </li>
      ))}
    </ul>
  );
}

/** A note with an info icon (conflicts, warnings). */
export function DetailNote({ children, tone = 'info' }) {
  return (
    <p
      className={`flex items-start gap-2 rounded-[12px] px-3 py-2.5 text-[12.5px] ${
        tone === 'warning' ? 'bg-warning-soft text-warning-text' : 'bg-info-soft text-info'
      }`}
    >
      <Icon name={tone === 'warning' ? 'warning' : 'info'} size={16} className="mt-px" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The decision bar: Decline (outlined) and the wide Approve (accent, check icon), 46px high like the mockup — or,
 * once decided, a status banner.
 */
export function DecisionBar({
  decided,
  onApprove,
  onDecline,
  busy,
  approveLabel = 'Approve request',
  declineLabel = 'Decline',
}) {
  if (decided) {
    const ok = decided === 'APPROVE';
    return (
      <p
        role="status"
        className={`flex items-center gap-2 rounded-[13px] px-4 py-3 text-[13.5px] font-semibold ${
          ok ? 'bg-success-soft text-success-text' : 'bg-danger-soft text-danger-text'
        }`}
      >
        <Icon name={ok ? 'check_circle' : 'cancel'} size={18} />
        {ok ? 'Approved' : 'Declined'}
      </p>
    );
  }
  return (
    <div className="flex gap-2.5">
      <Button
        variant="secondary"
        className="h-[46px]! flex-1 rounded-[13px]! text-[13.5px]!"
        disabled={busy}
        onClick={onDecline}
      >
        {declineLabel}
      </Button>
      <Button
        icon="check"
        className="h-[46px]! flex-[2] rounded-[13px]! text-[13.5px]!"
        loading={busy}
        onClick={onApprove}
      >
        {approveLabel}
      </Button>
    </div>
  );
}

/** What the detail pane shows before anything is chosen, or when the list is empty. */
export function DetailEmpty({ icon = 'inbox', title, children }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-[14px] bg-surface-alt text-ink-faint">
        <Icon name={icon} size={24} />
      </span>
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {children && <p className="max-w-sm text-small text-ink-muted">{children}</p>}
    </div>
  );
}
