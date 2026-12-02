/**
 * Stage 19 colour themes (1 Dec 2026): five light pastel themes and two dark ones (Black & Gold, Midnight). Each
 * person may pick one for themselves, remembered in this browser (lib/brand.js). With no choice, the admin's company
 * colour applies, or Lavender (the design default in styles/index.css).
 *
 * A theme is a COMPLETE set of colour tokens: page, cards (glass), menus, borders, text, the accent, status colours,
 * chart track, the sidebar and banner gradients. So everything on screen follows the theme, not just the frame.
 * Light themes give the cards and menus a faint trace of their accent. Dark themes set `mode: 'dark'`, which puts
 * data-theme="dark" on <html> (native controls and scrollbars follow).
 *
 * Checked in themes.test.js for WCAG AA: accent text, body text and muted text on the cards, text on the accent
 * fill, and the sidebar text on every sidebar colour.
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

/** The light status colours (the same in every light theme, so a status always looks the same). */
const LIGHT_STATUS = {
  '--color-ink': '#141b34',
  '--color-ink-muted': '#475569',
  '--color-ink-faint': '#94a3b8',
  '--color-on-fill': '#ffffff',
  '--color-success': '#059669',
  '--color-success-text': '#047857',
  '--color-success-soft': 'rgb(16 185 129 / 0.1)',
  '--color-success-line': 'rgb(16 185 129 / 0.22)',
  '--color-warning': '#d97706',
  '--color-warning-text': '#b45309',
  '--color-warning-soft': 'rgb(245 158 11 / 0.1)',
  '--color-warning-line': 'rgb(245 158 11 / 0.24)',
  '--color-danger': '#dc2626',
  '--color-danger-text': '#be123c',
  '--color-danger-soft': 'rgb(239 68 68 / 0.1)',
  '--color-danger-line': 'rgb(239 68 68 / 0.22)',
  '--color-on-danger': '#ffffff',
  '--color-neutral-text': '#475569',
  '--color-neutral-soft': 'rgb(100 116 139 / 0.1)',
  '--color-neutral-line': 'rgb(100 116 139 / 0.22)',
  '--color-info': '#1d4ed8',
  '--color-info-soft': 'rgb(37 99 235 / 0.1)',
  '--color-info-line': 'rgb(37 99 235 / 0.22)',
  '--color-field': '#64748b',
  '--color-scrim': '#0f172a',
  '--color-chart-track': '#eef0f7',
  '--color-mint': '#a7f3d0',
  '--color-peach': '#fed7aa',
  '--color-lilac': '#ddd6fe',
  '--color-blush': '#fbcfe8',
};

/**
 * A light theme.
 * @param {object} t
 * @param {[string, string, string, string]} t.accent   primary (text-safe), hover, press, soft tint
 * @param {[string, string]} t.grad                      the vivid brand colour and its partner (chart lines, rings)
 * @param {[string, string, string]} t.pastels           light washes (tiles, background)
 * @param {[string, string, string]} t.side              sidebar gradient, top → bottom
 * @param {[string, string, string, string]} t.hero      welcome banner gradient, left → right
 * @param {[string, string, string, string]} t.page      page canvas, alt surface, line, strong line
 */
function light({ accent, grad, pastels, side, hero, page }) {
  const [p, hover, press, soft] = accent;
  const [app, alt, line, strong] = page;
  const card = mix(p, '#ffffff', 0.975);
  const raised = mix(p, '#ffffff', 0.985);
  return {
    mode: 'light',
    light: {
      ...LIGHT_STATUS,
      '--color-primary': p,
      '--color-primary-hover': hover,
      '--color-primary-press': press,
      '--color-primary-soft': soft,
      '--color-fill': p,
      '--color-fill-hover': hover,
      '--color-fill-press': press,
      '--color-grad-from': grad[0],
      '--color-grad-to': grad[1],
      '--color-pulse': grad[0],
      '--color-pastel-1': pastels[0],
      '--color-pastel-2': pastels[1],
      '--color-pastel-3': pastels[2],
      '--color-side-1': side[0],
      '--color-side-2': side[1],
      '--color-side-3': side[2],
      '--color-hero-1': hero[0],
      '--color-hero-2': hero[1],
      '--color-hero-3': hero[2],
      '--color-hero-4': hero[3],
      '--color-app': app,
      '--color-surface': card,
      '--color-raised': raised,
      '--color-surface-alt': alt,
      '--color-line': line,
      '--color-line-strong': strong,
      '--color-glass': `color-mix(in srgb, ${card} 84%, transparent)`,
      '--color-glass-strong': `color-mix(in srgb, ${raised} 76%, transparent)`,
      '--color-glass-line': `color-mix(in srgb, ${p} 10%, rgb(255 255 255 / 0.7))`,
      '--color-glass-highlight': 'rgb(255 255 255 / 0.9)',
      '--color-glass-shadow': `color-mix(in srgb, ${p} 13%, transparent)`,
    },
  };
}

