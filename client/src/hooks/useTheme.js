import { useSyncExternalStore } from 'react';
import { currentTheme, setTheme, subscribeTheme } from '../lib/theme.js';

/**
 * The current theme ('light' | 'dark') and a function to switch it. Re-renders when the theme changes —
 * by the toggle, the system setting or another tab.
 * @returns {{ theme: 'light'|'dark', toggleTheme: () => void }}
 */
export function useTheme() {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => 'light');
  return { theme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') };
}
