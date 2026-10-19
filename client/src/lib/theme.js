/**
 * Light and dark theme (Amendment 7.2-B). The theme is the `data-theme` attribute on <html>, which switches
 * every colour token in styles/index.css. public/theme-init.js sets it before the page is drawn, with the same
 * rules as here:
 *   - the person's choice, saved in this browser (localStorage — never in the database);
 *   - otherwise the system setting, followed live when it changes.
 * Storage can be blocked (private window, site data off): then the choice simply lasts until the page closes.
 */
export const THEME_KEY = 'op_theme';
const THEMES = new Set(['light', 'dark']);

const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

/** The saved choice, or null when the person has not chosen (or storage is blocked). */
export function storedTheme() {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return THEMES.has(value) ? value : null;
  } catch {
    return null;
  }
}

export const systemTheme = () => (darkQuery()?.matches ? 'dark' : 'light');

/** The theme on screen now. */
export const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

const listeners = new Set();

function apply(theme) {
  const root = document.documentElement;
  if (root.dataset.theme !== theme) {
    // Instant switch: colour transitions are off for two frames (see :root[data-theme-switching] in index.css).
    root.dataset.themeSwitching = '';
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    requestAnimationFrame(() => requestAnimationFrame(() => delete root.dataset.themeSwitching));
  }
  listeners.forEach((listener) => listener());
}

/** Shows a theme and remembers it as the person's choice. */
export function setTheme(theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // storage blocked: the theme still changes, it is just not remembered
  }
  apply(theme);
}

/**
 * Called once when the app starts (main.jsx): every page — also the sign-in pages, which have no theme button —
 * follows a change of the system setting while the person has not chosen, and a choice made in another tab.
 * @returns {() => void} stops following (used by the tests)
 */
export function followThemeChanges() {
  const query = darkQuery();
  const onSystemChange = () => {
    if (!storedTheme()) apply(systemTheme());
  };
  const onStorage = (event) => {
    if (event.key === THEME_KEY || event.key === null) apply(storedTheme() ?? systemTheme());
  };
  query?.addEventListener?.('change', onSystemChange);
  window.addEventListener('storage', onStorage);
  return () => {
    query?.removeEventListener?.('change', onSystemChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** For useSyncExternalStore: calls `listener` whenever the theme changes. */
export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
