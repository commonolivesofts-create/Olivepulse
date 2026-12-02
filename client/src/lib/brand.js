import { apiRequest } from '../services/apiClient.js';
import { themeByKey } from './themes.js';

/**
 * Company colour (2026-12-01): the admin's chosen accent for the whole app (Admin → Settings → Company colour).
 * Applied as CSS custom properties on <html> through the DOM (allowed by the Content-Security-Policy, unlike an
 * injected <style>). Stage 19 (1 Dec 2026) is light only: one set, which also colours the sidebar and the welcome
 * banner. The last colour is kept in this browser so public/theme-init.js can paint it before the page draws (no
 * flash). DEFAULT removes the overrides, so the design's Lavender colours in index.css apply again.
 */

const STORAGE_KEY = 'op_brand';
const VARS = [
  '--color-primary',
  '--color-primary-hover',
  '--color-primary-press',
  '--color-primary-soft',
  '--color-fill',
  '--color-fill-hover',
  '--color-fill-press',
  '--color-grad-from',
  '--color-grad-to',
  '--color-pulse',
  '--color-pastel-1',
  '--color-pastel-2',
  '--color-pastel-3',
  // Personal themes also tint the surfaces (lib/themes.js).
  '--color-app',
  '--color-surface',
  '--color-raised',
  '--color-surface-alt',
  '--color-line',
  '--color-line-strong',
  '--color-rail',
  // Colourful themes also set chart colours and the background wash strength.
  '--color-grad-violet',
  '--color-grad-cyan',
  '--color-grad-pink',
  '--color-aurora-strength',
  // Stage 19: themes also colour the sidebar and the welcome banner gradients.
  '--color-side-1',
  '--color-side-2',
  '--color-side-3',
  '--color-hero-1',
  '--color-hero-2',
  '--color-hero-3',
  '--color-hero-4',
  // Themes also colour the cards, header and menus (glass), the secondary tint and the KPI glow.
  '--color-glass',
  '--color-glass-strong',
  '--color-glass-line',
  '--color-glass-shadow',
  '--color-glass-highlight',
  '--color-teal-soft',
  '--color-mesh',
];
const PERSONAL_KEY = 'op_palette';
const PERSONAL_SETS_KEY = 'op_palette_sets';

/** [name, light: primary hover press soft gradTo pastel1-3 pulse, (unused since Stage 19) dark values] */
const DEFS = {
  NAVY: [
    'Deep navy',
    ['#1e3a8a', '#1e40af', '#172554', '#eff6ff', '#0f766e', '#dbeafe', '#ccfbf1', '#e0f2fe', '#14b8a6'],
    ['#7dd3fc', '#bae6fd', '#38bdf8', '#0c2340', '#1d4ed8'],
  ],
  ROYAL: [
    'Royal blue',
    ['#1d4ed8', '#1e40af', '#1e3a8a', '#eff6ff', '#0891b2', '#bfdbfe', '#cffafe', '#e0e7ff', '#60a5fa'],
    ['#93c5fd', '#bfdbfe', '#60a5fa', '#13254d', '#1d4ed8'],
  ],
  TEAL: [
    'Teal',
    ['#0f766e', '#115e59', '#134e4a', '#f0fdfa', '#0e7490', '#ccfbf1', '#cffafe', '#d1fae5', '#2dd4bf'],
    ['#5eead4', '#99f6e4', '#2dd4bf', '#0b2e2b', '#0f766e'],
  ],
  EMERALD: [
    'Emerald',
    ['#047857', '#065f46', '#064e3b', '#ecfdf5', '#0d9488', '#a7f3d0', '#bae6fd', '#ccfbf1', '#34d399'],
    ['#34d399', '#6ee7b7', '#10b981', '#0a2e22', '#047857'],
  ],
  INDIGO: [
    'Indigo',
    ['#4f46e5', '#4338ca', '#3730a3', '#eef2ff', '#7c3aed', '#c7d2fe', '#ddd6fe', '#e0e7ff', '#818cf8'],
    ['#a5b4fc', '#c7d2fe', '#818cf8', '#1b1f4c', '#4f46e5'],
  ],
  PLUM: [
    'Plum',
    ['#6b21a8', '#581c87', '#3b0764', '#faf5ff', '#be185d', '#e9d5ff', '#fbcfe8', '#f3e8ff', '#c084fc'],
    ['#d8b4fe', '#e9d5ff', '#c084fc', '#2a1340', '#7e22ce'],
  ],
  GRAPHITE: [
    'Graphite',
    ['#1f2937', '#111827', '#030712', '#f3f4f6', '#475569', '#e5e7eb', '#e2e8f0', '#f1f5f9', '#9ca3af'],
    ['#e5e7eb', '#f9fafb', '#d1d5db', '#1f2937', '#374151'],
  ],
  CRIMSON: [
    'Crimson',
    ['#b91c1c', '#991b1b', '#7f1d1d', '#fef2f2', '#c2410c', '#fecaca', '#fed7aa', '#ffe4e6', '#f87171'],
    ['#fca5a5', '#fecaca', '#f87171', '#3b1414', '#b91c1c'],
  ],
};

/** The presets for the picker: key, name and the swatch colour. */
export const BRAND_PRESETS = Object.entries(DEFS).map(([key, [name, light]]) => ({ key, name, swatch: light[0] }));

const hex2 = (n) =>
  Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, '0');
