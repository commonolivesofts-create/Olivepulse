import { useState } from 'react';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchHrmsContext } from './hrmsApi.js';

const STORAGE_KEY = 'op_hrms_entity';
const loadContext = (signal) => fetchHrmsContext(signal);

const readStored = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
};

/**
 * The entity HRMS pages work in (spreadsheet row 4). The list comes from the server (only entities this person may
 * use); the choice is remembered per browser (a convenience only). The server checks the entity on every request.
 */
export function useActiveEntity() {
  const { data: context, error, loading } = useApiData(loadContext);
  const [stored, setStored] = useState(readStored);
  const ids = context ? context.entities.map((e) => String(e.id)) : [];
  const fallback = context?.defaultEntityId ? String(context.defaultEntityId) : (ids[0] ?? '');
  // The saved id may be for an entity this person can no longer use: then the default is used.
  const entityId = ids.includes(stored) ? stored : fallback;
  const entity = context?.entities.find((e) => String(e.id) === entityId) ?? null;

  const setEntityId = (id) => {
    setStored(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  };
  return { context, entity, entityId, setEntityId, error, loading };
}
