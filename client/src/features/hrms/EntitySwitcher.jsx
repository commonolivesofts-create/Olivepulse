import { Building2 } from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { ICON } from '../../components/ui/iconSizes.js';

/**
 * The active-entity selector of HRMS pages (spreadsheet row 4). With one entity it just names it, so the current
 * entity is always shown clearly.
 * @param {{ context: { entities: { id: number, code: string, name: string }[] }, entityId: string,
 *           onChange: (id: string) => void }} props
 */
export function EntitySwitcher({ context, entityId, onChange }) {
  if (!context || context.entities.length === 0) return null;
  if (context.entities.length === 1) {
    const [only] = context.entities;
    return (
      <span className="inline-flex items-center gap-2 text-small text-ink-muted">
        <Building2 size={ICON.inline} aria-hidden="true" />
        <span className="font-medium text-ink">{only.name}</span>
        <Badge>{only.code}</Badge>
      </span>
    );
  }
  return (
    <FilterSelect
      label="Entity"
      value={entityId}
      onChange={onChange}
      options={context.entities.map((e) => ({ value: String(e.id), label: `${e.name} (${e.code})` }))}
    />
  );
}
