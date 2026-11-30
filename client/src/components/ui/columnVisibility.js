import { useState } from 'react';

/**
 * Which columns a table shows, remembered per browser under `storageKey`. Columns with `required: true` (the one
 * that names the row) are always shown.
 * @param {string} storageKey  e.g. 'employees'
 * @param {{ key: string, label: string, required?: boolean, hidden?: boolean }[]} columns  `hidden` = off by default
 * @returns {{ isShown: (key: string) => boolean, shown: Set<string>, setShown: (keys: Set<string>) => void }}
 */
export function useColumnVisibility(storageKey, columns) {
  const key = `olivepulse.columns.${storageKey}`;
  const [shown, setShownState] = useState(() => {
    const fallback = new Set(columns.filter((c) => !c.hidden).map((c) => c.key));
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? 'null');
      if (Array.isArray(saved)) return new Set(saved.filter((k) => columns.some((c) => c.key === k)));
    } catch {
      // Unreadable or blocked storage: use the default columns.
    }
    return fallback;
  });
  const setShown = (next) => {
    setShownState(next);
    try {
      window.localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Not remembered in this browser; still works for this visit.
    }
  };
  const isShown = (columnKey) => columns.find((c) => c.key === columnKey)?.required || shown.has(columnKey);
  return { isShown, shown, setShown };
}