/** Mixes colour `a` with `b`: t = 0 gives a, 1 gives b. */
function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => hex2(v + (pb[i] - v) * t)).join('')}`;
}

/**
 * The variables of a company colour (Stage 19: light only). The pastels also make the sidebar and banner
 * gradients, so the whole frame follows the company colour.
 */
function setsFor(light) {
  const [p, hover, press, soft, gradTo, p1, p2, p3, pulse] = light;
  const set = {
    '--color-primary': p,
    '--color-primary-hover': hover,
    '--color-primary-press': press,
    '--color-primary-soft': soft,
    '--color-fill': p,
    '--color-fill-hover': hover,
    '--color-fill-press': press,
    '--color-grad-from': p,
    '--color-grad-to': gradTo,
    '--color-pulse': pulse,
    '--color-pastel-1': p1,
    '--color-pastel-2': p2,
    '--color-pastel-3': p3,
    '--color-side-1': mix(p1, '#ffffff', 0.15),
    '--color-side-2': mix(p2, '#ffffff', 0.25),
    '--color-side-3': mix(p3, '#ffffff', 0.3),
    '--color-hero-1': mix(p1, '#ffffff', 0.6),
    '--color-hero-2': mix(p2, '#ffffff', 0.6),
    '--color-hero-3': mix(p3, '#ffffff', 0.6),
    '--color-hero-4': mix(p1, '#ffffff', 0.75),
  };
  return { light: set, dark: set };
}

/** The light and dark variable sets of a brand setting, or null for DEFAULT. */
export function brandSets(brand) {
  if (!brand || brand.preset === 'DEFAULT') return null;
  if (brand.preset === 'CUSTOM' && /^#[0-9a-fA-F]{6}$/.test(brand.color ?? '')) {
    const c = brand.color.toLowerCase();
    return setsFor([
      c,
      mix(c, '#000000', 0.15),
      mix(c, '#000000', 0.3),
      mix(c, '#ffffff', 0.92),
      mix(c, '#ffffff', 0.3),
      mix(c, '#ffffff', 0.75),
      mix(c, '#ffffff', 0.82),
      mix(c, '#ffffff', 0.88),
      mix(c, '#ffffff', 0.4),
    ]);
  }
  const def = DEFS[brand.preset];
  return def ? setsFor(def[1]) : null;
}

let current = null; // the company colour
let personal = null; // this person's own theme (wins over the company colour)
let personalKey = null;

let painted = new Set(); // every variable the last paint set, so a switch removes all of them

function paint() {
  const root = document.documentElement;
  for (const name of new Set([...VARS, ...painted])) root.style.removeProperty(name);
  painted = new Set();
  const active = personal ?? current;
  // Dark themes (Black & Gold, Midnight) put data-theme="dark" on <html>; everything else is light.
  const mode = active?.mode === 'dark' ? 'dark' : 'light';
  root.setAttribute('data-theme', mode);
  root.style.colorScheme = mode;
  if (!active) return;
  for (const [name, value] of Object.entries(active.light)) {
    root.style.setProperty(name, value);
    painted.add(name);
  }
}

/**
 * Applies a brand setting now. `persist` keeps it for the next page load (false = a preview while choosing).
 */
function watchTheme() {
  // Stage 19: the theme itself sets data-theme, so nothing needs watching any more.
}

export function applyBrand(brand, { persist = true } = {}) {
  current = brandSets(brand);
  paint();
  watchTheme();
  if (persist) {
    try {
      if (current) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // storage blocked: the colour still applies until the page closes
    }
  }
}

/** True when the admin has set a company colour (the theme menu then offers "Company"). */
export const hasCompanyColour = () => current !== null;

/** The personal theme on now ('ocean', …) or null for "Company". */
export const personalTheme = () => personalKey;

const themeListeners = new Set();
export function onPersonalThemeChange(listener) {
  themeListeners.add(listener);
  return () => themeListeners.delete(listener);
}

/** Picks this person's theme (null = follow the company colour), remembered in this browser. */
export function setPersonalTheme(key) {
  const theme = key ? themeByKey(key) : null;
  personalKey = theme ? theme.key : null;
  personal = theme ? { light: theme.light, mode: theme.mode } : null;
  paint();
  watchTheme();
  try {
    if (personal) {
      window.localStorage.setItem(PERSONAL_KEY, personalKey);
      window.localStorage.setItem(PERSONAL_SETS_KEY, JSON.stringify(personal));
    } else {
      window.localStorage.removeItem(PERSONAL_KEY);
      window.localStorage.removeItem(PERSONAL_SETS_KEY);
    }
  } catch {
    // storage blocked: the theme lasts until the page closes
  }
  themeListeners.forEach((l) => l());
}

export function initBrand() {
  try {
    const mine = themeByKey(window.localStorage.getItem(PERSONAL_KEY));
    if (mine) {
      personalKey = mine.key;
      personal = { light: mine.light, mode: mine.mode };
      // Always the current values of the theme (a saved copy may be from an older version).
      window.localStorage.setItem(PERSONAL_SETS_KEY, JSON.stringify(personal));
    } else {
      // A theme that no longer exists (Stage 19 kept five): back to the company colour.
      window.localStorage.removeItem(PERSONAL_KEY);
      window.localStorage.removeItem(PERSONAL_SETS_KEY);
    }
  } catch {
    // nothing remembered
  }
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved) current = JSON.parse(saved);
  } catch {
    // nothing remembered
  }
  paint();
  watchTheme();
  apiRequest('/branding').then(
    ({ data }) => applyBrand(data),
    () => {
      // offline or server down: keep the remembered colour
    },
  );
}
