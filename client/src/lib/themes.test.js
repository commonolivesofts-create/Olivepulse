import { describe, expect, it } from 'vitest';
import { THEMES, themeByKey } from './themes.js';

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('Stage 19 themes', () => {
  it('has five light themes and two dark ones, Lavender first', () => {
    expect(THEMES.map((t) => t.key)).toEqual(['lavender', 'ocean', 'mint', 'rose', 'sunset', 'noir-gold', 'midnight']);
    expect(THEMES.filter((t) => t.mode === 'dark').map((t) => t.name)).toEqual(['Black & Gold', 'Midnight']);
    expect(themeByKey('galaxy')).toBeNull();
  });

  it('every theme sets the same complete list of colours (cards, text, status, frame)', () => {
    const keys = Object.keys(THEMES[0].light).sort();
    for (const t of THEMES) expect(Object.keys(t.light).sort()).toEqual(keys);
    expect(keys).toEqual(
      expect.arrayContaining(['--color-surface', '--color-glass', '--color-ink', '--color-success-text']),
    );
  });

  it.each(THEMES.map((t) => [t.name, t.light]))('%s meets WCAG AA', (_name, set) => {
    const card = set['--color-surface'];
    expect(contrast(set['--color-ink'], card)).toBeGreaterThanOrEqual(7);
    expect(contrast(set['--color-ink-muted'], card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(set['--color-primary'], card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(set['--color-primary'], set['--color-app'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(set['--color-primary'], set['--color-primary-soft'])).toBeGreaterThanOrEqual(4.5);
    for (const fill of ['--color-fill', '--color-fill-hover']) {
      expect(contrast(set['--color-on-fill'], set[fill])).toBeGreaterThanOrEqual(4.5);
    }
    for (const i of [1, 2, 3]) expect(contrast(set['--color-ink'], set[`--color-side-${i}`])).toBeGreaterThanOrEqual(7);
    for (const i of [1, 2, 3, 4]) {
      expect(contrast(set['--color-ink-muted'], set[`--color-hero-${i}`])).toBeGreaterThanOrEqual(4.5);
    }
    for (const key of ['--color-success-text', '--color-warning-text', '--color-danger-text', '--color-info']) {
      expect(contrast(set[key], card)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
