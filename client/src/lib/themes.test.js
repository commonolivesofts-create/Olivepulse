import { describe, expect, it } from 'vitest';
import { THEMES, mix, tokens } from './themes.js';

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

describe('Stage 20 colours', () => {
  it('has dark and light, each with a lime (HR) and violet (Tasks) accent', () => {
    expect(THEMES.map((t) => t.key)).toEqual(['dark-hrms', 'dark-tasks', 'light-hrms', 'light-tasks']);
    expect(tokens('dark', 'hrms')['--color-fill']).toBe('#b3ee55');
    expect(tokens('dark', 'tasks')['--color-fill']).toBe('#c4acff');
    // Unknown values fall back to dark + tasks
    expect(tokens('x', 'y')).toEqual(tokens('dark', 'tasks'));
  });

  it('every combination sets the same complete list of colours', () => {
    const keys = Object.keys(THEMES[0].light).sort();
    for (const t of THEMES) expect(Object.keys(t.light).sort()).toEqual(keys);
  });

  it.each(THEMES.map((t) => [t.key, t.light]))('%s meets WCAG AA', (_key, set) => {
    for (const bg of ['--color-surface', '--color-app', '--color-surface-alt']) {
      expect(contrast(set['--color-ink'], set[bg])).toBeGreaterThanOrEqual(7);
      expect(contrast(set['--color-ink-muted'], set[bg])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(set['--color-primary'], set[bg])).toBeGreaterThanOrEqual(4.5);
      for (const key of ['--color-success-text', '--color-warning-text', '--color-danger-text', '--color-info']) {
        expect(contrast(set[key], set[bg])).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(set['--color-ink-faint'], set['--color-surface'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(set['--color-primary'], set['--color-primary-soft'])).toBeGreaterThanOrEqual(4.5);
    for (const fill of ['--color-fill', '--color-fill-hover', '--color-fill-press']) {
      expect(contrast(set['--color-on-fill'], set[fill])).toBeGreaterThanOrEqual(4.5);
    }
    // Status text on its own tint (badges at 10–12%, tiles at 18%) over every surface a badge can sit on
    const pairs = [
      ['--color-success-text', '--color-success'],
      ['--color-warning-text', '--color-warning'],
      ['--color-danger-text', '--color-danger'],
      ['--color-info', '--color-info'],
      ['--color-neutral-text', '--color-ink-muted'],
      ['--color-primary', '--color-primary'],
    ];
    for (const [text, tone] of pairs) {
      for (const bg of ['--color-surface', '--color-surface-alt', '--color-app', '--color-primary-soft']) {
        for (const share of [0.12, 0.18]) {
          const tint = mix(set[bg], set[tone], share);
          expect(contrast(set[text], tint), `${text} on ${share * 100}% ${tone} over ${bg}`).toBeGreaterThanOrEqual(
            4.5,
          );
        }
      }
    }
    expect(contrast(set['--color-ink-faint'], set['--color-surface-alt'])).toBeGreaterThanOrEqual(4.5);
    // Borders of inputs are visible (WCAG 1.4.11, 3:1)
    expect(contrast(set['--color-field'], set['--color-surface'])).toBeGreaterThanOrEqual(3);
  });
});
