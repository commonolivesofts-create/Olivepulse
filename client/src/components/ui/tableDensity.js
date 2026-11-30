import { useSyncExternalStore } from 'react';

/**
 * Row height of every table (Grove, Stage 16C): 'comfortable' (38px rows, the default) or 'compact' (30px), chosen
 * with <DensityToggle> and remembered per browser. Phones always use 44px rows for touch. Storage can be blocked
 * (private window), so it falls back to memory.
 */
const STORAGE_KEY = 'olivepulse.tableDensity';
const listeners = new Set();
let current = null;

function read() {
  if (current) return current;
  try {
    current = window.localStorage.getItem(STORAGE_KEY) === 'compact' ? 'compact' : 'comfortable';
  } catch {
    current = 'comfortable';
  }
  return current;
}

/** @param {'compact' | 'comfortable'} next */
export function setTableDensity(next) {
  if (next !== 'compact' && next !== 'comfortable') return;
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Not remembered in this browser; still works for this visit.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** @returns {'compact' | 'comfortable'} */
export function useTableDensity() {
  return useSyncExternalStore(subscribe, read, () => 'comfortable');
}
