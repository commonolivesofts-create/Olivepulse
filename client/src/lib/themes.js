/**
 * Stage 20 "Olive Pulse v2" colours (7 Dec 2026; replaces the seven Stage 19 themes and the company colour).
 * Plan: docs/architecture/stage-20-plan.md. Source: the v2 mockup (its OKLCH values, converted to hex here so the
 * contrast test can check them).
 *
 * Two modes, dark (default) and light, chosen with the sun/moon button and remembered per browser (lib/brand.js).
 * The accent follows the workspace in the header switch: Attendance & HR = lime, Task Operations = violet.
 * tokens(mode, app) returns the COMPLETE set of colour tokens, which lib/brand.js puts on <html>.
 * Checked for WCAG 2.2 AA in themes.test.js.
 */

const hex2 = (n) =>
  Math.round(Math.max(0, Math.min(255, n)))
    .toString(16)
    .padStart(2, '0');
/** Mixes colour `a` with `b`: t = 0 gives a, 1 gives b. */
export function mix(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, i) => hex2(v + (pb[i] - v) * t)).join('')}`;
}

/** The base of each mode: page, panels, lines, text, status colours. */
const BASE = {
  dark: {
    bg: '#0d0e11',
    panel: '#16171a',
    panel2: '#202226',
    raised: '#1b1c20',
    line: '#24262a',
    line2: '#313337',
    ink: '#f4f5f8',
    mute: '#a8abb1',
    dim: '#8a8d93', // lightened from the mockup's #7d8086: AA on inputs (surface-alt) too
    rail: '#07080b',
    red: '#fd7273',
    amber: '#f9bb51',
    green: '#5fd37f',
    blue: '#71c1f7',
    // Status TEXT (badges, tiles): readable on every surface and on its own 12% tint, also on a highlighted row
    greenText: '#5fd37f',
    amberText: '#f9bb51',
    redText: '#ff9494',
    blueText: '#71c1f7',
    mutedText: '#b8bbc1',
    scrim: '#000000',
  },
  light: {
    bg: '#f1f0eb',
    panel: '#fefdfc',
    panel2: '#ebe9e4',
    raised: '#ffffff',
    line: '#dcdbd6',
    line2: '#cccac5',
    ink: '#16181d',
    mute: '#52555b',
    dim: '#606369', // darkened from the mockup's #72747b so it is readable on the light page too (AA)
    rail: '#121418',
    red: '#b42a29', // darkened from #d03739 for AA on the light page and on its own tint (status tiles)
    amber: '#8f5600', // darkened from #bb7400 (3.2:1, failed AA)
    green: '#18703a', // darkened from #1d7d3e for AA on the grey panels
    blue: '#1666aa',
    // Status TEXT (badges, tiles): darker than the base colour so it stays AA on grey areas and its own tint
    greenText: '#125e2f',
    amberText: '#764700',
    redText: '#9c2322',
    blueText: '#104f86',
    mutedText: '#4a4d53',
    scrim: '#121418',
  },
};

/** Accent per workspace: the bright fill (same in both modes, dark text on it) and the text colour per mode. */
const ACCENT = {
  hrms: { name: 'Attendance', fill: '#b3ee55', ink: { dark: '#b3ee55', light: '#2e5f00' } },
  tasks: { name: 'Tasks', fill: '#c4acff', ink: { dark: '#cab4ff', light: '#6346a3' } },
};
const ON_ACCENT = '#0f190c';

export const MODES = ['dark', 'light'];
export const APPS = ['hrms', 'tasks'];

/**
 * Every colour token for one mode and workspace.
 * @param {'dark'|'light'} mode
 * @param {'hrms'|'tasks'} app
 */
export function tokens(mode, app) {
  const b = BASE[mode] ?? BASE.dark;
  const a = ACCENT[app] ?? ACCENT.tasks;
  const dark = mode !== 'light';
  const p = a.ink[dark ? 'dark' : 'light'];
  const tint = (c, pct) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;
  return {
    // Accent as text (links, active tab, focus ring) and as a fill (primary button, checked box)
    '--color-primary': p,
    '--color-primary-hover': dark ? mix(p, '#ffffff', 0.2) : mix(p, '#000000', 0.15),
    '--color-primary-press': dark ? mix(p, '#000000', 0.15) : mix(p, '#000000', 0.3),
    '--color-primary-soft': mix(b.panel, a.fill, dark ? 0.14 : 0.2),
    '--color-fill': a.fill,
    '--color-fill-hover': mix(a.fill, '#ffffff', 0.15),
    '--color-fill-press': mix(a.fill, '#000000', 0.1),
    '--color-on-fill': ON_ACCENT,
    '--color-grad-from': a.fill,
    '--color-grad-to': mix(a.fill, b.panel, 0.35),
    '--color-pulse': a.fill,
    '--color-accent': b.amber,
    '--color-teal': b.mute,
    '--color-teal-soft': b.panel2,
    // Text
    '--color-ink': b.ink,
    '--color-ink-muted': b.mute,
    '--color-ink-faint': b.dim,
    // Surfaces: flat panels with hairlines (the glass tokens now mean the same flat panel)
    '--color-app': b.bg,
    '--color-surface': b.panel,
    '--color-surface-alt': b.panel2,
    '--color-raised': b.raised,
    '--color-line': b.line,
    '--color-line-strong': b.line2,
    '--color-field': dark ? b.dim : b.dim,
    '--color-scrim': b.scrim,
    '--color-glass': b.panel,
    '--color-glass-strong': tint(b.bg, 86),
    '--color-glass-line': b.line,
    '--color-glass-highlight': 'transparent',
    '--color-glass-shadow': dark ? 'rgb(0 0 0 / 0.45)' : 'rgb(40 44 60 / 0.14)',
    // Status
    '--color-success': b.green,
    '--color-success-text': b.greenText,
    '--color-success-soft': tint(b.green, 12),
    '--color-success-line': tint(b.green, 28),
    '--color-warning': b.amber,
    '--color-warning-text': b.amberText,
    '--color-warning-soft': tint(b.amber, 12),
    '--color-warning-line': tint(b.amber, 28),
    '--color-danger': b.red,
    '--color-danger-text': b.redText,
    '--color-danger-soft': tint(b.red, 12),
    '--color-danger-line': tint(b.red, 28),
    '--color-danger-tint': tint(b.red, 22),
    '--color-on-danger': dark ? b.bg : '#ffffff',
    '--color-neutral-text': b.mutedText,
    '--color-neutral-soft': tint(b.mute, 12),
    '--color-neutral-line': tint(b.mute, 26),
    '--color-info': b.blueText,
    '--color-info-soft': tint(b.blue, 12),
    '--color-info-line': tint(b.blue, 28),
    // Chart series and tiles
    '--color-chart-success': b.green,
    '--color-chart-info': b.blue,
    '--color-chart-warning': b.amber,
    '--color-chart-danger': b.red,
    '--color-chart-leave': ACCENT.tasks.fill,
    '--color-chart-track': b.panel2,
    '--color-mint': b.green,
    '--color-peach': b.amber,
    '--color-lilac': ACCENT.tasks.fill,
    '--color-blush': b.red,
    '--color-pastel-1': mix(b.panel, a.fill, 0.18),
    '--color-pastel-2': mix(b.panel, b.blue, 0.14),
    '--color-pastel-3': mix(b.panel, b.red, 0.12),
    // Old Stage 19 frame tokens (sidebar and banner gradients) become flat panels until 20B–20D remove them.
    '--color-side-1': b.panel,
    '--color-side-2': b.panel,
    '--color-side-3': b.panel,
    '--color-hero-1': b.panel,
    '--color-hero-2': b.panel,
    '--color-hero-3': b.panel,
    '--color-hero-4': b.panel,
    // The dark band (menus on phones, app chooser)
    '--color-rail': b.rail,
    '--color-on-rail': '#f4f5f8',
    '--color-on-rail-muted': '#a8abb1',
  };
}

/** Every mode × workspace combination (used by the contrast test). */
export const THEMES = MODES.flatMap((mode) =>
  APPS.map((app) => ({ key: `${mode}-${app}`, mode, app, light: tokens(mode, app) })),
);
