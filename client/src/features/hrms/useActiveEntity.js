import { useSyncExternalStore } from 'react';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchHrmsContext } from './hrmsApi.js';

const STORAGE_KEY = 'op_hrms_entity';
const loadContext = (signal) => fetchHrmsContext(signal);
const skip = () => Promise.resolve({ data: null });

/*
 * The chosen entity is ONE value for the whole app (product owner, 2026-12-02: a global entity switch in the
 * Attendance & HR header). The header switch and every page read and change the same value, so changing it anywhere
 * updates every screen at once. Remembered per browser; storage can be blocked (private window), then it lasts
 * until the page is closed.
 */
const listeners = new Set();
let current = null;

function readStored() {
  if (current !== null) return current;
  try {
    current = window.localStorage.getItem(STORAGE_KEY) ?? '';
  } catch {
    current = '';
  }
  return current;
}

/** Chooses the entity for every Attendance & HR screen. */
export function setActiveEntityId(id) {
  const next = String(id ?? '');
  if (next === readStored()) return;
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The stored choice only (no server call): '' when nothing was chosen yet. */
export function useStoredEntityId() {
  return useSyncExternalStore(subscribe, readStored, () => '');
}

/**
 * The entity HRMS pages work in (spreadsheet row 4). The list comes from the server (only entities this person may
 * use); the choice is shared by the whole app (see above). The server checks the entity on every request.
 * @param {boolean} [enabled]  false = do not ask the server (the person has no HRMS access)
 */
export function useActiveEntity(enabled = true) {
  // `enabled` false (Stage 19 dashboard, people without HR access): nothing is requested and there is no entity.
  const { data: context, error, loading } = useApiData(enabled ? loadContext : skip);
  const stored = useStoredEntityId();
  const ids = context ? context.entities.map((e) => String(e.id)) : [];
  const fallback = context?.defaultEntityId ? String(context.defaultEntityId) : (ids[0] ?? '');
  // The saved id may be for an entity this person can no longer use: then the default is used.
  const entityId = ids.includes(stored) ? stored : fallback;
  const entity = context?.entities.find((e) => String(e.id) === entityId) ?? null;
  return { context, entity, entityId, setEntityId: setActiveEntityId, error, loading };
}

/*
 * Whether the header shows the global entity switch right now (from 1024px; set by the header). Pages then hide their
 * own copy of the switch on those screens, so there is one switch, not two. On phones the page keeps its switch.
 */
const headerListeners = new Set();
let headerShows = false;

export function setHeaderEntitySwitch(shown) {
  if (headerShows === shown) return;
  headerShows = shown;
  headerListeners.forEach((listener) => listener());
}

const subscribeHeader = (listener) => {
  headerListeners.add(listener);
  return () => headerListeners.delete(listener);
};

/** @returns {boolean} true while the header shows the global entity switch */
export function useHeaderEntitySwitch() {
  return useSyncExternalStore(
    subscribeHeader,
    () => headerShows,
    () => false,
  );
}
