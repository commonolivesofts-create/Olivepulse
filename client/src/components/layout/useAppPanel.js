import { useSyncExternalStore } from 'react';

/**
 * Which app an Admin is working in: 'tasks' or 'hrms'. One value shared by the top bar, the phone menu and the
 * page-follow logic, remembered per browser. Storage can be blocked (private window), so it falls back to memory.
 */
const STORAGE_KEY = 'olivepulse.app';
const listeners = new Set();
let current = null;

function read() {
  if (current) return current;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    current = saved === 'hrms' ? 'hrms' : 'tasks';
  } catch {
    current = 'tasks';
  }
  return current;
}

export function setAppPanel(next) {
  if (next !== 'tasks' && next !== 'hrms') return;
  if (next === read()) return;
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

/** @returns {'tasks' | 'hrms'} */
export function useAppPanel() {
  return useSyncExternalStore(subscribe, read, () => 'tasks');
}
