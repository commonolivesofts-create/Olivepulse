import { Columns3, Rows3 } from './symbols.jsx';
import { NavMenu } from '../layout/NavMenu.jsx';
import { buttonClasses } from './buttonStyles.js';
import { Checkbox } from './Checkbox.jsx';
import { Segmented } from './Segmented.jsx';
import { setTableDensity, useTableDensity } from './tableDensity.js';

/**
 * Table tools (Grove, Stage 16C): the row-height switch and the column chooser that sit at the right of a
 * FilterBar. Both only change how a list looks, never what is in it.
 */

/** Comfortable / Compact rows for every table (remembered per browser). */
export function DensityToggle() {
  const density = useTableDensity();
  return (
    <Segmented
      label="Row height"
      value={density}
      onChange={setTableDensity}
      options={[
        { value: 'comfortable', label: 'Comfortable', icon: Rows3 },
        { value: 'compact', label: 'Compact' },
      ]}
    />
  );
}

/**
 * The Columns button: a menu of checkboxes, one per optional column.
 * @param {{ columns: { key: string, label: string, required?: boolean }[], shown: Set<string>,
 *           onChange: (keys: Set<string>) => void }} props
 */
export function ColumnChooser({ columns, shown, onChange }) {
  return (
    <NavMenu
      align="right"
      panelClassName="w-56"
      buttonLabel="Columns"
      buttonClassName={() => buttonClasses({ variant: 'secondary' })}
      label={
        <>
          <Columns3 aria-hidden="true" className="size-4" />
          Columns
        </>
      }
    >
      {() => (
        <fieldset className="flex flex-col gap-1 px-2 py-1">
          <legend className="mb-1 text-overline font-bold tracking-wider text-ink-muted uppercase">Show columns</legend>
          {columns
            .filter((c) => !c.required)
            .map((c) => (
              <Checkbox
                key={c.key}
                label={c.label}
                checked={shown.has(c.key)}
                onChange={(checked) => {
                  const next = new Set(shown);
                  if (checked) next.add(c.key);
                  else next.delete(c.key);
                  onChange(next);
                }}
              />
            ))}
        </fieldset>
      )}
    </NavMenu>
  );
}
