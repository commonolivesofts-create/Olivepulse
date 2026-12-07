import { tokens } from './themes.js';

/**
 * Stage 20 colour mode (7 Dec 2026; replaces the Stage 19 personal themes and the admin's company colour).
 *
 * - Mode: 'dark' (default) or 'light', from the sun/moon button, remembered in this browser.
 * - Workspace accent: 'hrms' (lime) or 'tasks' (violet), following the header switch (AppShell calls setThemeApp).
 *
 * The colours (lib/themes.js) are set as CSS variables on <html> through the DOM (allowed by the
 * Content-Security-Policy). The last full set is saved so public/theme-init.js paints it before the page draws.
 */

const MODE_KEY = 'op_mode';
const SET_KEY = 'op_theme_set';
// Stage 19 keys, removed on start so an old theme can never come back.
const OLD_KEYS = ['op_palette', 'op_palette_sets', 'op_brand'];

let mode = 'dark';
let app = 'tasks';
let painted = [];
const listeners = new Set();

function paint() {
  const root = document.documentElement;
  for (const name of painted) root.style.removeProperty(name);
  const set = tokens(mode, app);
  for (const [name, value] of Object.entries(set)) root.style.setProperty(name, value);
  painted = Object.keys(set);
  root.setAttribute('data-theme', mode);
  root.setAttribute('data-app', app);
  root.style.colorScheme = mode;
  try {
    window.localStorage.setItem(SET_KEY, JSON.stringify({ mode, app, set }));
  } catch {
    // storage blocked: the colours still apply until the page closes
  }
}

/** 'dark' or 'light' */
export const colourMode = () => mode;

export function onColourModeChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setColourMode(next) {
  if (next !== 'dark' && next !== 'light') return;
  mode = next;
  try {
    window.localStorage.setItem(MODE_KEY, next);
  } catch {
    // not remembered; still works for this visit
  }
  paint();
  listeners.forEach((l) => l());
}

export const toggleColourMode = () => setColourMode(mode === 'dark' ? 'light' : 'dark');

/** The workspace accent: 'hrms' = lime, 'tasks' = violet. */
export function setThemeApp(next) {
  const value = next === 'hrms' ? 'hrms' : 'tasks';
  if (value === app && painted.length) return;
  app = value;
  paint();
}

export function initTheme() {
  try {
    for (const key of OLD_KEYS) window.localStorage.removeItem(key);
    if (window.localStorage.getItem(MODE_KEY) === 'light') mode = 'light';
    const saved = JSON.parse(window.localStorage.getItem(SET_KEY) || 'null');
    if (saved?.app === 'hrms') app = 'hrms';
  } catch {
    // nothing remembered
  }
  paint();
}
