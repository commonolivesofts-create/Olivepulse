/**
 * TEMPORARY — Stage 5G step 1 preview. The proposed palette for both themes, in one place: the preview applies it
 * as CSS variables on its root and the palette section reads the hex values and contrast ratios from it.
 * In step 2 these values move into client/src/styles/index.css.
 */
export const PALETTE = {
  dark: {
    app: '#121110',
    surface: '#191816',
    'surface-alt': '#201e1b',
    raised: '#1c1b18',
    line: '#2a2825',
    'line-strong': '#3a3732',
    field: '#77726a',
    ink: '#f3f0ea',
    'ink-muted': '#a39e93',
    primary: '#f5a83a',
    'primary-hover': '#f8bb63',
    'primary-press': '#e39528',
    'primary-soft': '#2c2416',
    accent: '#f5a83a',
    fill: '#f5a83a',
    'fill-hover': '#f8b85c',
    'fill-press': '#e09327',
    'on-fill': '#1b1305',
    teal: '#5d807e',
    'teal-soft': '#1e2827',
    info: '#8ab2e8',
    'info-soft': '#172131',
    success: '#6cc79a',
    'success-soft': '#15251c',
    'success-text': '#6cc79a',
    warning: '#f2955a',
    'warning-soft': '#2a1d13',
    'warning-text': '#f2955a',
    danger: '#f2837a',
    'danger-soft': '#2c1715',
    'danger-text': '#f2837a',
    'danger-tint': '#3a1d1a',
    side: '#0b0a09',
    grid: 'rgb(255 255 255 / 0.035)',
  },
  light: {
    app: '#f5f2eb',
    surface: '#fcfaf6',
    'surface-alt': '#f0ece3',
    raised: '#fcfaf6',
    line: '#e5dfd3',
    'line-strong': '#d2cabb',
    field: '#8a8273',
    ink: '#1c1a16',
    'ink-muted': '#615b50',
    primary: '#8f5300',
    'primary-hover': '#7a4600',
    'primary-press': '#663a00',
    'primary-soft': '#f7ead3',
    accent: '#f2a33a',
    fill: '#f2a33a',
    'fill-hover': '#e8962a',
    'fill-press': '#d6861c',
    'on-fill': '#1b1305',
    teal: '#4f7573',
    'teal-soft': '#e3ecea',
    info: '#3663a4',
    'info-soft': '#e8eef8',
    success: '#2f8767',
    'success-soft': '#e4f2ec',
    'success-text': '#23704f',
    warning: '#b5601e',
    'warning-soft': '#fbeadc',
    'warning-text': '#96480f',
    danger: '#bd5552',
    'danger-soft': '#f9e8e7',
    'danger-text': '#a0403d',
    'danger-tint': '#f2d3d1',
    side: '#1c1a16',
    grid: 'rgb(28 26 22 / 0.05)',
  },
};

/** What each colour is for, shown next to the swatches. */
export const SWATCHES = [
  ['app', 'Page background'],
  ['surface', 'Panels, tables, dialogs'],
  ['surface-alt', 'Table headers, hover, inputs'],
  ['line', 'Hairline borders'],
  ['line-strong', 'Stronger dividers'],
  ['field', 'Input borders (3:1)'],
  ['ink', 'Headings and text'],
  ['ink-muted', 'Secondary text'],
  ['fill', 'Amber fill: primary button, highlighted value'],
  ['primary', 'Amber text, icons, focus ring, active item'],
  ['primary-soft', 'Active item background'],
  ['teal', 'Secondary data (normal bars)'],
  ['success-text', 'Success'],
  ['warning-text', 'Warning'],
  ['danger-text', 'Danger'],
  ['info', 'Info'],
];

/** Text/background pairs checked against WCAG AA: 4.5:1 for text, 3:1 for borders and chart marks. */
export const CONTRAST_PAIRS = [
  ['ink', 'app', 4.5, 'Text on the page'],
  ['ink-muted', 'surface', 4.5, 'Secondary text on a panel'],
  ['ink-muted', 'surface-alt', 4.5, 'Secondary text on a table header'],
  ['primary', 'surface', 4.5, 'Amber link on a panel'],
  ['primary', 'primary-soft', 4.5, 'Active navigation item'],
  ['on-fill', 'fill', 4.5, 'Primary button text'],
  ['success-text', 'success-soft', 4.5, 'Success badge'],
  ['warning-text', 'warning-soft', 4.5, 'Warning badge'],
  ['danger-text', 'danger-soft', 4.5, 'Danger badge'],
  ['info', 'info-soft', 4.5, 'Info badge'],
  ['field', 'surface', 3, 'Input border'],
  ['primary', 'app', 3, 'Focus ring'],
  ['teal', 'surface', 3, 'Chart bar'],
];

/** The palette as CSS variables (--color-app …), for a style attribute. */
export function themeVariables(theme) {
  return Object.fromEntries(Object.entries(PALETTE[theme]).map(([name, value]) => [`--color-${name}`, value]));
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours, e.g. 4.87. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
