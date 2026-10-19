import { useState } from 'react';

/**
 * A small per-browser preference, e.g. showing tasks as cards or as a table. Saved in localStorage; read and
 * written in try/catch, so a blocked storage (private window, site data off) just means it is not remembered.
 * Never used for anything that must be kept or shared — that belongs in the database.
 * @template {string} T
 * @param {string} key  e.g. 'op_task_layout'
 * @param {T[]} allowed  the possible values; anything else in storage is ignored
 * @param {T} fallback
 * @returns {[T, (value: T) => void]}
 */
export function useStoredChoice(key, allowed, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = window.localStorage.getItem(key);
      return allowed.includes(saved) ? saved : fallback;
    } catch {
      return fallback;
    }
  });
  const choose = (next) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, next);
    } catch {
      // storage blocked: the choice lasts until the page is closed
    }
  };
  return [value, choose];
}
