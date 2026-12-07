import { useId } from 'react';
import { Building2 } from '../../components/ui/symbols.jsx';
import { SelectMenu } from '../../components/ui/SelectMenu.jsx';
import { useHeaderEntitySwitch } from './useActiveEntity.js';

/** A small tile with the entity's code letters, the same in the button and in the list. */
function EntityTile({ code, active = false }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-[26px] shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-bold ${
        active ? 'bg-fill text-on-fill' : 'border border-primary/15 bg-primary-soft text-primary'
      }`}
    >
      {String(code).slice(0, 3).toUpperCase()}
    </span>
  );
}

/**
 * The active-entity selector of HRMS pages (spreadsheet row 4). Stage 18I: a rounded button with a building tile,
 * the entity name and its code chip; the list shows each entity with its code tile, name and code, and a check on
 * the current one (SelectMenu: keyboard and screen readers as any dropdown). With one entity it just names it.
 * 2026-12-02: the same switch sits in the Attendance & HR header for the whole app (`inHeader`); while it is there,
 * a page's own copy is hidden from 1024px (one switch, not two) and stays on phones, where the header has no room.
 * @param {{ context: { entities: { id: number, code: string, name: string }[] }, entityId: string,
 *           onChange: (id: string) => void, inHeader?: boolean }} props
 */
export function EntitySwitcher({ context, entityId, onChange, inHeader = false }) {
  const id = useId();
  const headerShows = useHeaderEntitySwitch();
  const hide = !inHeader && headerShows ? 'lg:hidden' : '';
  if (!context || context.entities.length === 0) return null;
  if (context.entities.length === 1) {
    const [only] = context.entities;
    return (
      <span
        className={`inline-flex h-control items-center gap-2 rounded-xl border border-line bg-surface px-2 text-small ${hide}`}
      >
        <Building2 className="size-4 text-primary" aria-hidden="true" />
        <span className="font-semibold text-ink">{only.name}</span>
        <span className="rounded-md bg-surface-alt px-1.5 font-mono text-caption text-ink-muted">{only.code}</span>
      </span>
    );
  }
  const options = context.entities.map((e) => ({ value: String(e.id), label: e.name, code: e.code }));
  return (
    <div className={hide}>
      <label htmlFor={id} className="sr-only">
        {inHeader ? 'Entity for all Attendance & HR pages' : 'Entity'}
      </label>
      <SelectMenu
        id={id}
        value={entityId}
        onChange={(event) => onChange(event.target.value)}
        options={options}
        align="right"
        className="h-control min-w-[13rem] rounded-xl border border-line bg-surface pl-1.5 text-small shadow-[0_1px_2px_var(--color-glass-shadow)] transition-colors hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:h-touch"
        renderValue={(option) => (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex size-[24px] shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
              <Building2 className="size-3.5" aria-hidden="true" />
            </span>
            <span className="truncate font-semibold text-ink">{option.label}</span>
            <span className="shrink-0 rounded-md bg-surface-alt px-1.5 font-mono text-caption text-ink-muted">
              {option.code}
            </span>
          </span>
        )}
        renderOption={(option, { selected }) => (
          <span className="flex min-w-0 flex-1 items-center gap-2.5">
            <EntityTile code={option.code} active={selected} />
            <span className="min-w-0">
              <span className="block truncate">{option.label}</span>
              <span className="block font-mono text-caption font-normal text-ink-muted">{option.code}</span>
            </span>
          </span>
        )}
      />
    </div>
  );
}