/**
 * A dark theme: every token given explicitly.
 * @param {object} t
 * @param {{ app: string, surface: string, alt: string, raised: string, line: string, strong: string }} t.base
 * @param {{ ink: string, muted: string, faint: string }} t.text
 * @param {[string, string, string, string]} t.accent   accent as text (light shade), hover, press, soft background
 * @param {[string, string, string, string]} t.fill     button fill, hover, press, text on it
 * @param {[string, string]} t.grad
 * @param {[string, string, string]} t.pastels          dark washes
 * @param {[string, string, string]} t.side
 * @param {[string, string, string, string]} t.hero
 */
function dark({ base, text, accent, fill, grad, pastels, side, hero }) {
  const [p, hover, press, soft] = accent;
  return {
    mode: 'dark',
    light: {
      '--color-ink': text.ink,
      '--color-ink-muted': text.muted,
      '--color-ink-faint': text.faint,
      '--color-primary': p,
      '--color-primary-hover': hover,
      '--color-primary-press': press,
      '--color-primary-soft': soft,
      '--color-fill': fill[0],
      '--color-fill-hover': fill[1],
      '--color-fill-press': fill[2],
      '--color-on-fill': fill[3],
      '--color-grad-from': grad[0],
      '--color-grad-to': grad[1],
      '--color-pulse': grad[0],
      '--color-pastel-1': pastels[0],
      '--color-pastel-2': pastels[1],
      '--color-pastel-3': pastels[2],
      '--color-side-1': side[0],
      '--color-side-2': side[1],
      '--color-side-3': side[2],
      '--color-hero-1': hero[0],
      '--color-hero-2': hero[1],
      '--color-hero-3': hero[2],
      '--color-hero-4': hero[3],
      '--color-app': base.app,
      '--color-surface': base.surface,
      '--color-raised': base.raised,
      '--color-surface-alt': base.alt,
      '--color-line': base.line,
      '--color-line-strong': base.strong,
      '--color-field': text.faint,
      '--color-scrim': '#000000',
      '--color-glass': `color-mix(in srgb, ${base.surface} 88%, transparent)`,
      '--color-glass-strong': `color-mix(in srgb, ${base.raised} 84%, transparent)`,
      '--color-glass-line': `color-mix(in srgb, ${p} 14%, transparent)`,
      '--color-glass-highlight': 'rgb(255 255 255 / 0.05)',
      '--color-glass-shadow': 'rgb(0 0 0 / 0.42)',
      '--color-chart-track': base.alt,
      '--color-success': '#34d399',
      '--color-success-text': '#4ade80',
      '--color-success-soft': 'rgb(52 211 153 / 0.12)',
      '--color-success-line': 'rgb(52 211 153 / 0.28)',
      '--color-warning': '#fbbf24',
      '--color-warning-text': '#fcd34d',
      '--color-warning-soft': 'rgb(251 191 36 / 0.12)',
      '--color-warning-line': 'rgb(251 191 36 / 0.28)',
      '--color-danger': '#f87171',
      '--color-danger-text': '#fda4af',
      '--color-danger-soft': 'rgb(248 113 113 / 0.12)',
      '--color-danger-line': 'rgb(248 113 113 / 0.28)',
      '--color-on-danger': base.app,
      '--color-neutral-text': text.muted,
      '--color-neutral-soft': 'rgb(148 163 184 / 0.12)',
      '--color-neutral-line': 'rgb(148 163 184 / 0.26)',
      '--color-info': '#93c5fd',
      '--color-info-soft': 'rgb(96 165 250 / 0.12)',
      '--color-info-line': 'rgb(96 165 250 / 0.28)',
      // Status tiles mix these with the dark card, giving deep tinted tiles.
      '--color-mint': '#34d399',
      '--color-peach': '#fb923c',
      '--color-lilac': '#a78bfa',
      '--color-blush': '#f472b6',
    },
  };
}

