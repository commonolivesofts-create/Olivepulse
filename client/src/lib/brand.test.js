import { describe, expect, it } from 'vitest';
import { BRAND_PRESETS, applyBrand, brandSets } from './brand.js';

describe('company colour', () => {
  it('DEFAULT keeps the design colours; a preset gives one light set (Stage 19)', () => {
    expect(brandSets({ preset: 'DEFAULT' })).toBeNull();
    const navy = brandSets({ preset: 'NAVY' });
    expect(navy.light['--color-primary']).toBe('#1e3a8a');
    expect(navy.light['--color-side-1']).toMatch(/^#[0-9a-f]{6}$/);
    expect(navy.dark).toEqual(navy.light);
    expect(BRAND_PRESETS).toHaveLength(8);
  });

  it('a custom colour derives a darker hover and the sidebar and banner gradients', () => {
    const sets = brandSets({ preset: 'CUSTOM', color: '#0B5394' });
    expect(sets.light['--color-primary']).toBe('#0b5394');
    expect(sets.light['--color-primary-hover']).not.toBe('#0b5394');
    expect(sets.light['--color-hero-1']).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('paints the variables and removes them again for DEFAULT', () => {
    applyBrand({ preset: 'TEAL' }, { persist: false });
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#0f766e');
    applyBrand({ preset: 'DEFAULT' }, { persist: false });
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('');
  });
});

describe('personal themes', () => {
  it('a personal theme wins over the company colour; "Company" goes back to it', async () => {
    const { setPersonalTheme, personalTheme } = await import('./brand.js');
    applyBrand({ preset: 'CRIMSON' }, { persist: false });
    setPersonalTheme('ocean');
    expect(personalTheme()).toBe('ocean');
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#1c68b8');
    expect(document.documentElement.style.getPropertyValue('--color-app')).toBe('#f2f7fc');
    expect(document.documentElement.style.getPropertyValue('--color-side-1')).toBe('#9ad6f5');
    expect(document.documentElement.dataset.theme).toBe('light');
    // A dark theme switches the mode and paints every colour, cards and text included.
    setPersonalTheme('noir-gold');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--color-surface')).toBe('#141414');
    expect(document.documentElement.style.getPropertyValue('--color-ink')).toBe('#f6f1e3');
    setPersonalTheme(null);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--color-ink')).toBe('');
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#b91c1c');
    expect(document.documentElement.style.getPropertyValue('--color-app')).toBe('');
    applyBrand({ preset: 'DEFAULT' }, { persist: false });
  });
});
