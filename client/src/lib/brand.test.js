import { beforeEach, describe, expect, it } from 'vitest';
import { colourMode, initTheme, setThemeApp, toggleColourMode } from './brand.js';

describe('Stage 20 colour mode', () => {
  beforeEach(() => window.localStorage.clear());

  it('starts dark and paints the tokens on <html>', () => {
    initTheme();
    const root = document.documentElement;
    expect(colourMode()).toBe('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.getPropertyValue('--color-app')).toBe('#0d0e11');
  });

  it('the sun/moon toggle switches to light and is remembered', () => {
    initTheme();
    toggleColourMode();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem('op_mode')).toBe('light');
    toggleColourMode();
    expect(colourMode()).toBe('dark');
  });

  it('the accent follows the workspace: lime for HR, violet for Tasks', () => {
    initTheme();
    const root = document.documentElement;
    setThemeApp('hrms');
    expect(root.getAttribute('data-app')).toBe('hrms');
    expect(root.style.getPropertyValue('--color-fill')).toBe('#b3ee55');
    setThemeApp('tasks');
    expect(root.style.getPropertyValue('--color-fill')).toBe('#c4acff');
  });

  it('removes the old Stage 19 theme keys', () => {
    window.localStorage.setItem('op_palette', 'ocean');
    initTheme();
    expect(window.localStorage.getItem('op_palette')).toBeNull();
  });
});