export const THEMES = [
  {
    key: 'lavender',
    name: 'Lavender',
    note: 'Soft violet with sky blue and rose',
    ...light({
      accent: ['#6b4ee6', '#5b3fd9', '#4c32bf', '#efebfe'],
      grad: ['#7c5cfc', '#76b9f5'],
      pastels: ['#ddd6fe', '#bfdbfe', '#fbcfe8'],
      side: ['#a3cff8', '#d9d2fc', '#f3d5ec'],
      hero: ['#e3ecfd', '#ece3fe', '#ddf7ee', '#ffe9dd'],
      page: ['#f6f7fc', '#f1f2f9', '#e8eaf3', '#d9dceb'],
    }),
  },
  {
    key: 'ocean',
    name: 'Ocean',
    note: 'Sky blue and aqua',
    ...light({
      accent: ['#1c68b8', '#17579a', '#12467d', '#e6f1fc'],
      grad: ['#3b8fe8', '#2bb5c9'],
      pastels: ['#bfdbfe', '#a5f3fc', '#ddd6fe'],
      side: ['#9ad6f5', '#bcd9fa', '#d9e2fd'],
      hero: ['#ddeeff', '#e0f4fb', '#ddf7f1', '#ece7fe'],
      page: ['#f2f7fc', '#eaf1f9', '#dde7f2', '#cbd8e8'],
    }),
  },
  {
    key: 'mint',
    name: 'Mint',
    note: 'Fresh green and light sky',
    ...light({
      accent: ['#0a7559', '#08624a', '#064f3c', '#e4f6ef'],
      grad: ['#10b981', '#38bdf8'],
      pastels: ['#a7f3d0', '#bae6fd', '#ccfbf1'],
      side: ['#a3e8cd', '#c0e7ef', '#dde9fb'],
      hero: ['#ddf7ee', '#e1f3fb', '#eaf2ff', '#fff3d9'],
      page: ['#f2f9f6', '#e9f4ef', '#dbebe4', '#c8ddd4'],
    }),
  },
  {
    key: 'rose',
    name: 'Rose',
    note: 'Pastel pink with lilac',
    ...light({
      accent: ['#b8306a', '#9c2859', '#802149', '#fdecf4'],
      grad: ['#ec4899', '#a78bfa'],
      pastels: ['#fbcfe8', '#ddd6fe', '#fed7aa'],
      side: ['#f6c6dc', '#e5d4fb', '#fbe0d2'],
      hero: ['#fde4ef', '#efe5fe', '#ffebdd', '#e5f0fd'],
      page: ['#fbf5f8', '#f6ecf2', '#eddde6', '#e0cad6'],
    }),
  },
  {
    key: 'sunset',
    name: 'Sunset',
    note: 'Warm peach and coral',
    ...light({
      accent: ['#b0500c', '#94430a', '#783608', '#fff0e3'],
      grad: ['#f97316', '#f472b6'],
      pastels: ['#fed7aa', '#fbcfe8', '#fde68a'],
      side: ['#fdd3a8', '#fbd0df', '#e5d7fc'],
      hero: ['#ffebd9', '#fde4ee', '#fff6d6', '#ece6fe'],
      page: ['#fbf7f3', '#f6efe8', '#ece2d8', '#dfcfc0'],
    }),
  },
  {
    key: 'noir-gold',
    name: 'Black & Gold',
    note: 'Deep black with warm gold',
    ...dark({
      base: {
        app: '#0a0a0b',
        surface: '#141414',
        alt: '#1d1c1a',
        raised: '#181817',
        line: '#2b2925',
        strong: '#3d3a33',
      },
      text: { ink: '#f6f1e3', muted: '#bdb5a2', faint: '#8c8574' },
      accent: ['#e6c15a', '#f0d27f', '#d4a93a', '#2a2412'],
      fill: ['#d9ae45', '#e6c15a', '#c09432', '#17120a'],
      grad: ['#e6c15a', '#b8862b'],
      pastels: ['#3a2f12', '#2b2416', '#33270f'],
      side: ['#1a1710', '#121212', '#1c1810'],
      hero: ['#1f1b11', '#161615', '#1c1912', '#251e0f'],
    }),
  },
  {
    key: 'midnight',
    name: 'Midnight',
    note: 'Night blue with soft violet',
    ...dark({
      base: {
        app: '#0a0c18',
        surface: '#121526',
        alt: '#1a1e34',
        raised: '#161a2d',
        line: '#262b46',
        strong: '#363c5e',
      },
      text: { ink: '#eef0fb', muted: '#a8aecb', faint: '#7c82a2' },
      accent: ['#b3a6ff', '#cbc2ff', '#9a89ff', '#221d4a'],
      fill: ['#6b4ee6', '#5b3fd9', '#4c32bf', '#ffffff'],
      grad: ['#8f74ff', '#76b9f5'],
      pastels: ['#2a2350', '#1c2b4a', '#3a1f3a'],
      side: ['#161b38', '#1a1638', '#221734'],
      hero: ['#171c3a', '#1d1840', '#13283a', '#2a1a2e'],
    }),
  },
];

export const themeByKey = (key) => THEMES.find((t) => t.key === key) ?? null;
