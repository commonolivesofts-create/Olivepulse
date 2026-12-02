import { useMemo } from 'react';
import { useAuth } from '../auth/authContext.js';
import { useNav } from '../../components/layout/useNav.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';

/**
 * Which people the Employees module lists, following the workspace (product owner, 2026-12-02):
 * - Task Operations: only Task Operations people ({ workspace: 'tasks' }), never people who work only for a school;
 * - Attendance & HR: only the entity chosen in the global entity switch ({ entityId }).
 * People without the workspace switch: Task Operations when they have Tasks, otherwise their HR entity.
 * `ready` is false until the entity is known, so the list never flashes everyone first.
 * @returns {{ filter: { workspace?: 'tasks', entityId?: string }, ready: boolean, entity: object|null }}
 */
export function usePeopleFilter() {
  const { hasPermission } = useAuth();
  const { app, canSwitchApp } = useNav();
  const hasHr = hasPermission('hrms.view');
  const hr = hasHr && (canSwitchApp ? app === 'hrms' : !hasPermission('tasks.view'));
  const { entityId, entity, loading } = useActiveEntity(hr);
  const filter = useMemo(() => {
    if (!hr) return { workspace: 'tasks' };
    return entityId ? { entityId } : {};
  }, [hr, entityId]);
  return { filter, ready: !hr || !loading, entity: hr ? entity : null };
}
