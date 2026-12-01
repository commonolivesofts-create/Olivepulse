import { describe, expect, it } from 'vitest';
import { BRAND_PRESETS, applyBrand, brandSets } from './brand.js';

describe('company colour', () => {
  it('DEFAULT keeps the design colours; a preset gives a light and a dark set', () => {
    expect(brandSets({ preset: 'DEFAULT' })).toBeNull();
    const navy = brandSets({ preset: 'NAVY' });
    expect(navy.light['--color-primary']).toBe('#1e3a8a');
    expect(navy.dark['--color-primary']).toBe('#7dd3fc');
    expect(BRAND_PRESETS).toHaveLength(8);
  });

  it('a custom colour derives darker hover and lighter dark-theme text', () => {
    const sets = brandSets({ preset: 'CUSTOM', color: '#0B5394' });
    expect(sets.light['--color-primary']).toBe('#0b5394');
    expect(sets.light['--color-primary-hover']).not.toBe('#0b5394');
    expect(sets.dark['--color-fill']).toBe('#0b5394');
  });

  it('paints the variables for the current theme and follows a theme change', async () => {
    document.documentElement.setAttribute('data-theme', 'light');
    applyBrand({ preset: 'TEAL' }, { persist: false });
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#0f766e');
    document.documentElement.setAttribute('data-theme', 'dark');
    await Promise.resolve();
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#5eead4');
    applyBrand({ preset: 'DEFAULT' }, { persist: false });
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('');
  });
});

describe('personal themes', () => {
  it('a personal theme wins over the company colour; "Company" goes back to it', async () => {
    const { setPersonalTheme, personalTheme } = await import('./brand.js');
    const { THEMES } = await import('./themes.js');
    expect(THEMES.length).toBeGreaterThanOrEqual(8);
    document.documentElement.setAttribute('data-theme', 'light');
    applyBrand({ preset: 'CRIMSON' }, { persist: false });
    setPersonalTheme('ocean');
    expect(personalTheme()).toBe('ocean');
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#2563eb');
    expect(document.documentElement.style.getPropertyValue('--color-app')).toBe('#f5f8fc');
    setPersonalTheme(null);
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#b91c1c');
    expect(document.documentElement.style.getPropertyValue('--color-app')).toBe('');
    applyBrand({ preset: 'DEFAULT' }, { persist: false });
  });
});
