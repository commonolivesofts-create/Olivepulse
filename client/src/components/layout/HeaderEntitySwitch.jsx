import { useEffect } from 'react';
import { EntitySwitcher } from '../../features/hrms/EntitySwitcher.jsx';
import { setHeaderEntitySwitch, useActiveEntity } from '../../features/hrms/useActiveEntity.js';

/**
 * The global entity switch of Attendance & HR (product owner, 2026-12-02): one choice for every attendance, leave,
 * payroll and employee screen, so choosing Olivesoft shows Olivesoft people only. Shown from 1024px when the person
 * may use more than one entity; below that each page keeps its own copy of the same switch (the header is full).
 */
export function HeaderEntitySwitch() {
  const { context, entityId, setEntityId } = useActiveEntity(true);
  const shown = Boolean(context && context.entities.length > 1);

  useEffect(() => {
    setHeaderEntitySwitch(shown);
    return () => setHeaderEntitySwitch(false);
  }, [shown]);

  if (!shown) return null;
  return (
    <div className="ml-2 hidden lg:block">
      <EntitySwitcher inHeader context={context} entityId={entityId} onChange={setEntityId} />
    </div>
  );
}
